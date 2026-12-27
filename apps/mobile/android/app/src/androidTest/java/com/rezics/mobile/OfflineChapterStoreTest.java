package com.rezics.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public final class OfflineChapterStoreTest {
    private static final String ORIGIN = "https://reader.test";
    private static final String TEXT = "A paper lantern waits for the first boat beyond the headland.";

    private File testDirectory;
    private OfflineChapterStore store;

    @Before
    public void createTestDirectory() {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        testDirectory = new File(context.getNoBackupFilesDir(), "offline-test-" + UUID.randomUUID());
        store = new OfflineChapterStore(testDirectory, ORIGIN);
    }

    @After
    public void removeTestStorage() {
        removeTestFile(testDirectory);
    }

    @Test
    public void resumesTheExactChapterFromDiskAndRemovesOnlyItsOwnCopy() throws Exception {
        Fixture original = fixture(2);
        Fixture otherRelease = fixture(10);
        assertNull(store.readLastHref());

        store.write(original.chapter(), original.manifest());
        OfflineChapterStore resumed = new OfflineChapterStore(testDirectory, ORIGIN);
        assertEquals(original.chapter().href(), resumed.readLastHref());
        assertEquals(original.manifest().toString(), resumed.read(original.chapter()).toString());
        assertNull(resumed.read(otherRelease.chapter()));
        assertNull(new OfflineChapterStore(testDirectory, "https://another.test").readLastHref());

        resumed.remove(otherRelease.chapter());
        assertNotNull(store.read(original.chapter()));
        resumed.remove(original.chapter());
        assertNull(store.readLastHref());
        assertNull(store.read(original.chapter()));
    }

    @Test
    public void restoresManuscriptAndPostIndependentlyEvenWithIdenticalBodyIds() throws Exception {
        Fixture original = manuscript();
        Fixture reused = fixture(2);
        String viewer = id(40);
        store.write(original.chapter(), original.manifest());
        OfflineChapterStore.LocalPosition position = store.writePosition(
            original.chapter(), viewer, new JSONObject().put("blockId", "first-passage").put("offset", 4)
        );
        assertNull(store.read(reused.chapter()));
        assertThrows(IllegalArgumentException.class, () -> store.write(original.chapter(), reused.manifest()));
        assertThrows(IllegalArgumentException.class, () -> store.write(reused.chapter(), original.manifest()));
        store.write(reused.chapter(), reused.manifest());

        OfflineChapterStore resumed = new OfflineChapterStore(testDirectory, ORIGIN);
        assertEquals(2, resumed.list().size());
        assertEquals(position, resumed.readPosition(original.chapter(), viewer));
        assertNull(resumed.readPosition(original.chapter(), id(41)));
        assertNull(resumed.readPosition(reused.chapter(), viewer));
        assertNull(new OfflineChapterStore(testDirectory, "https://another.test").readLastHref());
        resumed.remove(reused.chapter());
        assertEquals(original.chapter().href(), resumed.readLastHref());
        assertEquals(original.manifest().toString(), resumed.read(original.chapter()).toString());
    }

    @Test
    public void refusesWrongCatalogueLanguageAndBytesBeforeReplacingOrReopening() throws Exception {
        Fixture original = manuscript();
        store.write(original.chapter(), original.manifest());
        for (String key : new String[] { "catalogueId", "documentId", "revisionId", "sha256", "postId", "threadId" }) {
            JSONObject replacement = manuscript().manifest();
            JSONObject target = replacement.getJSONObject("resolution").getJSONObject("occurrence").getJSONObject("target");
            target.put(key, key.equals("sha256") ? "0".repeat(64) : id(99));
            assertThrows(IllegalArgumentException.class, () -> store.write(original.chapter(), replacement));
        }
        JSONObject wrongLanguage = manuscript().manifest();
        wrongLanguage.getJSONObject("resolution").getJSONObject("occurrence").put("selectedLanguage", "fr");
        assertThrows(IllegalArgumentException.class, () -> store.write(original.chapter(), wrongLanguage));
        JSONObject corrupt = manuscript().manifest();
        corrupt.getJSONObject("resolution").getJSONObject("document").put("canonicalBytes", "YQ==");
        assertThrows(IllegalArgumentException.class, () -> store.write(original.chapter(), corrupt));
        assertEquals(original.manifest().toString(), store.read(original.chapter()).toString());

        File file = new File(testDirectory, "offline-chapter.json");
        JSONObject record = new JSONObject().put("origin", ORIGIN).put("href", original.chapter().href());
        for (JSONObject invalid : new JSONObject[] { corrupt, fixture(2).manifest(), wrongLanguage }) {
            Files.write(file.toPath(), record.put("manifest", invalid).toString().getBytes(StandardCharsets.UTF_8));
            OfflineChapterStore reopened = new OfflineChapterStore(testDirectory, ORIGIN);
            assertNull(reopened.readLastHref());
            assertNull(reopened.read(original.chapter()));
            assertTrue(reopened.list().isEmpty());
        }
    }

    @Test
    public void preservesACompleteDownloadWhenAnInvalidReplacementIsRefused() throws Exception {
        Fixture original = fixture(2);
        Fixture replacement = fixture(10);
        store.write(original.chapter(), original.manifest());

        JSONObject document = replacement.manifest().getJSONObject("resolution").getJSONObject("document");
        JSONObject incomplete = new JSONObject(replacement.manifest().toString());
        incomplete.getJSONObject("resolution").remove("document");
        assertThrows(IllegalArgumentException.class, () -> store.write(replacement.chapter(), incomplete));
        document.put("licence", "all-rights-reserved");
        assertThrows(IllegalArgumentException.class, () -> store.write(replacement.chapter(), replacement.manifest()));
        document.put("licence", "CC0-1.0").put("sha256", "0".repeat(64));
        assertThrows(IllegalArgumentException.class, () -> store.write(replacement.chapter(), replacement.manifest()));
        assertEquals(original.chapter().href(), store.readLastHref());
        assertNull(store.read(replacement.chapter()));

        Fixture admitted = fixture(10);
        store.write(admitted.chapter(), admitted.manifest());
        assertEquals(admitted.manifest().toString(), store.read(admitted.chapter()).toString());
        assertEquals(original.manifest().toString(), store.read(original.chapter()).toString());
    }

    @Test
    public void listsTwoExactChaptersAndRemovesOnlyTheSelectedCopyAfterReopen() throws Exception {
        Fixture first = fixture(2);
        Fixture second = fixture(
            10, 11, "Evening crossings", "The second boat", "The last boat follows the evening light."
        );
        String viewer = id(40);
        store.write(first.chapter(), first.manifest());
        store.write(second.chapter(), second.manifest());
        assertTrue(new File(testDirectory, "offline-chapter.json").isFile());
        OfflineChapterStore.LocalPosition firstPosition = store.writePosition(
            first.chapter(), viewer, new JSONObject().put("blockId", "first-passage").put("offset", 0)
        );
        OfflineChapterStore.LocalPosition secondPosition = store.writePosition(
            second.chapter(), viewer, new JSONObject().put("blockId", "second-passage").put("offset", 7)
        );

        OfflineChapterStore reopened = new OfflineChapterStore(testDirectory, ORIGIN);
        List<OfflineChapterStore.Entry> entries = reopened.list();
        assertEquals(2, entries.size());
        assertEntry(entries, first, "Headland", "The first boat");
        assertEntry(entries, second, "Evening crossings", "The second boat");
        assertEquals(first.manifest().toString(), reopened.read(first.chapter()).toString());
        assertEquals(second.manifest().toString(), reopened.read(second.chapter()).toString());
        assertEquals(firstPosition, reopened.readPosition(first.chapter(), viewer));
        assertEquals(secondPosition, reopened.readPosition(second.chapter(), viewer));
        assertNull(reopened.readPosition(second.chapter(), id(41)));
        assertEquals(0, new OfflineChapterStore(testDirectory, "https://another.test").list().size());

        reopened.remove(first.chapter());
        assertNull(reopened.read(first.chapter()));
        assertNull(reopened.readPosition(first.chapter(), viewer));
        entries = reopened.list();
        assertEquals(1, entries.size());
        assertEntry(entries, second, "Evening crossings", "The second boat");
        assertEquals(second.manifest().toString(), reopened.read(second.chapter()).toString());
        assertFalse(reopened.removePosition(second.chapter(), viewer, firstPosition.revision()));
        assertEquals(secondPosition, reopened.readPosition(second.chapter(), viewer));
    }

    @Test
    public void aDamagedChapterOffersDistinctIntactCopiesUntilRemoved() throws Exception {
        Fixture requested = fixture(2);
        String title = "The crossing beyond the distant lighthouse";
        Fixture first = fixture(10, 4, "Headland", title + "east" + title, TEXT);
        Fixture second = fixture(11, 4, "Headland", title + "west" + title, TEXT);
        store.write(requested.chapter(), requested.manifest());
        store.write(first.chapter(), first.manifest());
        store.write(second.chapter(), second.manifest());
        assertTrue(store.recovery(requested.chapter()).alternatives().isEmpty());

        Files.write(new File(testDirectory, "offline-chapter.json").toPath(), new byte[] { 0 });
        OfflineChapterStore.Recovery missing = store.recovery(requested.chapter());
        assertFalse(missing.available());
        assertEquals(2, missing.alternatives().size());
        DownloadPicker picker = new DownloadPicker(requested.chapter().href(), "Downloaded chapters", missing.alternatives());
        for (OfflineChapterStore.CopyInfo copy : picker.copies()) {
            assertTrue(copy.current());
            assertTrue(picker.difference(copy).contains(copy.chapter().release().substring(28)));
            assertNotNull(store.read(copy.chapter()));
            store.remove(copy.chapter());
            assertFalse(copy.current());
        }
        assertTrue(store.recovery(requested.chapter()).alternatives().isEmpty());
    }

    @Test
    public void refusesANinthDistinctChapterUntilSpaceIsFreed() throws Exception {
        assertEquals(8, OfflineChapterStore.MAX_CHAPTERS);
        int firstRelease = 20;
        for (int index = 0; index < OfflineChapterStore.MAX_CHAPTERS; index++) {
            Fixture chapter = fixture(firstRelease + index);
            store.write(chapter.chapter(), chapter.manifest());
        }
        assertEquals(OfflineChapterStore.MAX_CHAPTERS, store.list().size());

        Fixture extra = fixture(firstRelease + OfflineChapterStore.MAX_CHAPTERS);
        assertThrows(OfflineChapterStore.FullException.class, () -> store.write(extra.chapter(), extra.manifest()));
        assertNull(store.read(extra.chapter()));
        assertEquals(OfflineChapterStore.MAX_CHAPTERS, store.list().size());

        Fixture first = fixture(firstRelease);
        JSONObject refreshed = new JSONObject(first.manifest().toString()).put("publicationTitle", "Headland crossings");
        store.write(first.chapter(), refreshed);
        assertEquals(OfflineChapterStore.MAX_CHAPTERS, store.list().size());
        assertEntry(store.list(), first, "Headland crossings", "The first boat");
        assertEquals(refreshed.toString(), store.read(first.chapter()).toString());

        Fixture discarded = fixture(firstRelease + 1);
        store.remove(discarded.chapter());
        store.write(extra.chapter(), extra.manifest());
        assertEquals(OfflineChapterStore.MAX_CHAPTERS, store.list().size());
        assertNull(store.read(discarded.chapter()));
        assertEquals(extra.manifest().toString(), store.read(extra.chapter()).toString());
        assertEquals(refreshed.toString(), store.read(first.chapter()).toString());
    }

    private static void assertEntry(
        List<OfflineChapterStore.Entry> entries, Fixture fixture, String publicationTitle, String chapterTitle
    ) {
        OfflineChapterStore.Entry entry = entries.stream()
            .filter(item -> fixture.chapter().href().equals(item.href()))
            .findFirst()
            .orElseThrow();
        assertEquals(publicationTitle, entry.publicationTitle());
        assertEquals(chapterTitle, entry.chapterTitle());
    }

    private static void removeTestFile(File file) {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) removeTestFile(child);
        if (!file.delete() && file.exists()) throw new AssertionError("Could not remove test storage: " + file);
    }

    private static Fixture fixture(int release) throws Exception {
        return fixture(release, 4, "Headland", "The first boat", TEXT);
    }

    private static Fixture fixture(
        int release, int occurrenceId, String publicationTitle, String chapterTitle, String text
    ) throws Exception {
        return fixture(release, occurrenceId, publicationTitle, chapterTitle, text, false);
    }

    private static Fixture manuscript() throws Exception {
        return fixture(2, 4, "Headland", "The first boat", TEXT, true);
    }

    private static Fixture fixture(
        int release, int occurrenceId, String publicationTitle, String chapterTitle, String text, boolean manuscript
    ) throws Exception {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        String hash = hex(MessageDigest.getInstance("SHA-256").digest(bytes));
        String bodyId = id(occurrenceId + 3);
        String revision = id(occurrenceId + 4);
        String href = "/en/books/" + id(1) + "/read?view=chapter&release=" + id(release) + "&occurrence="
            + id(occurrenceId) + (manuscript ? "&bodyDocument=" : "&bodyPost=") + bodyId
            + "&bodyRevision=" + revision + "&bodySha256=" + hash
            + "&bodyLanguage=en";
        OfflineChapterStore.Chapter chapter = OfflineChapterStore.parseHref(ORIGIN, href);
        assertNotNull(chapter);

        JSONObject target = new JSONObject().put("revisionId", revision).put("sha256", hash);
        if (manuscript) target.put("catalogueId", id(1)).put("documentId", bodyId);
        else target.put("threadId", id(6)).put("postId", bodyId);
        JSONObject occurrence = new JSONObject().put("kind", "chapter").put("availability", "available")
            .put("occurrenceId", id(occurrenceId)).put("parentId", JSONObject.NULL).put("position", 0)
            .put("title", chapterTitle).put("selectedLanguage", "en").put("target", target);
        JSONObject document = new JSONObject().put("encoding", "base64")
            .put("canonicalBytes", Base64.getEncoder().encodeToString(bytes)).put("sha256", hash)
            .put("authorId", id(9)).put("licence", "CC0-1.0");
        JSONObject resolution = new JSONObject().put("kind", "publication").put("catalogueId", id(1))
            .put("revisionId", id(release)).put("sourceRevisionId", id(3)).put("selectedLanguage", "en")
            .put("occurrence", occurrence).put("document", document);
        JSONObject manifest = new JSONObject().put("version", 1).put("permission", "retain-offline")
            .put("locale", "en").put("publicationTitle", publicationTitle).put("resolution", resolution);
        return new Fixture(chapter, manifest);
    }

    private static String id(int number) {
        return "01800000-0000-7000-8000-" + String.format(java.util.Locale.ROOT, "%012d", number);
    }

    private static String hex(byte[] bytes) {
        StringBuilder digest = new StringBuilder(64);
        for (byte value : bytes) {
            digest.append(Character.forDigit((value & 0xff) >>> 4, 16));
            digest.append(Character.forDigit(value & 0xf, 16));
        }
        return digest.toString();
    }

    private record Fixture(OfflineChapterStore.Chapter chapter, JSONObject manifest) {}
}
