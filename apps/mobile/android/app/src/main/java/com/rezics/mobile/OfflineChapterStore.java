package com.rezics.mobile;

import android.util.AtomicFile;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLongArray;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

/** Explicitly downloaded publication chapters, scoped to their issuing Web host. */
final class OfflineChapterStore {
    static final int MAX_CHAPTERS = 8;
    private static final int MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
    private static final int MAX_ENCODED_DOCUMENT_BYTES = (MAX_DOCUMENT_BYTES + 2) / 3 * 4;
    private static final int MAX_FILE_BYTES = 3 * 1024 * 1024;
    private static final String HOSTED_ID = "[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
    private static final Pattern ID = Pattern.compile(HOSTED_ID);
    private static final Pattern POSITION_REVISION = Pattern.compile(
        "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"
    );
    private static final Pattern SHA256 = Pattern.compile("[0-9a-f]{64}");
    private static final Pattern BODY_LANGUAGE = Pattern.compile("[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*");
    private static final Pattern BASE64 = Pattern.compile("[A-Za-z0-9+/]++={0,2}");
    private static final Pattern PATH = Pattern.compile(
        "/(en|zh-Hant|zh-Hans|ja|ko|de|fr|es)/books/(" + HOSTED_ID + ")/read"
    );
    // The Activity and plugin instances share the same bounded set of slots.
    private static final Object FILE_LOCK = new Object();
    // Previews live only in this process. A new copy in the same slot invalidates even an identical pin.
    private static final AtomicLongArray COPY_REVISIONS = new AtomicLongArray(MAX_CHAPTERS);

    private final List<AtomicFile> files = new ArrayList<>(MAX_CHAPTERS);
    private final String origin;

    OfflineChapterStore(File noBackupDirectory, String origin) {
        this.origin = origin;
        for (int slot = 0; slot < MAX_CHAPTERS; slot++) {
            String name = slot == 0 ? "offline-chapter.json" : "offline-chapter-" + slot + ".json";
            files.add(new AtomicFile(new File(noBackupDirectory, name)));
        }
    }

    enum Source {
        POST("bodyPost"), DOCUMENT("bodyDocument");

        final String key;

        Source(String key) {
            this.key = key;
        }
    }

    record Chapter(String locale, String catalogue, String release, String occurrence, Source source, String bodyId,
        String revision, String sha256, String language) {
        String href() {
            return "/" + locale + "/books/" + catalogue + "/read?view=chapter&release=" + release
                + "&occurrence=" + occurrence + "&" + source.key + "=" + bodyId + "&bodyRevision=" + revision
                + "&bodySha256=" + sha256 + (language == null ? "" : "&bodyLanguage=" + language);
        }
    }

    record Position(String blockId, int offset) {}

    record Entry(String href, String publicationTitle, String chapterTitle) {}

    record CopyInfo(Chapter chapter, Entry entry, String sourceRevisionId, int slot, long revision) {
        boolean current() {
            return COPY_REVISIONS.get(slot) == revision;
        }
    }

    static final class FullException extends IOException {
        FullException() {
            super("The offline chapter library is full");
        }
    }

    // This revision guards removal of the saved device position.
    record LocalPosition(String revision, Position position) {}

    // The retained chapter belongs to the origin. Each viewer owns only their own position in it.
    private record Download(Chapter chapter, JSONObject manifest, Map<String, LocalPosition> positions) {
        Entry entry() {
            JSONObject occurrence = manifest.optJSONObject("resolution").optJSONObject("occurrence");
            return new Entry(chapter.href(), text(manifest, "publicationTitle"), text(occurrence, "title"));
        }
    }

    private record StoredDownload(AtomicFile file, Download download) {}

    static Chapter parseHref(String origin, String href) {
        if (origin == null || href == null || href.length() > 1024) return null;
        URI uri = MobileLinks.parse(href.startsWith("/") ? origin + href : href);
        if (uri == null || !origin.equals(uri.getScheme() + "://" + uri.getRawAuthority())
            || uri.getRawFragment() != null) return null;
        Map<String, String> query = NativeSignIn.parseQuery(uri.getRawQuery());
        String view = query.get("view");
        int expectedKeys = 5 + (view == null ? 0 : 1) + (query.containsKey("bodyLanguage") ? 1 : 0);
        if (query.size() != expectedKeys || (view != null && !"chapter".equals(view))) return null;
        return parsePin(uri, query);
    }

