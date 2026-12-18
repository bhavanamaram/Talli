package com.talli.imports;

import java.io.*;
import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.time.format.*;
import java.util.*;
import java.util.zip.*;
import org.apache.commons.csv.*;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.*;

public final class Statement {

  public record Sheet(List<String> headers, List<List<String>> rows) {}

  public record Row(
    int ordinal,
    List<String> raw,
    String day,
    String cents,
    String memo,
    String party,
    String reference,
    String fingerprint,
    String warning,
    String error
  ) {}

  public static String hash(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(bytes)
      );
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  static void require(boolean ok, String message) {
    if (!ok) throw new IllegalArgumentException(message);
  }

  private static void add(List<List<String>> rows, List<String> r) {
    if (r.stream().allMatch(String::isBlank) && rows.isEmpty()) return;
    require(
      rows.size() <= 1000 &&
        r.size() <= 64 &&
        r.stream().allMatch(s -> s.length() <= 1000),
      "Limit: 1,000 rows, 64 columns and 1,000 characters per cell."
    );
    rows.add(r);
  }

  public static Sheet read(String name, byte[] bytes) {
    require(
      bytes.length > 0 && bytes.length <= 5242880,
      "Select a nonempty CSV or XLSX file up to 5 MB."
    );
    List<List<String>> rows = new ArrayList<>();
    try {
      if (name.toLowerCase(Locale.ROOT).endsWith(".csv")) {
        String text = StandardCharsets.UTF_8.newDecoder()
          .decode(ByteBuffer.wrap(bytes))
          .toString()
          .replaceFirst("^\uFEFF", "");
        require(!text.contains("\0"), "Use a UTF-8 CSV.");
        try (var parser = CSVParser.parse(text, CSVFormat.DEFAULT)) {
          for (var r : parser) add(rows, r.toList());
        }
      } else {
        require(
          name.toLowerCase(Locale.ROOT).endsWith(".xlsx"),
          "Choose CSV or XLSX."
        );
        try (var zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
          int count = 0,
            total = 0;
          byte[] buf = new byte[8192];
          for (ZipEntry z; (z = zip.getNextEntry()) != null; ) {
            require(
              ++count <= 250 && !z.getName().endsWith("vbaProject.bin"),
              "Use a small, macro-free workbook."
            );
            for (int n; (n = zip.read(buf)) != -1; ) {
              total += n;
              require(total <= 16000000, "Workbook expands beyond 16 MB.");
            }
          }
        }
        try (var book = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
          require(
            book.getNumberOfSheets() == 1,
            "Export one worksheet at a time."
          );
          for (var row : book.getSheetAt(0)) {
            require(row.getLastCellNum() <= 64, "Too many columns.");
            List<String> values = new ArrayList<>();
            for (int i = 0; i < row.getLastCellNum(); i++) {
              XSSFCell cell = (XSSFCell) row.getCell(i);
              values.add(
                cell == null
                  ? ""
                  : switch (cell.getCellType()) {
                      case STRING -> cell.getStringCellValue();
                      case NUMERIC -> DateUtil.isCellDateFormatted(cell)
                        ? cell
                            .getLocalDateTimeCellValue()
                            .toLocalDate()
                            .toString()
                        : new BigDecimal(cell.getRawValue()).toPlainString();
                      case BLANK -> "";
                      default -> throw new IllegalArgumentException(
                        "Export formulas and errors as plain values first."
                      );
                    }
              );
            }
            add(rows, values);
          }
        }
      }
    } catch (IOException | UncheckedIOException e) {
      throw new IllegalArgumentException(
        "Unreadable file. Check encoding and formatting."
      );
    }
    require(rows.size() > 1, "Include headers and at least one row.");
    var headers = rows.removeFirst();
    require(
      headers.stream().noneMatch(String::isBlank) &&
        new HashSet<>(headers).size() == headers.size(),
      "Column names must be unique and nonempty."
    );
    return new Sheet(headers, rows);
  }

  static String clean(String s) {
    return s.strip().replaceAll("\\s+", " ");
  }

