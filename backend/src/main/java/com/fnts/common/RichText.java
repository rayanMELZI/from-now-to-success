package com.fnts.common;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads the formatting marks the clients keep in a plain string
 * ({@code **bold**}, {@code _italic_}, {@code ~~struck~~}, {@code ++underlined++},
 * {@code {red:coloured}}, a backslash escaping a mark), the same way the web
 * app does: a mark without its partner is plain text.
 */
public final class RichText {

    private static final String[] MARKS = {"**", "_", "~~", "++"};
    private static final Pattern COLOR_OPEN = Pattern.compile(
            "\\{(gray|red|orange|amber|green|teal|sky|indigo|violet|pink):");
    private static final String SPECIAL = "\\*_~+{}";

    private RichText() {}

    /** One piece of the string: a visible character, or a mark that may style the text. */
    private record Token(boolean text, String kind, int length) {}

    /** How many characters are shown once the formatting marks are left out. */
    public static int visibleLength(String source) {
        if (source == null) return 0;
        List<Token> tokens = tokenize(source);
        boolean[] paired = new boolean[tokens.size()];
        Map<String, Integer> openMark = new HashMap<>();
        Deque<Integer> colors = new ArrayDeque<>();
        for (int i = 0; i < tokens.size(); i++) {
            Token t = tokens.get(i);
            if (t.text()) continue;
            if (t.kind().equals("open")) {
                colors.push(i);
            } else if (t.kind().equals("close")) {
                Integer at = colors.poll();
                if (at != null) {
                    paired[at] = true;
                    paired[i] = true;
                }
            } else {
                Integer at = openMark.remove(t.kind());
                if (at == null) {
                    openMark.put(t.kind(), i);
                } else {
                    paired[at] = true;
                    paired[i] = true;
                }
            }
        }
        int length = 0;
        for (int i = 0; i < tokens.size(); i++) {
            if (!paired[i]) length += tokens.get(i).length();
        }
        return length;
    }

    private static List<Token> tokenize(String source) {
        List<Token> tokens = new ArrayList<>();
        Matcher color = COLOR_OPEN.matcher(source);
        int i = 0;
        outer:
        while (i < source.length()) {
            char ch = source.charAt(i);
            if (ch == '\\' && i + 1 < source.length() && SPECIAL.indexOf(source.charAt(i + 1)) >= 0) {
                tokens.add(new Token(true, "text", 1));
                i += 2;
                continue;
            }
            for (String mark : MARKS) {
                if (source.startsWith(mark, i)) {
                    tokens.add(new Token(false, mark, mark.length()));
                    i += mark.length();
                    continue outer;
                }
            }
            if (color.region(i, source.length()).lookingAt()) {
                tokens.add(new Token(false, "open", color.end() - i));
                i = color.end();
                continue;
            }
            if (ch == '}') {
                tokens.add(new Token(false, "close", 1));
                i += 1;
                continue;
            }
            // A character outside the BMP counts as two, as String.length does on the client.
            tokens.add(new Token(true, "text", 1));
            i += 1;
        }
        return tokens;
    }
}
