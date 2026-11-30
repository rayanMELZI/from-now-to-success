package com.fnts.export;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class CsvTest {

    @Test
    void quotesCellsThatWouldBreakTheTable() {
        assertEquals("\"a, b\"", Csv.cell("a, b"));
        assertEquals("\"say \"\"hi\"\"\"", Csv.cell("say \"hi\""));
        assertEquals("\"two\nlines\"", Csv.cell("two\nlines"));
    }

    @Test
    void emptyForNullAndPlainForNumbers() {
        assertEquals("", Csv.cell(null));
        assertEquals("-5", Csv.cell(-5));
        assertEquals("0.25", Csv.cell(0.25));
    }

    @Test
    void neverLetsATextRunAsAFormula() {
        assertEquals("'=SUM(A1)", Csv.cell("=SUM(A1)"));
        assertEquals("'-cut sugar", Csv.cell("-cut sugar"));
    }

    @Test
    void rowsEndWithCrlf() {
        assertEquals("a,b\r\n1,\r\n", new Csv("a", "b").row(1, null).toString());
    }
}
