package com.rezics.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import org.junit.Test;

public final class SharedLinksTest {
    private static final String ORIGIN = "https://web.native.rezics.com";
    private static final String PUBLIC_ORIGIN = "https://rezics.com";
    private static final String DEBUG_ORIGIN = "com.rezics.mobile://open";
    private static final String SUBJECT_ID = "12345678-90ab-0123-4567-89abcdef0123";
    private static final String REALM_ID = "019c3acd-2ab4-4555-a7d3-5d2118abac41";
    private static final String COLLECTION_V7 = "019c3acd-2ab4-7555-a7d3-5d2118abac42";
    private static final String COLLECTION_V8 = "019c3acd-2ab4-8555-a7d3-5d2118abac43";
    private static final String SUBJECT = "/zh-Hant/subjects/" + SUBJECT_ID;
    private static final String SUBJECT_WITH_REALM = SUBJECT + "/%E6%9C%AC-e%CC%81-%D9%A2?realm=" + REALM_ID;
    private static final String COLLECTION = "/es/collections/" + COLLECTION_V7;
    private static final String BOOK = "/en/books/" + COLLECTION_V7 + "/read?release=" + COLLECTION_V8 + "&view=contents";
    private static final String GRANT = "a".repeat(43);
    private static final long START = 1_000_000;

    private final MobileLinks enabled = new MobileLinks(ORIGIN, true);

    @Test
    public void admitsSubjectsInTheSupportedLocalesAndPreservesTheSerializedTarget() {
        for (String locale : new String[] { "en", "zh-Hant", "zh-Hans", "ja", "ko", "de", "fr", "es" }) {
            String path = "/" + locale + "/subjects/" + SUBJECT_ID;
            assertEquals(path, enabled.sharedPath(ORIGIN + path));
        }
        assertEquals(SUBJECT_WITH_REALM, enabled.hostedPath(PUBLIC_ORIGIN + SUBJECT_WITH_REALM));
        assertEquals(SUBJECT + "/%E6%9C%AC", enabled.sharedPath(DEBUG_ORIGIN + SUBJECT + "/本"));
    }

    @Test
    public void limitsSubjectSlugsByUnicodeCodePoints() {
        String supplementaryLetter = "%F0%90%90%80";
        String path = SUBJECT + "/" + supplementaryLetter.repeat(60);
        assertEquals(path, enabled.sharedPath(ORIGIN + path));
        assertNull(enabled.sharedPath(ORIGIN + path + supplementaryLetter));
    }

    @Test
    public void admitsCollectionVersionsSevenAndEightWithTheirSupportedLayouts() {
        String versionEight = "/fr/collections/" + COLLECTION_V8;
        assertEquals(COLLECTION, enabled.sharedPath(ORIGIN + COLLECTION));
        assertEquals(COLLECTION + "?layout=grid", enabled.hostedPath(PUBLIC_ORIGIN + COLLECTION + "?layout=grid"));
        assertEquals(versionEight + "?layout=list", enabled.sharedPath(DEBUG_ORIGIN + versionEight + "?layout=list"));
    }

    @Test
    public void restoresTheSelectedLayoutOnlyOnReplayOfTheSameCollectionLink() {
        String launch = enabled.hostedPath(PUBLIC_ORIGIN + COLLECTION);
        String grid = COLLECTION + "?layout=grid";
        String saved = enabled.retryPath(ORIGIN + grid, null);
        String list = COLLECTION + "?layout=list";

        assertEquals(grid, enabled.restoreCollectionLayout(launch, launch, saved));
        assertEquals(COLLECTION, enabled.restoreCollectionLayout(grid, grid, COLLECTION));
        assertEquals(list, enabled.restoreCollectionLayout(list, launch, saved));
        assertEquals(launch, enabled.restoreCollectionLayout(launch, launch, grid.replace(COLLECTION_V7, COLLECTION_V8)));
        assertEquals(launch, enabled.restoreCollectionLayout(launch, launch, grid.replace("/es/", "/fr/")));
        assertEquals(launch, enabled.restoreCollectionLayout(launch, launch, grid + "&layout=list"));
        assertEquals(SUBJECT, enabled.restoreCollectionLayout(SUBJECT, SUBJECT, SUBJECT + "?realm=" + REALM_ID));
    }

    @Test
    public void defaultsSharedLinksOffAndKeepsTheBookPathAvailable() {
        for (MobileLinks disabled : new MobileLinks[] { new MobileLinks(ORIGIN), new MobileLinks(ORIGIN, false) }) {
            assertNull(disabled.sharedPath(ORIGIN + SUBJECT_WITH_REALM));
            assertNull(disabled.hostedPath(PUBLIC_ORIGIN + SUBJECT_WITH_REALM));
            assertNull(disabled.hostedPath(DEBUG_ORIGIN + COLLECTION));
            assertNull(NativeSignIn.returnTarget(disabled, signInUrl(SUBJECT_WITH_REALM)));
            assertNull(NativeSignIn.returnTarget(disabled, signInUrl(COLLECTION)));
            assertEquals(BOOK, disabled.hostedPath(PUBLIC_ORIGIN + BOOK));
            assertEquals(BOOK, NativeSignIn.returnTarget(disabled, signInUrl(BOOK)));
        }
        assertEquals(BOOK, enabled.hostedPath(ORIGIN + BOOK));
        assertNull(enabled.sharedPath(ORIGIN + BOOK));
    }

