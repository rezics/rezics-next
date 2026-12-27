package com.rezics.mobile;

import android.content.Context;
import android.graphics.Typeface;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.StyleSpan;
import android.widget.ArrayAdapter;
import androidx.appcompat.app.AlertDialog;
import com.rezics.mobile.OfflineChapterStore.Chapter;
import com.rezics.mobile.OfflineChapterStore.CopyInfo;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.regex.Pattern;

/** The error document can request this dialog but never receives the list or a selection key. */
record DownloadPicker(String path, String title, List<CopyInfo> copies) {
    private static final Pattern SPACING = Pattern.compile("[\\p{Cc}\\p{Z}\\u202a-\\u202e\\u2066-\\u2069]+");

    static String titleFor(String locale) {
        return switch (locale) {
            case "de" -> "Heruntergeladene Kapitel";
            case "es" -> "Capítulos descargados";
            case "fr" -> "Chapitres téléchargés";
            case "ja" -> "ダウンロードした章";
            case "ko" -> "다운로드한 장";
            case "zh-Hans" -> "已下载章节";
            case "zh-Hant" -> "已下載章節";
            default -> "Downloaded chapters";
        };
    }

    AlertDialog show(Context context, Consumer<CopyInfo> select) {
        AlertDialog.Builder builder = new AlertDialog.Builder(context);
        ArrayAdapter<CharSequence> rows = new ArrayAdapter<>(builder.getContext(), R.layout.download_choice);
        for (CopyInfo copy : copies) {
            Label label = label(copy);
            SpannableStringBuilder row = new SpannableStringBuilder(label.chapter());
            row.setSpan(new StyleSpan(Typeface.BOLD), 0, row.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            row.append("\n").append(label.publication());
            if (!label.language().isEmpty()) row.append(" · ").append(label.language());
            String difference = difference(copy);
            if (!difference.isEmpty()) row.append("\n").append(difference);
            rows.add(row);
        }
        return builder.setTitle(title).setNegativeButton(android.R.string.cancel, null)
            .setAdapter(rows, (dialog, index) -> select.accept(copies.get(index))).show();
    }

    private record Label(String chapter, String publication, String language) {}

    private static Label label(CopyInfo copy) {
        String language = copy.chapter().language();
        return new Label(compact(copy.entry().chapterTitle()), compact(copy.entry().publicationTitle()),
            language == null ? "" : language);
    }

    private static String compact(String value) {
        String text = SPACING.matcher(value).replaceAll(" ").trim();
        if (text.isEmpty()) return "—";
        if (text.codePointCount(0, text.length()) <= 48) return text;
        return text.substring(0, text.offsetByCodePoints(0, 32)) + "…"
            + text.substring(text.offsetByCodePoints(text.length(), -15));
    }

    // Compare what fits in the row. Only name pin fields needed to distinguish identical labels.
    String difference(CopyInfo selected) {
        Label visible = label(selected);
        List<Chapter> peers = new ArrayList<>();
        for (CopyInfo other : copies) {
            if (!selected.chapter().equals(other.chapter()) && visible.equals(label(other))) peers.add(other.chapter());
        }
        Chapter chapter = selected.chapter();
        StringBuilder result = new StringBuilder();
        distinguish(result, peers, chapter, "release", Chapter::release);
        distinguish(result, peers, chapter, "occurrence", Chapter::occurrence);
        distinguish(result, peers, chapter, "locale", Chapter::locale);
        distinguish(result, peers, chapter, "catalogue", Chapter::catalogue);
        distinguish(result, peers, chapter, "source", item -> item.source().key);
        distinguish(result, peers, chapter, chapter.source().key, Chapter::bodyId);
        distinguish(result, peers, chapter, "bodyRevision", Chapter::revision);
        distinguish(result, peers, chapter, "bodySha256", Chapter::sha256);
        return result.toString();
    }

    private static void distinguish(StringBuilder result, List<Chapter> peers, Chapter chapter, String name,
        Function<Chapter, String> field) {
        if (peers.isEmpty()) return;
        String value = field.apply(chapter);
        int length = value.length() <= 12 ? value.length() : 8;
        for (Chapter peer : peers) {
            String other = field.apply(peer);
            if (value.equals(other)) continue;
            while (length < value.length() && other.endsWith(value.substring(value.length() - length))) length++;
        }
        if (!peers.removeIf(peer -> !value.equals(field.apply(peer)))) return;
        if (result.length() > 0) result.append(" · ");
        result.append(name).append(' ');
        if (length < value.length()) result.append("…").append(value.substring(value.length() - length));
        else result.append(value);
    }
}
