package com.talli.reconciliation;

import static org.junit.jupiter.api.Assertions.*;

import com.talli.reconciliation.Matcher.*;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.Test;

class MatcherTest {

  static Item item(
    String id,
    int day,
    long amount,
    String memo,
    String person
  ) {
    return new Item(
      id,
      LocalDate.of(2026, 1, 1).plusDays(day),
      amount,
      memo,
      person,
      "",
      "Ledger"
    );
  }

  @Test
  void globalAvoidsGreedyTrap() {
    var candidates = List.of(
      new Edge("a", "x", 95, "", false, true),
      new Edge("b", "x", 84, "", false, true),
      new Edge("a", "y", 83, "", false, true)
    );
    assertEquals(1, Matcher.greedy(candidates, false, 70).size());
    assertEquals(
      167,
      Matcher.global(candidates).stream().mapToInt(Edge::score).sum()
    );
  }

  @Test
  void tieAndPartial() {
    var rows = List.of(item("a", 0, 5000, "Dues", ""));
    var targets = List.of(
      item("1", 0, 5000, "Dues", ""),
      item("2", 0, 5000, "Dues", ""),
      item("3", 0, 4950, "Dues", ""),
      item("4", 0, -5000, "Dues", ""),
      item("5", 12, 5000, "Dues", "")
    );
    var result = Matcher.run(rows, targets, Config.defaults());
    assertEquals(3, result.candidates().size());
    assertEquals(1, result.ambiguous().size());
    assertEquals(result.selected(), result.ambiguous());
    assertEquals(
      result,
      Matcher.run(rows, targets.reversed(), Config.defaults())
    );
    assertTrue(
      Matcher.run(rows, List.of(targets.get(2)), Config.defaults())
        .selected()
        .isEmpty()
    );
  }

  @Test
  void benchmark() {
    List<Item> a = new ArrayList<>(),
      b = new ArrayList<>();
    Map<String, String> truth = new HashMap<>();
    Random seed = new Random(128);
    String[] names = { "Leo Park", "Maya Chen", "Zoe Li", "Ana Patel" };
    for (int i = 0; i < 500; i++) {
      int day = seed.nextInt(180),
        type = i % 10;
      long amount = 5000 + 100 * seed.nextInt(18);
      String name = names[seed.nextInt(names.length)],
        memo = type == 3 ? "Competition travel" : "Membership dues";
      String id = Integer.toString(i);
      a.add(
        item(
          id,
          day + (type == 1 ? 2 : 0),
          type == 6 ? amount / 2 : amount,
          type == 3 ? "Comp travel" : memo,
          type == 2 ? "Mya Chn" : name
        )
      );
      if (type == 5) continue;
      b.add(item(id, day, amount, memo, name));
      if (type != 6) truth.put(id, id);
      if (type == 7) {
        a.add(item("repeat" + id, day, amount, memo, name));
        b.add(item("repeat" + id, day, amount, memo, name));
        truth.put("repeat" + id, "repeat" + id);
      }
    }
    long start = System.nanoTime();
    var result = Matcher.run(a, b, Config.defaults());
    long elapsed = System.nanoTime() - start;
    assertEquals(result, Matcher.run(a, b, Config.defaults()));
    System.out.printf(
      "Synthetic: %d external %d internal %d labeled %d candidates / %d pairs %.2f ms%n",
      a.size(),
      b.size(),
      truth.size(),
      result.candidates().size(),
      a.size() * b.size(),
      elapsed / 1e6
    );
    for (String method : List.of("exact", "greedy", "global")) {
      var predicted = method.equals("global")
        ? result.selected()
        : Matcher.greedy(result.candidates(), method.equals("exact"), 70);
      double tp = predicted
        .stream()
        .filter(e -> e.right().equals(truth.get(e.left())))
        .count();
      double p = tp / predicted.size(),
        r = tp / truth.size();
      System.out.printf(
        Locale.ROOT,
        "%s precision %.4f recall %.4f f1 %.4f false/share %.4f unmatched %.4f%n",
        method,
        p,
        r,
        (2 * p * r) / (p + r),
        1 - p,
        1 - (double) predicted.size() / a.size()
      );
      assertTrue(tp > 0);
    }
  }
}