    // A Web visit can order its pin differently and carry return coordinates absent from the download key.
    static Chapter readerChapter(String origin, String path) {
        if (path == null || !path.startsWith("/")) return null;
        URI uri = MobileLinks.parse(origin + path);
        if (uri == null || uri.getRawFragment() != null) return null;
        Map<String, String> query = NativeSignIn.parseQuery(uri.getRawQuery());
        if (!"chapter".equals(query.getOrDefault("view", "chapter"))) return null;
        return parsePin(uri, query);
    }

    // Online visits may have no pin or carry extra navigation context. Never restore a partial or mixed pin.
    static boolean validReaderSelection(URI uri) {
        String raw = uri.getRawQuery();
        if (raw == null || raw.isEmpty()) return true;
        Map<String, String> query = NativeSignIn.parseQuery(raw);
        if (query.isEmpty()) return false;
        if (!query.containsKey(Source.POST.key) && !query.containsKey(Source.DOCUMENT.key)
            && !query.containsKey("bodyRevision") && !query.containsKey("bodySha256")
            && !query.containsKey("bodyLanguage")) return true;
        return parsePin(uri, query) != null;
    }

    private static Chapter parsePin(URI uri, Map<String, String> query) {
        Matcher path = PATH.matcher(uri.getRawPath());
        if (!path.matches()) return null;
        String release = query.get("release");
        String occurrence = query.get("occurrence");
        boolean document = query.containsKey(Source.DOCUMENT.key);
        if (document == query.containsKey(Source.POST.key)) return null;
        Source source = document ? Source.DOCUMENT : Source.POST;
        String bodyId = query.get(source.key);
        String revision = query.get("bodyRevision");
        String sha256 = query.get("bodySha256");
        String language = query.get("bodyLanguage");
        if (!matches(ID, release) || !matches(ID, occurrence) || !matches(ID, bodyId) || !matches(ID, revision)
            || !matches(SHA256, sha256)) return null;
        if (language != null && (language.length() > 63 || !matches(BODY_LANGUAGE, language)
            || !language.equals(Locale.forLanguageTag(language).toLanguageTag()))) return null;
        String catalogue = path.group(2);
        if (document) {
            // Hosted UUID bytes 10 and 11 route each manuscript and its revisions to the catalogue's home.
            String route = catalogue.substring(24, 28);
            if (catalogue.equals(bodyId) || !bodyId.startsWith(route, 24) || !revision.startsWith(route, 24)
                || !release.startsWith(route, 24) || !occurrence.startsWith(route, 24)) return null;
        }
        return new Chapter(path.group(1), catalogue, release, occurrence, source, bodyId, revision, sha256, language);
    }

    String readLastHref() {
        synchronized (FILE_LOCK) {
            for (AtomicFile file : filesByRecentUpdate()) {
                try {
                    Download download = readDownload(file);
                    if (download != null) return download.chapter().href();
                } catch (IOException unreadable) {
                    // Another intact download can still supply the launch route.
                }
            }
            return null;
        }
    }

    List<Entry> list() throws IOException {
        synchronized (FILE_LOCK) {
            List<Entry> entries = new ArrayList<>(MAX_CHAPTERS);
            for (AtomicFile file : filesByRecentUpdate()) {
                Download download = readDownload(file);
                if (download != null) entries.add(download.entry());
            }
            return entries;
        }
    }

    // A failed exact load can offer other copies, but only Android sees their identities.
    record Recovery(boolean available, List<CopyInfo> alternatives) {}

    Recovery recovery(Chapter requested) {
        synchronized (FILE_LOCK) {
            List<CopyInfo> choices = new ArrayList<>(MAX_CHAPTERS);
            for (AtomicFile file : filesByRecentUpdate()) {
                try {
                    Download download = readDownload(file);
                    if (download == null) continue;
                    if (requested.equals(download.chapter())) return new Recovery(true, Collections.emptyList());
                    choices.add(copyInfo(file, download));
                } catch (IOException unreadable) {
                    // An unreadable slot cannot supply a choice or hide a readable sibling.
                }
            }
            return new Recovery(false, choices);
        }
    }