  static String cell(
    List<String> row,
    Map<String, Integer> mapping,
    String field
  ) {
    int i = mapping.getOrDefault(field, -1);
    return i < 0 || i >= row.size() ? "" : clean(row.get(i));
  }

  static LocalDate date(String s) {
    try {
      return LocalDate.parse(s);
    } catch (DateTimeException e) {
      try {
        return LocalDate.parse(
          s,
          DateTimeFormatter.ofPattern("M/d/uuuu").withResolverStyle(
            ResolverStyle.STRICT
          )
        );
      } catch (DateTimeException ex) {
        throw new IllegalArgumentException("Use YYYY-MM-DD or M/D/YYYY");
      }
    }
  }

  static long money(String input, String dir) {
    String v = input
      .replaceAll("^\\((.*)\\)$", "-$1")
      .replaceFirst("^([+-]?)\\$", "$1");
    require(
      v.matches(
        "[+-]?(?:[0-9]{1,9}|[0-9]{1,3}(?:,[0-9]{3}){1,2})(?:\\.[0-9]{1,2})?"
      ),
      "Invalid USD amount"
    );
    long cents = new BigDecimal(v.replace(",", ""))
      .movePointRight(2)
      .longValueExact();
    require(cents != 0, "Zero amount");
    return switch (dir.toLowerCase(Locale.ROOT)) {
      case "" -> cents;
      case "out", "debit", "expense", "withdrawal", "dr" -> -Math.abs(cents);
      case "in", "credit", "income", "deposit", "cr" -> {
        require(cents > 0, "Direction conflicts with sign");
        yield cents;
      }
      default -> throw new IllegalArgumentException("Unknown direction");
    };
  }

  public static List<Row> normalize(
    Sheet sheet,
    Map<String, Integer> mapping,
    boolean roster,
    Set<String> refs,
    Set<String> signatures
  ) {
    require(
      mapping
        .keySet()
        .containsAll(
          roster ? Set.of("party") : Set.of("date", "amount", "memo")
        ),
      "Map the required columns."
    );
    require(
      new HashSet<>(mapping.values()).size() == mapping.size() &&
        mapping
          .values()
          .stream()
          .allMatch(i -> i != null && i >= 0 && i < sheet.headers.size()),
      "Choose distinct columns."
    );
    List<Row> result = new ArrayList<>();
    for (var raw : sheet.rows) {
      String day = "",
        amount = "",
        warning = "",
        problem = "",
        signature = "";
      String memo = cell(raw, mapping, "memo"),
        party = cell(raw, mapping, "party"),
        ref = cell(raw, mapping, "reference");
      try {
        require(raw.size() <= sheet.headers.size(), "Extra columns");
        if (roster) {
          require(
            party.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+"),
            "Invalid member email"
          );
          party = party.toLowerCase(Locale.ROOT);
          ref = "";
        } else {
          String currency = cell(raw, mapping, "currency");
          require(
            currency.isEmpty() || currency.equalsIgnoreCase("USD"),
            "Only USD is supported"
          );
          require(!memo.isBlank(), "Missing description");
          day = date(cell(raw, mapping, "date")).toString();
          amount = Long.toString(
            money(cell(raw, mapping, "amount"), cell(raw, mapping, "direction"))
          );
        }
        signature = hash(
          (
            day +
            "|" +
            amount +
            "|" +
            (roster ? party : memo.toLowerCase(Locale.ROOT))
          ).getBytes(StandardCharsets.UTF_8)
        );
        if (!ref.isEmpty() && !refs.add(ref)) problem = "Repeated source ID";
        if (problem.isEmpty() && !signatures.add(signature)) warning =
          "Possible duplicate";
      } catch (IllegalArgumentException e) {
        problem = e.getMessage();
      }
      result.add(
        new Row(
          result.size() + 2,
          raw,
          day,
          amount,
          memo,
          party,
          ref,
          signature,
          warning,
          problem
        )
      );
    }
    return result;
  }
}
