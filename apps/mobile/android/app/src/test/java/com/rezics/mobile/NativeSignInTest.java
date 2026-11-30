package com.rezics.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import org.junit.Test;

public final class NativeSignInTest {
    private static final long START = 1_000_000;
    private static final String ORIGIN = "https://rezics.com";
    private static final String BOOK = "/en/books/019c3acd-2ab4-7555-a7d3-5d2118abac42/read"
        + "?release=019c3acd-2ab4-8555-a7d3-5d2118abac43&view=contents";
    private static final String GRANT = "a".repeat(43);
    private final MobileLinks links = new MobileLinks(ORIGIN);

    @Test
    public void opensTheExistingWebsiteWithAnIndependentS256Proof() throws Exception {
        NativeSignIn.Pending pending = NativeSignIn.begin(BOOK, START);
        URI browser = URI.create(pending.browserUrl(ORIGIN));
        var query = NativeSignIn.parseQuery(browser.getRawQuery());
        assertEquals(NativeSignIn.SIGN_IN_PATH, browser.getPath());
        assertEquals(BOOK, query.get("return_to"));
        assertEquals(pending.attempt(), query.get("native_attempt"));
        byte[] hash = MessageDigest.getInstance("SHA-256")
            .digest(pending.verifier().getBytes(StandardCharsets.US_ASCII));
        assertEquals(Base64.getUrlEncoder().withoutPadding().encodeToString(hash), query.get("native_challenge"));
        assertNotEquals(pending.attempt(), pending.verifier());
        assertTrue(!browser.toString().contains(pending.verifier()));
    }

    @Test
    public void transportsOnlyTheLatestLiveBoundReturn() {
        NativeSignIn.Pending old = NativeSignIn.begin(BOOK, START);
        NativeSignIn.Pending latest = NativeSignIn.begin(BOOK, START + 1);
        String returnUrl = callback(latest);
        assertNull(NativeSignIn.complete(links, callback(old), latest, START + 2));
        assertNull(NativeSignIn.complete(links, returnUrl, null, START + 2));
        assertNull(NativeSignIn.complete(links, returnUrl, latest, START + 1 + NativeSignIn.LIFETIME_MS));
        assertNull(NativeSignIn.complete(links, returnUrl + "&grant=" + GRANT, latest, START + 2));
        assertNull(NativeSignIn.complete(links, returnUrl.replace(ORIGIN, "https://other.example"), latest, START + 2));
        assertEquals(
            new NativeSignIn.Completion(latest.attempt(), GRANT, latest.verifier(), BOOK),
            NativeSignIn.complete(links, returnUrl, latest, START + 2)
        );
    }

    private static String callback(NativeSignIn.Pending pending) {
        return ORIGIN + NativeSignIn.RETURN_PATH + "?attempt=" + pending.attempt() + "&grant=" + GRANT;
    }
}
