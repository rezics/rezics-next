package com.rezics.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.UUID;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public final class PendingSignInStoreTest {
    private static final String ORIGIN = "https://reader.test";
    private static final String READER_PATH = "/en/books/01800000-0000-7000-8000-000000000001/read"
        + "?release=01800000-0000-7000-8000-000000000002";

    private final MobileLinks links = new MobileLinks(ORIGIN);
    private File directory;
    private File record;
    private PendingSignInStore store;

    @Before
    public void createTestSlot() {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        directory = new File(context.getNoBackupFilesDir(), "pending-store-test-" + UUID.randomUUID());
        record = new File(directory, "pending-native-sign-in.bin");
        store = new PendingSignInStore(directory, ORIGIN);
    }

    @After
    public void removeTestSlot() {
        store.clear();
        directory.delete();
    }

    @Test
    public void sealsPendingStateWithFreshIvsAndRestoresThroughAnotherStore() throws Exception {
        NativeSignIn.Pending pending = NativeSignIn.begin(READER_PATH, System.currentTimeMillis());
        assertTrue(store.save(pending));
        byte[] first = Files.readAllBytes(record.toPath());
        String opaque = new String(first, StandardCharsets.ISO_8859_1);
        assertFalse(opaque.contains(pending.verifier()));
        assertFalse(opaque.contains(pending.readerPath()));
        assertEquals(pending, new PendingSignInStore(directory, ORIGIN).read(links));

        assertTrue(store.save(pending));
        byte[] second = Files.readAllBytes(record.toPath());
        assertFalse(Arrays.equals(Arrays.copyOfRange(first, 1, 13), Arrays.copyOfRange(second, 1, 13)));
        NativeSignIn.Pending newer = NativeSignIn.begin(READER_PATH, System.currentTimeMillis());
        assertTrue(store.save(newer));
        assertEquals(newer, new PendingSignInStore(directory, ORIGIN).read(links));
        assertTrue(store.clear());
        assertNull(store.read(links));
    }

    @Test
    public void refusesExpiredAndCrossOriginStateAndRetiresTamperedRecords() throws Exception {
        NativeSignIn.Pending expired = NativeSignIn.begin(READER_PATH, System.currentTimeMillis() - NativeSignIn.LIFETIME_MS);
        assertFalse(store.save(expired));
        assertNull(store.read(links));
        NativeSignIn.Pending live = NativeSignIn.begin(READER_PATH, System.currentTimeMillis());

        assertTrue(store.save(live));
        String otherOrigin = "https://other.test";
        assertNull(new PendingSignInStore(directory, otherOrigin).read(new MobileLinks(otherOrigin)));
        assertNull(store.read(links));

        assertTrue(store.save(live));
        byte[] tampered = Files.readAllBytes(record.toPath());
        tampered[tampered.length - 1] ^= 1;
        Files.write(record.toPath(), tampered);
        assertNull(store.read(links));
        assertFalse(record.exists());
    }
}