    @Test
    public void rejectsForeignAndLookalikeOrigins() {
        assertRejected(
            "https://other.example" + SUBJECT,
            "http://rezics.com" + SUBJECT,
            "https://rezics.com:443" + SUBJECT,
            "https://web.native.rezics.com.evil.example" + SUBJECT,
            "https://user@web.native.rezics.com" + SUBJECT,
            "com.rezics.mobile://other" + COLLECTION
        );
    }

    @Test
    public void rejectsMalformedAndUnsupportedSharedTargets() {
        assertRejected(
            ORIGIN + "/pt/subjects/" + SUBJECT_ID,
            ORIGIN + "/zh-hant/subjects/" + SUBJECT_ID,
            ORIGIN + "/subjects/" + SUBJECT_ID,
            ORIGIN + "/en/subjects/12345678-90AB-0123-4567-89abcdef0123",
            ORIGIN + "/en/subjects/" + SUBJECT_ID.replaceFirst("-", "%2D"),
            ORIGIN + SUBJECT + "/",
            ORIGIN + SUBJECT + "/a/edit",
            ORIGIN + SUBJECT + "/a%2Fb",
            ORIGIN + SUBJECT + "/a%5Cb",
            ORIGIN + SUBJECT + "/a%252Fb",
            ORIGIN + SUBJECT + "/a_b",
            ORIGIN + SUBJECT + "/%FF",
            ORIGIN + SUBJECT + "/%",
            PUBLIC_ORIGIN + SUBJECT + "#details",
            ORIGIN + "/es/collections/" + REALM_ID,
            ORIGIN + COLLECTION + "/title",
            DEBUG_ORIGIN + COLLECTION + "#"
        );
    }

    @Test
    public void admitsOnlyTheLiteralOptionalQueryForEachRoute() {
        assertEquals(SUBJECT + "?realm=" + REALM_ID, enabled.sharedPath(ORIGIN + SUBJECT + "?realm=" + REALM_ID));
        assertRejected(
            ORIGIN + SUBJECT + "?",
            ORIGIN + SUBJECT + "?realm=",
            ORIGIN + SUBJECT + "?realm=not-a-uuid",
            ORIGIN + SUBJECT + "?r%65alm=" + REALM_ID,
            ORIGIN + SUBJECT + "?realm=" + REALM_ID + "&realm=" + REALM_ID,
            ORIGIN + SUBJECT + "?layout=grid",
            ORIGIN + COLLECTION + "?layout=table",
            ORIGIN + COLLECTION + "?layout=%67rid",
            ORIGIN + COLLECTION + "?layout=grid&layout=list",
            ORIGIN + COLLECTION + "?realm=" + REALM_ID
        );
    }

    @Test
    public void handsUnadmittedOwnedWebsiteRoutesBackToAndroid() {
        String companion = SUBJECT + "/title/sources";
        assertNull(enabled.hostedPath(PUBLIC_ORIGIN + companion));
        assertTrue(enabled.isSharedWebsiteFallback(PUBLIC_ORIGIN + companion));
        assertTrue(enabled.isSharedWebsiteFallback(ORIGIN + COLLECTION + "#member"));
        assertFalse(enabled.isSharedWebsiteFallback(PUBLIC_ORIGIN + SUBJECT_WITH_REALM));
        assertFalse(enabled.isSharedWebsiteFallback(PUBLIC_ORIGIN + BOOK));
        assertFalse(enabled.isSharedWebsiteFallback("https://outside.example" + companion));
        assertFalse(enabled.isSharedWebsiteFallback(DEBUG_ORIGIN + companion));
        assertFalse(new MobileLinks(ORIGIN).isSharedWebsiteFallback(PUBLIC_ORIGIN + companion));
    }

    @Test
    public void completesSignInOnlyFromTheExactCallbackAndRetainsTheSharedTarget() {
        for (String path : new String[] { SUBJECT_WITH_REALM, COLLECTION + "?layout=list" }) {
            assertEquals(path, NativeSignIn.returnTarget(enabled, signInUrl(path)));
            assertEquals("/auth/mobile/prepare", NativeSignIn.handoffDocumentPath(enabled, path));
            NativeSignIn.Pending pending = NativeSignIn.begin(path, START);
            String query = "?attempt=" + pending.attempt() + "&grant=" + GRANT;
            String callback = ORIGIN + "/auth/mobile/return" + query;

            assertEquals(
                new NativeSignIn.Completion(pending.attempt(), GRANT, pending.verifier(), path),
                NativeSignIn.complete(enabled, callback, pending, START + 1)
            );
            assertNull(NativeSignIn.complete(enabled, PUBLIC_ORIGIN + "/auth/mobile/return" + query, pending, START + 1));
            assertNull(NativeSignIn.complete(enabled, ORIGIN + "/auth/mobile/return/" + query, pending, START + 1));
            assertNull(NativeSignIn.complete(enabled, callback + "#", pending, START + 1));
            assertNull(NativeSignIn.complete(enabled, callback + "&return_to=" + COLLECTION, pending, START + 1));
        }
        assertEquals(BOOK, NativeSignIn.handoffDocumentPath(enabled, BOOK));
        assertNull(NativeSignIn.returnTarget(enabled, signInUrl(SUBJECT + "#details")));
        assertNull(NativeSignIn.returnTarget(enabled, signInUrl(PUBLIC_ORIGIN + COLLECTION)));
    }

    private void assertRejected(String... incomingLinks) {
        for (String incoming : incomingLinks) {
            assertNull(incoming, enabled.sharedPath(incoming));
            assertNull(incoming, enabled.hostedPath(incoming));
        }
    }

    private static String signInUrl(String returnTo) {
        return ORIGIN + "/auth/sign-in?return_to=" + URLEncoder.encode(returnTo, StandardCharsets.UTF_8);
    }
}
