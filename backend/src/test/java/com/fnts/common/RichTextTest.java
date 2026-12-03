package com.fnts.common;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class RichTextTest {

    @Test
    void plainTextCountsEveryCharacter() {
        assertEquals(5, RichText.visibleLength("hello"));
        assertEquals(0, RichText.visibleLength(""));
        assertEquals(0, RichText.visibleLength(null));
    }

    @Test
    void pairedMarksAreLeftOut() {
        assertEquals(4, RichText.visibleLength("**bold**"));
        assertEquals(6, RichText.visibleLength("_italic_"));
        assertEquals(6, RichText.visibleLength("~~struck~~"));
        assertEquals(5, RichText.visibleLength("++under++"));
        assertEquals(3, RichText.visibleLength("{red:red}"));
        assertEquals(3, RichText.visibleLength("{sky:**_a_**}b++c++"));
    }

    @Test
    void lonelyMarksAndEscapesAreText() {
        assertEquals(4, RichText.visibleLength("a**b"));
        assertEquals(6, RichText.visibleLength("{red:a"));
        assertEquals(3, RichText.visibleLength("a}b"));
        assertEquals(7, RichText.visibleLength("{blue:}"));
        assertEquals(3, RichText.visibleLength("\\*\\_\\\\"));
    }

    @Test
    void aFullyStyledTitleFitsByItsWords() {
        String title = "{red:**" + "x".repeat(120) + "**}";
        assertEquals(120, RichText.visibleLength(title));
        RichSize.Validator validator = new RichSize.Validator();
        validator.initialize(annotation(120, 3000));
        assertEquals(true, validator.isValid(title, null));
        assertEquals(false, validator.isValid("x".repeat(121), null));
        assertEquals(false, validator.isValid("**" + "x".repeat(2999) + "**", null));
    }

    private static RichSize annotation(int max, int stored) {
        return new RichSize() {
            public int max() { return max; }
            public int stored() { return stored; }
            public String message() { return ""; }
            public Class<?>[] groups() { return new Class<?>[0]; }
            @SuppressWarnings("unchecked")
            public Class<? extends jakarta.validation.Payload>[] payload() { return new Class[0]; }
            public Class<? extends java.lang.annotation.Annotation> annotationType() { return RichSize.class; }
        };
    }
}
