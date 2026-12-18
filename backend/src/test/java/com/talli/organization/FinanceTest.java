package com.talli.organization;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

class FinanceTest {

  @Test
  void transitions() {
    var edges = Set.of(
      "DRAFT SUBMITTED",
      "DRAFT CANCELLED",
      "SUBMITTED CANCELLED",
      "SUBMITTED UNDER_REVIEW",
      "SUBMITTED REJECTED",
      "UNDER_REVIEW REJECTED",
      "UNDER_REVIEW NEEDS_INFORMATION",
      "NEEDS_INFORMATION SUBMITTED",
      "UNDER_REVIEW APPROVED",
      "APPROVED PAID"
    );
    var states =
      "DRAFT SUBMITTED CANCELLED UNDER_REVIEW REJECTED NEEDS_INFORMATION APPROVED PAID".split(
        " "
      );
    for (var a : states)
      for (var b : states) {
        boolean personal = Set.of("SUBMITTED", "CANCELLED").contains(b);
        assertEquals(
          edges.contains(a + " " + b),
          Finance.transition(a, b, personal, !personal)
        );
        assertFalse(Finance.transition(a, b, !personal, personal));
      }
  }

  @Test
  void fileChecks() {
    assertFalse(Receipts.valid("image/png", "%PDF-1.4".getBytes()));
    assertFalse(Receipts.valid("text/html", new byte[20]));
    assertFalse(Receipts.valid("image/png", new byte[5242881]));
    assertTrue(
      Receipts.valid("image/png", HexFormat.of().parseHex("89504e470d0a1a0a"))
    );
  }
}
