package com.rezics.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public final class MobileLinksTest {
    private static final String CATALOGUE = "019c3acd-2ab4-7555-a7d3-5d2118abac42";
    private static final String EDITION = "019c3acd-2ab4-8555-a7d3-5d2118abac43";
    private static final String PATH = "/zh-Hant/books/" + CATALOGUE + "/read";
    private static final String PIN = "?release=" + EDITION + "&view=chapter&returnCursor=a%2Fb%3D";
    private final MobileLinks links = new MobileLinks("http://127.0.0.1:3000");

    @Test
    public void preservesTheCanonicalEditionAddress() {
        assertEquals(PATH + PIN, links.readerPath("https://rezics.com" + PATH + PIN));
        assertEquals(PATH + PIN, links.readerPath("com.rezics.mobile://open" + PATH + PIN));
        assertEquals(PATH + PIN, links.frozenReaderPath(PATH + PIN));
    }

    @Test
    public void rejectsForeignAndNonReaderRoutes() {
        assertNull(links.readerPath("https://rezics.com.example.com" + PATH + PIN));
        assertNull(links.readerPath("https://wrong@rezics.com" + PATH + PIN));
        assertNull(links.readerPath("https://rezics.com:443" + PATH + PIN));
        assertNull(links.readerPath("https://rezics.com/en/auth/sign-in"));
        assertNull(links.readerPath("https://rezics.com/en/books/" + CATALOGUE + "%2fread"));
        assertNull(links.readerPath("https://rezics.com"));
    }

    @Test
    public void requiresOneFrozenPublicationForSignInReturn() {
        assertNull(links.frozenReaderPath(PATH));
        assertNull(links.frozenReaderPath(PATH + "?release=" + EDITION + "&view=catalogues"));
        assertNull(links.frozenReaderPath(PATH + PIN + "&release=" + CATALOGUE));
        assertNull(links.frozenReaderPath(PATH + PIN + "#fragment"));
    }
}
