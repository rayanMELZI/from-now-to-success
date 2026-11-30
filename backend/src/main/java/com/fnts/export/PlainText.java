package com.fnts.export;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.fnts.task.TaskDtos;

/**
 * Strips the light formatting marks (<code>**bold**</code>, <code>_italic_</code>,
 * <code>~~struck~~</code>, <code>++underlined++</code>, <code>{red:coloured}</code>)
 * from a stored text, so a spreadsheet shows only the words. A marker without
 * its partner stays as typed, and an escaped marker comes out as the bare
 * character — the same reading as the app's own.
 */
public final class PlainText {

    /** Stand-in for an escaped character while the marks are removed. */
    private static final char HOLD = '';

    private static final Pattern ESCAPED = Pattern.compile("\\\\([\\\\*_~+{}])");
    private static final Pattern HELD = Pattern.compile(HOLD + "(.)", Pattern.DOTALL);
    private static final Pattern COLOR =
            Pattern.compile("\\{(?:" + TaskDtos.TAG_COLORS + "):(.*?)\\}", Pattern.DOTALL);
    private static final Pattern[] PAIRS = {
            Pattern.compile("\\*\\*(.+?)\\*\\*", Pattern.DOTALL),
            Pattern.compile("~~(.+?)~~", Pattern.DOTALL),
            Pattern.compile("\\+\\+(.+?)\\+\\+", Pattern.DOTALL),
            Pattern.compile("_(.+?)_", Pattern.DOTALL),
    };

    private PlainText() {}

    public static String of(String source) {
        if (source == null || source.isEmpty()) return source;
        String text = ESCAPED.matcher(source).replaceAll(m -> Matcher.quoteReplacement(HOLD + m.group(1)));
        // Marks nest, so peel layers until nothing changes.
        String before;
        do {
            before = text;
            text = COLOR.matcher(text).replaceAll("$1");
            for (Pattern pair : PAIRS) {
                text = pair.matcher(text).replaceAll("$1");
            }
        } while (!text.equals(before));
        return HELD.matcher(text).replaceAll(m -> Matcher.quoteReplacement(m.group(1)));
    }
}
