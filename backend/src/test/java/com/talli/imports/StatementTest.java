package com.talli.imports;

import static org.junit.jupiter.api.Assertions.*;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;

class StatementTest {

  @Test
  void spreadsheet() throws Exception {
    try (var book = new XSSFWorkbook()) {
      var sheet = book.createSheet("Statement");
      var header = sheet.createRow(0);
      var row = sheet.createRow(1);
      int col = 0;
      for (String key : List.of("Date", "Amount", "Description"))
        header.createCell(col++).setCellValue(key);
      var date = row.createCell(0);
      date.setCellValue(java.time.LocalDate.of(2026, 10, 7));
      var style = book.createCellStyle();
      style.setDataFormat(book.createDataFormat().getFormat("yyyy-mm-dd"));
      date.setCellStyle(style);
      row.createCell(1).setCellValue(-700);
      row.createCell(2).setCellValue("Competition travel");
      var buffer = new ByteArrayOutputStream();
      book.write(buffer);
      Files.write(Path.of("target/example.xlsx"), buffer.toByteArray());
      var table = Statement.read("test.xlsx", buffer.toByteArray());
      var r = Statement.normalize(
        table,
        Map.of("date", 0, "amount", 1, "memo", 2),
        false,
        new HashSet<>(),
        new HashSet<>()
      ).getFirst();
      assertEquals("2026-10-07", r.day());
      assertEquals("-70000", r.cents());
      row.getCell(1).setCellFormula("SUM(1,2)");
      buffer.reset();
      book.write(buffer);
      assertThrows(IllegalArgumentException.class, () ->
        Statement.read("test.xlsx", buffer.toByteArray())
      );
    }
  }

  @Test
  void amounts() {
    assertEquals(-123450, Statement.money("($1,234.50)", ""));
    assertEquals(-199, Statement.money("1.99", "DEBIT"));
    for (String s : List.of("1.999", "0", "1,2", "1e3", "-9"))
      assertThrows(IllegalArgumentException.class, () ->
        Statement.money(s, "credit")
      );
  }

  @Test
  void csv() {
    String line = "11/7/2026,\"1,200.00\",Annual   dues,USD,";
    var sheet = Statement.read(
      "a.csv",
      (
        "Date,Amount,Memo,Currency,ID\n" +
        line +
        "A\n" +
        line +
        "B\n" +
        line +
        "A\n" +
        line.replace("USD", "EUR") +
        "C"
      ).getBytes()
    );
    var rows = Statement.normalize(
      sheet,
      Map.of("date", 0, "amount", 1, "memo", 2, "currency", 3, "reference", 4),
      false,
      new HashSet<>(),
      new HashSet<>()
    );
    assertEquals("Annual dues", rows.getFirst().memo());
    assertEquals("Annual   dues", rows.getFirst().raw().get(2));
    assertEquals("Possible duplicate", rows.get(1).warning());
    assertEquals("", rows.get(1).error());
    assertEquals("Repeated source ID", rows.get(2).error());
    assertFalse(rows.get(3).error().isEmpty());
  }
}
