package com.talli.reconciliation;

import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.*;
import org.apache.commons.text.similarity.JaroWinklerSimilarity;
import org.jgrapht.alg.connectivity.ConnectivityInspector;
import org.jgrapht.alg.matching.MaximumWeightBipartiteMatching;
import org.jgrapht.graph.*;
import org.jgrapht.graph.AsSubgraph;

public final class Matcher {

  public record Config(
    int days,
    int threshold,
    int margin,
    int amount,
    int date,
    int memo,
    int party,
    int reference,
    int context
  ) {
    public static Config defaults() {
      return new Config(7, 70, 6, 45, 15, 20, 10, 8, 2);
    }

    public Config {
      if (
        days < 1 ||
        days > 90 ||
        threshold < 1 ||
        threshold > 100 ||
        margin < 0 ||
        margin > 100 ||
        IntStream.of(amount, date, memo, party, reference, context).anyMatch(
          n -> n < 0
        ) ||
        amount + date + memo + party + reference + context != 100
      ) throw new IllegalArgumentException("Invalid matching configuration");
    }
  }

  public record Item(
    String id,
    LocalDate day,
    long cents,
    String memo,
    String party,
    String ref,
    String kind
  ) {}

  public record Edge(
    String left,
    String right,
    int score,
    String why,
    boolean exact,
    boolean equal
  ) {}

  public record Result(
    List<Edge> candidates,
    Set<Edge> selected,
    Set<Edge> ambiguous
  ) {}

  static String text(String s) {
    return s
      .toLowerCase(Locale.ROOT)
      .replaceAll("[^\\p{L}\\p{N}]+", " ")
      .strip();
  }

  static int similarity(String x, String y, int weight) {
    String a = text(x),
      b = text(y);
    return a.isEmpty() || b.isEmpty()
      ? 0
      : (int) Math.round(weight * new JaroWinklerSimilarity().apply(a, b));
  }

  static Edge score(Item a, Item b, Config c) {
    int days = (int) Math.abs(ChronoUnit.DAYS.between(a.day, b.day));
    boolean same = a.cents == b.cents;
    int amount = same ? c.amount : 0,
      date = (c.date * (c.days + 1 - days)) / (c.days + 1);
    int memo = similarity(a.memo, b.memo, c.memo),
      party = similarity(a.party, b.party, c.party);
    int ref =
      !a.ref.isBlank() && a.ref.equalsIgnoreCase(b.ref) ? c.reference : 0;
    int context =
      b.kind.equals("Ledger") ||
      text(a.memo).contains(b.kind.toLowerCase(Locale.ROOT))
        ? c.context
        : 0;
    String why =
      (same ? "Same amount" : "Amount differs") +
      " +" +
      amount +
      " · " +
      days +
      " days apart +" +
      date +
      " · Description +" +
      memo +
      " · Party +" +
      party +
      " · Reference +" +
      ref +
      " · Context +" +
      context;
    return new Edge(
      a.id,
      b.id,
      amount + date + memo + party + ref + context,
      why,
      same && days == 0 && text(a.memo).equals(text(b.memo)),
      same
    );
  }

  public static Result run(List<Item> external, List<Item> internal, Config c) {
    // Inputs are scoped to one organization and account, in USD.
    Map<LocalDate, NavigableMap<Long, List<Item>>> index = new HashMap<>();
    for (Item b : internal)
      index
        .computeIfAbsent(b.day, k -> new TreeMap<>())
        .computeIfAbsent(b.cents, k -> new ArrayList<>())
        .add(b);
    List<Edge> edges = new ArrayList<>();
    for (Item a : external) {
      long tolerance = Math.max(100, Math.abs(a.cents) / 10);
      for (int d = -c.days; d <= c.days; d++) {
        var bucket = index.get(a.day.plusDays(d));
        if (bucket == null) continue;
        for (var group : bucket
          .subMap(a.cents - tolerance, true, a.cents + tolerance, true)
          .values())
          for (Item b : group) {
            if (Long.signum(a.cents) != Long.signum(b.cents)) continue;
            if (edges.size() >= 20000) throw new IllegalArgumentException(
              "Too many candidates. Narrow the date window or split the file."
            );
            edges.add(score(a, b, c));
          }
      }
    }
    edges.sort(
      Comparator.comparingInt(Edge::score)
        .reversed()
        .thenComparing(Edge::left)
        .thenComparing(Edge::right)
    );
    var eligible = edges
      .stream()
      .filter(e -> e.equal && e.score >= c.threshold)
      .toList();
    var selected = global(eligible);
    Map<String, Integer> left = new HashMap<>(),
      right = new HashMap<>();
    for (var e : edges)
      if (e.equal && !selected.contains(e)) {
        left.merge(e.left, e.score, Math::max);
        right.merge(e.right, e.score, Math::max);
      }
    Set<Edge> ambiguous = new HashSet<>();
    for (var e : selected)
      if (
        Math.max(
          left.getOrDefault(e.left, -101),
          right.getOrDefault(e.right, -101)
        ) >=
        e.score - c.margin
      ) ambiguous.add(e);
    return new Result(edges, selected, ambiguous);
  }

  public static Set<Edge> greedy(
    List<Edge> edges,
    boolean exact,
    int threshold
  ) {
    Set<String> left = new HashSet<>(),
      right = new HashSet<>();
    Set<Edge> result = new LinkedHashSet<>();
    for (var e : edges)
      if (
        (exact ? e.exact : e.equal && e.score >= threshold) &&
        !left.contains(e.left) &&
        !right.contains(e.right)
      ) {
        left.add(e.left);
        right.add(e.right);
        result.add(e);
      }
    return result;
  }

  public static Set<Edge> global(List<Edge> edges) {
    var graph = new SimpleWeightedGraph<String, DefaultWeightedEdge>(
      DefaultWeightedEdge.class
    );
    Map<DefaultWeightedEdge, Edge> pairs = new HashMap<>();
    for (var e : edges) {
      String a = "L" + e.left,
        b = "R" + e.right;
      graph.addVertex(a);
      graph.addVertex(b);
      var edge = graph.addEdge(a, b);
      graph.setEdgeWeight(edge, e.score);
      pairs.put(edge, e);
    }
    Set<Edge> result = new LinkedHashSet<>();
    for (var component : new ConnectivityInspector<>(graph).connectedSets()) {
      var part = new AsSubgraph<>(graph, component);
      var l = new TreeSet<String>();
      var r = new TreeSet<String>();
      for (var v : component) (v.startsWith("L") ? l : r).add(v);
      var matching = new MaximumWeightBipartiteMatching<>(
        part,
        l,
        r
      ).getMatching();
      for (var edge : matching.getEdges()) result.add(pairs.get(edge));
    }
    return result;
  }
}