    private CopyInfo copyInfo(AtomicFile file, Download download) {
        int slot = files.indexOf(file);
        String sourceRevision = text(download.manifest().optJSONObject("resolution"), "sourceRevisionId");
        return new CopyInfo(download.chapter(), download.entry(), sourceRevision, slot, COPY_REVISIONS.get(slot));
    }

    CopyInfo inspect(Chapter chapter) throws IOException {
        synchronized (FILE_LOCK) {
            StoredDownload stored = find(chapter);
            return stored == null ? null : copyInfo(stored.file(), stored.download());
        }
    }

    boolean contains(Chapter chapter) throws IOException {
        synchronized (FILE_LOCK) {
            return find(chapter) != null;
        }
    }

    JSONObject read(Chapter chapter) throws IOException {
        synchronized (FILE_LOCK) {
            StoredDownload stored = find(chapter);
            return stored == null ? null : stored.download().manifest();
        }
    }

    void write(Chapter chapter, JSONObject manifest) throws IOException, JSONException {
        if (!matchesManifest(chapter, manifest)) throw new IllegalArgumentException("Invalid offline chapter");
        synchronized (FILE_LOCK) {
            AtomicFile available = null;
            Map<String, LocalPosition> positions = new LinkedHashMap<>();
            for (AtomicFile file : files) {
                Download previous = readDownload(file);
                if (previous == null) {
                    if (available == null) available = file;
                } else if (chapter.equals(previous.chapter())) {
                    available = file;
                    positions = previous.positions();
                    break;
                }
            }
            if (available == null) throw new FullException();
            COPY_REVISIONS.incrementAndGet(files.indexOf(available));
            writeDownload(available, new Download(chapter, manifest, positions));
        }
    }

    void remove(Chapter chapter) throws IOException {
        synchronized (FILE_LOCK) {
            StoredDownload stored = find(chapter);
            if (stored == null) return;
            AtomicFile file = stored.file();
            COPY_REVISIONS.incrementAndGet(files.indexOf(file));
            file.delete();
            try (FileInputStream remaining = file.openRead()) {
                throw new IOException("Could not remove offline chapter");
            } catch (FileNotFoundException removed) {
                // Removal is complete when AtomicFile can no longer open the retained record.
            }
        }
    }

    LocalPosition readPosition(Chapter chapter, String viewer) throws IOException {
        requireViewer(viewer);
        synchronized (FILE_LOCK) {
            StoredDownload stored = find(chapter);
            return stored == null ? null : stored.download().positions().get(viewer);
        }
    }

    LocalPosition writePosition(Chapter chapter, String viewer, JSONObject input) throws IOException, JSONException {
        requireViewer(viewer);
        Position position = input != null && input.length() == 2 ? parsePosition(input) : null;
        if (position == null) throw new IllegalArgumentException("Invalid device reading position");
        synchronized (FILE_LOCK) {
            StoredDownload stored = find(chapter);
            if (stored == null) throw new IllegalArgumentException("The exact chapter is not downloaded");
            Download download = stored.download();
            LocalPosition previous = download.positions().get(viewer);
            if (previous != null && position.equals(previous.position())) return previous;
            LocalPosition next = new LocalPosition(UUID.randomUUID().toString(), position);
            download.positions().put(viewer, next);
            writeDownload(stored.file(), download);
            return next;
        }
    }

    boolean removePosition(Chapter chapter, String viewer, String revision) throws IOException, JSONException {
        requireViewer(viewer);
        if (!matches(POSITION_REVISION, revision)) throw new IllegalArgumentException("Invalid device position revision");
        synchronized (FILE_LOCK) {
            StoredDownload stored = find(chapter);
            if (stored == null) return false;
            Download download = stored.download();
            LocalPosition current = download.positions().get(viewer);
            if (current == null || !revision.equals(current.revision())) return false;
            download.positions().remove(viewer);
            writeDownload(stored.file(), download);
            return true;
        }
    }

    private List<AtomicFile> filesByRecentUpdate() {
        List<AtomicFile> sorted = new ArrayList<>(files);
        sorted.sort(Comparator.comparingLong((AtomicFile file) -> file.getBaseFile().lastModified()).reversed());
        return sorted;
    }

