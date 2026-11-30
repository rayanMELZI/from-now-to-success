package com.fnts;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.Test;

import com.fnts.export.PlainText;

class PlainTextTest {

    @Test
    void leavesPlainTextAlone() {
        assertEquals("Read 20 pages", PlainText.of("Read 20 pages"));
        assertNull(PlainText.of(null));
    }

    @Test
    void dropsEveryKindOfMark() {
        assertEquals("bold italic struck under red",
                PlainText.of("**bold** _italic_ ~~struck~~ ++under++ {red:red}"));
    }

    @Test
    void dropsNestedMarks() {
        assertEquals("very important", PlainText.of("{green:**very** _important_}"));
    }

    @Test
    void keepsALoneMarkerAndEscapedCharacters() {
        assertEquals("2 * 3 and **not bold** and snake_case",
                PlainText.of("2 * 3 and \\*\\*not bold\\*\\* and snake\\_case"));
    }

    @Test
    void anUnknownColourIsNotAMark() {
        assertEquals("{purple:hi}", PlainText.of("{purple:hi}"));
    }
}
