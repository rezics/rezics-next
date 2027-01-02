package com.rezics.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public final class OfflineChapterLinkTest {
    private static final String ORIGIN = "https://rezics.com";
    private static final String CATALOGUE = "01800000-0000-7000-8000-000000000001";
    private static final String RELEASE = "01800000-0000-7000-8000-000000000002";
    private static final String OCCURRENCE = "01800000-0000-7000-8000-000000000004";
    private static final String POST = "01800000-0000-7000-8000-000000000007";
    private static final String REVISION = "01800000-0000-7000-8000-000000000008";
    private static final String HASH = "d".repeat(64);
    private static final String PATH = "/en/books/" + CATALOGUE + "/read";
    private static final String PIN = "&release=" + RELEASE + "&occurrence=" + OCCURRENCE + "&bodyPost=" + POST
        + "&bodyRevision=" + REVISION + "&bodySha256=" + HASH + "&bodyLanguage=zh-Hant";

    @Test
    public void retainsOnlyOneExactSourceAcrossPlaybackReturnAndSignIn() {
        String href = PATH + "?view=chapter" + PIN.replace("bodyPost", "bodyDocument");
        MobileLinks links = new MobileLinks(ORIGIN);
        String returned = href + "&returnCursor=a%2Fb%3D&language=automatic";
        assertEquals(returned, links.readerPath(ORIGIN + returned));
        assertEquals(returned, links.nativeReturnPath(returned));
        assertEquals(href, OfflineChapterStore.parseHref(ORIGIN, ORIGIN + href).href());
        assertNull(OfflineChapterStore.parseHref(ORIGIN, returned));
        String defaultLanguage = href.replace("&bodyLanguage=zh-Hant", "");
        assertEquals(defaultLanguage, OfflineChapterStore.parseHref(ORIGIN, defaultLanguage).href());

        String play = returned.replace("/read", "/play");
        assertEquals(play, links.nativeReturnPath(play));
        assertEquals(play, links.retryPath(ORIGIN + play, href));
        assertEquals(play, NativeSignIn.handoffDocumentPath(links, play));
        assertNull(OfflineChapterStore.parseHref(ORIGIN, href.replace("/read", "/play")));
        assertNull(links.nativeReturnPath(play + "#other"));
        assertNull(links.nativeReturnPath(play.replace("&release=" + RELEASE, "")));

        for (String invalid : new String[] {
            href + "&bodyPost=" + POST,
            href + "&bodyPost=",
            href + "&%62odyDocument=" + POST,
            href.replace("&bodyDocument=" + POST, ""),
            href.replace(POST, CATALOGUE),
            href.replace(POST, POST.replace("8000-0000", "8000-ffff")),
            href.replace(REVISION, REVISION.replace("8000-0000", "8000-ffff")),
            href.replace(RELEASE, RELEASE.replace("8000-0000", "8000-ffff")),
            href.replace("zh-Hant", "zh-hant")
        }) {
            assertNull(OfflineChapterStore.parseHref(ORIGIN, invalid));
            assertNull(links.nativeReturnPath(invalid));
        }
    }

    @Test
    public void restoresReturnCoordinatesOnlyForTheRequestedDownload() {
        MobileLinks links = new MobileLinks(ORIGIN);
        String download = PATH + "?view=chapter" + PIN;
        String request = PATH + "?returnCursor=a%2Fb%3D" + PIN;
        assertEquals(request, links.retryPath(ORIGIN + download, request));

        String otherRelease = download.replace(RELEASE, "01800000-0000-7000-8000-000000000003");
        assertEquals(otherRelease, links.retryPath(ORIGIN + otherRelease, request));
        String otherLanguage = download.replace("zh-Hant", "fr");
        assertEquals(otherLanguage, links.retryPath(ORIGIN + otherLanguage, request));
        assertNull(links.retryPath("https://elsewhere.test" + download, request));
    }

    @Test
    public void boundsLookupsToAnExactChapterAtTheConfiguredOrigin() {
        String href = PATH + "?view=chapter" + PIN;
        assertEquals(href, OfflineChapterStore.parseHref(ORIGIN, ORIGIN + href).href());
        assertEquals(href, OfflineChapterStore.parseHref(ORIGIN, PATH + "?" + PIN.substring(1)).href());
        assertNull(OfflineChapterStore.parseHref(ORIGIN, "https://elsewhere.test" + href));
        assertNull(OfflineChapterStore.parseHref(ORIGIN, "//elsewhere.test" + href));
        assertNull(OfflineChapterStore.parseHref(ORIGIN, "/storage/offline-chapter.json"));
        assertNull(OfflineChapterStore.parseHref(ORIGIN, href + "&release=" + RELEASE));
        assertNull(OfflineChapterStore.parseHref(ORIGIN, href + "&cursor=other-state"));
        assertNull(OfflineChapterStore.parseHref(ORIGIN, href + "#fragment"));
        assertNull(OfflineChapterStore.parseHref(ORIGIN, PATH + "?view=contents" + PIN));
        assertNull(OfflineChapterStore.parseHref(ORIGIN, PATH + "?release=" + RELEASE));
    }
}