    private StoredDownload find(Chapter chapter) throws IOException {
        IOException failure = null;
        for (AtomicFile file : files) {
            try {
                Download download = readDownload(file);
                if (download != null && chapter.equals(download.chapter())) return new StoredDownload(file, download);
            } catch (IOException unreadable) {
                failure = unreadable;
            }
        }
        if (failure != null) throw failure;
        return null;
    }

    private void writeDownload(AtomicFile file, Download download) throws IOException, JSONException {
        JSONObject record = new JSONObject().put("origin", origin).put("href", download.chapter().href())
            .put("manifest", download.manifest());
        if (!download.positions().isEmpty()) {
            JSONObject positions = new JSONObject();
            for (Map.Entry<String, LocalPosition> entry : download.positions().entrySet()) {
                LocalPosition value = entry.getValue();
                positions.put(entry.getKey(), new JSONObject().put("revision", value.revision())
                    .put("blockId", value.position().blockId()).put("offset", value.position().offset()));
            }
            record.put("position", positions);
        }
        byte[] bytes = record.toString().getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_FILE_BYTES) throw new IllegalArgumentException("Offline chapter is too large");

        FileOutputStream stream = file.startWrite();
        try {
            stream.write(bytes);
            file.finishWrite(stream);
        } catch (IOException failure) {
            file.failWrite(stream);
            throw failure;
        }
        // AtomicFile reports publication failures through logging. Confirm the new record is readable.
        if (!Arrays.equals(bytes, readBytes(file))) throw new IOException("Could not publish offline chapter");
    }

    private Download readDownload(AtomicFile file) throws IOException {
        byte[] bytes = readBytes(file);
        if (bytes == null) return null;
        try {
            JSONObject record = new JSONObject(new String(bytes, StandardCharsets.UTF_8));
            if (record.length() != 3 + (record.has("position") ? 1 : 0) || !origin.equals(text(record, "origin"))) return null;
            String href = text(record, "href");
            Chapter chapter = parseHref(origin, href);
            JSONObject manifest = record.optJSONObject("manifest");
            if (chapter == null || !chapter.href().equals(href) || !matchesManifest(chapter, manifest)) return null;
            // Optional position metadata is independent of the valid downloaded chapter.
            return new Download(chapter, manifest, readPositions(record.optJSONObject("position")));
        } catch (JSONException malformed) {
            return null;
        }
    }

    private static Map<String, LocalPosition> readPositions(JSONObject input) {
        Map<String, LocalPosition> positions = new LinkedHashMap<>();
        if (input == null) return positions;
        for (var keys = input.keys(); keys.hasNext();) {
            String viewer = keys.next();
            JSONObject value = input.optJSONObject(viewer);
            if (!matches(ID, viewer) || value == null || value.length() != 3) continue;
            String revision = text(value, "revision");
            Position position = parsePosition(value);
            if (matches(POSITION_REVISION, revision) && position != null)
                positions.put(viewer, new LocalPosition(revision, position));
        }
        return positions;
    }

    private static Position parsePosition(JSONObject input) {
        String blockId = text(input, "blockId");
        if (blockId == null || blockId.isEmpty() || blockId.length() > 128) return null;
        if (!(input.opt("offset") instanceof Number number)) return null;
        double offset = number.doubleValue();
        if (!(offset >= 0 && offset <= MAX_DOCUMENT_BYTES && offset == Math.floor(offset))) return null;
        return new Position(blockId, (int) offset);
    }

    private static void requireViewer(String viewer) {
        if (!matches(ID, viewer)) throw new IllegalArgumentException("Invalid device position viewer");
    }

    private static byte[] readBytes(AtomicFile file) throws IOException {
        try (FileInputStream input = file.openRead()) {
            if (input.getChannel().size() > MAX_FILE_BYTES) return null;
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (count > MAX_FILE_BYTES - output.size()) return null;
                output.write(buffer, 0, count);
            }
            return output.toByteArray();
        } catch (FileNotFoundException missing) {
            return null;
        }
    }

    private static boolean matchesManifest(Chapter chapter, JSONObject manifest) {
        if (manifest == null || manifest.length() != 5
            || !(manifest.opt("version") instanceof Number version) || version.doubleValue() != 1
            || !"retain-offline".equals(text(manifest, "permission"))
            || !chapter.locale().equals(text(manifest, "locale"))
            || !boundedText(manifest, "publicationTitle", 512)) return false;

        JSONObject resolution = manifest.optJSONObject("resolution");
        if (resolution == null || resolution.length() != 6 + (resolution.has("selectedLanguage") ? 1 : 0)
            || !"publication".equals(text(resolution, "kind"))
            || !chapter.catalogue().equals(text(resolution, "catalogueId"))
            || !chapter.release().equals(text(resolution, "revisionId"))
            || !matches(ID, text(resolution, "sourceRevisionId"))
            || (resolution.has("selectedLanguage") && !matchesLanguage(resolution, chapter.language()))) return false;

        JSONObject occurrence = resolution.optJSONObject("occurrence");
        if (occurrence == null || occurrence.length() != 7 + (occurrence.has("selectedLanguage") ? 1 : 0)
            || !"chapter".equals(text(occurrence, "kind"))
            || !"available".equals(text(occurrence, "availability"))
            || !chapter.occurrence().equals(text(occurrence, "occurrenceId"))
            || (occurrence.opt("parentId") != JSONObject.NULL && !matches(ID, text(occurrence, "parentId")))
            || !validPosition(occurrence.opt("position")) || !boundedText(occurrence, "title", 256)
            || !matchesLanguage(occurrence, chapter.language())) return false;

        JSONObject target = occurrence.optJSONObject("target");
        if (target == null || target.length() != 4 || !chapter.revision().equals(text(target, "revisionId"))
            || !chapter.sha256().equals(text(target, "sha256"))) return false;
        if (chapter.source() == Source.DOCUMENT) {
            if (!chapter.catalogue().equals(text(target, "catalogueId"))
                || !chapter.bodyId().equals(text(target, "documentId"))) return false;
        } else if (!matches(ID, text(target, "threadId")) || !chapter.bodyId().equals(text(target, "postId"))) {
            return false;
        }

        JSONObject document = resolution.optJSONObject("document");
        return document != null && document.length() == 5 && "base64".equals(text(document, "encoding"))
            && "CC0-1.0".equals(text(document, "licence")) && chapter.sha256().equals(text(document, "sha256"))
            && matches(ID, text(document, "authorId"))
            && matchesDocument(text(document, "canonicalBytes"), chapter.sha256());
    }

    private static boolean matchesDocument(String value, String sha256) {
        if (value == null || value.length() < 4 || value.length() > MAX_ENCODED_DOCUMENT_BYTES
            || value.length() % 4 != 0 || !matches(BASE64, value)) return false;
        int padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
        if (value.length() / 4 * 3 - padding > MAX_DOCUMENT_BYTES) return false;
        try {
            byte[] bytes = Base64.getDecoder().decode(value);
            if (!Base64.getEncoder().encodeToString(bytes).equals(value)) return false;
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(bytes);
            for (int i = 0; i < digest.length; i++) {
                if (Character.forDigit((digest[i] & 0xff) >>> 4, 16) != sha256.charAt(2 * i)
                    || Character.forDigit(digest[i] & 0xf, 16) != sha256.charAt(2 * i + 1)) return false;
            }
            return true;
        } catch (IllegalArgumentException malformed) {
            return false;
        } catch (NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException(unavailable);
        }
    }

    private static boolean validPosition(Object value) {
        if (!(value instanceof Number number)) return false;
        double position = number.doubleValue();
        return position >= 0 && position <= 9_007_199_254_740_991d && position == Math.floor(position);
    }

    private static boolean matchesLanguage(JSONObject object, String language) {
        Object selected = object.opt("selectedLanguage");
        return selected == null || selected == JSONObject.NULL ? language == null : Objects.equals(language, selected);
    }

    private static boolean boundedText(JSONObject object, String key, int maxLength) {
        String value = text(object, key);
        return value != null && !value.isEmpty() && value.length() <= maxLength;
    }

    private static String text(JSONObject object, String key) {
        return object.opt(key) instanceof String value ? value : null;
    }

    private static boolean matches(Pattern pattern, String value) {
        return value != null && pattern.matcher(value).matches();
    }
}
