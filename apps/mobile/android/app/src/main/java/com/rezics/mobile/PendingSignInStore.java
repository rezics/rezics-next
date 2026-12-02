package com.rezics.mobile;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.Key;
import java.security.KeyStore;
import java.security.ProviderException;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONException;
import org.json.JSONObject;

/** Retains a website handoff across process death without writing the verifier in plaintext. */
final class PendingSignInStore {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "rezics.mobile.native-sign-in.v1";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final String FILE_NAME = "pending-native-sign-in.bin";
    private static final byte FORMAT = 1;
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;
    private static final int HEADER_BYTES = 1 + IV_BYTES;
    private static final int MAX_RECORD_BYTES = 50 * 1024;
    private static final Object LOCK = new Object();

    private final AtomicFile file;
    private final MobileLinks links;
    private final byte[] associatedData;

    PendingSignInStore(Context context, String origin, MobileLinks links) {
        this(context.getNoBackupFilesDir(), origin, links);
    }

    PendingSignInStore(File noBackupDirectory, String origin) {
        this(noBackupDirectory, origin, new MobileLinks(origin));
    }

    private PendingSignInStore(File noBackupDirectory, String origin, MobileLinks links) {
        this.links = links;
        file = new AtomicFile(new File(noBackupDirectory, FILE_NAME));
        associatedData = (KEY_ALIAS + "\n" + origin).getBytes(StandardCharsets.UTF_8);
    }

    boolean save(NativeSignIn.Pending pending) {
        if (!validPending(pending, links)) return false;
        synchronized (LOCK) {
            try {
                JSONObject payload = new JSONObject().put("attempt", pending.attempt())
                    .put("verifier", pending.verifier()).put("readerPath", pending.readerPath())
                    .put("startedAt", pending.startedAt());
                Cipher cipher = Cipher.getInstance(TRANSFORMATION);
                cipher.init(Cipher.ENCRYPT_MODE, loadKey(true));
                cipher.updateAAD(associatedData);
                byte[] iv = cipher.getIV();
                if (iv == null || iv.length != IV_BYTES) return false;
                byte[] ciphertext = cipher.doFinal(payload.toString().getBytes(StandardCharsets.UTF_8));
                if (ciphertext.length > MAX_RECORD_BYTES - HEADER_BYTES) return false;
                byte[] record = new byte[HEADER_BYTES + ciphertext.length];
                record[0] = FORMAT;
                System.arraycopy(iv, 0, record, 1, IV_BYTES);
                System.arraycopy(ciphertext, 0, record, HEADER_BYTES, ciphertext.length);
                writeRecord(record);
                return Arrays.equals(record, readRecord());
            } catch (GeneralSecurityException | IOException | JSONException | ProviderException unavailable) {
                return false;
            }
        }
    }

    NativeSignIn.Pending read(MobileLinks links) {
        synchronized (LOCK) {
            try {
                byte[] record = readRecord();
                if (record == null) return null;
                SecretKey key = loadKey(false);
                if (key != null && record[0] == FORMAT) {
                    Cipher cipher = Cipher.getInstance(TRANSFORMATION);
                    cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, record, 1, IV_BYTES));
                    cipher.updateAAD(associatedData);
                    byte[] bytes = cipher.doFinal(record, HEADER_BYTES, record.length - HEADER_BYTES);
                    JSONObject payload = new JSONObject(new String(bytes, StandardCharsets.UTF_8));
                    NativeSignIn.Pending pending = new NativeSignIn.Pending(
                        payload.getString("attempt"), payload.getString("verifier"),
                        payload.getString("readerPath"), payload.getLong("startedAt")
                    );
                    if (validPending(pending, links)) return pending;
                }
            } catch (GeneralSecurityException | IOException | JSONException | ProviderException unavailable) {
                // Unauthenticated, missing-key and unreadable records cannot restore a handoff.
            }
            clearLocked();
            return null;
        }
    }

    boolean clear() {
        synchronized (LOCK) {
            return clearLocked();
        }
    }

    private boolean clearLocked() {
        file.delete();
        try (FileInputStream remaining = file.openRead()) {
            return false;
        } catch (FileNotFoundException removed) {
            return !file.getBaseFile().exists();
        } catch (IOException unavailable) {
            return false;
        }
    }

    private void writeRecord(byte[] record) throws IOException {
        FileOutputStream output = file.startWrite();
        try {
            output.write(record);
            file.finishWrite(output);
        } catch (IOException unavailable) {
            file.failWrite(output);
            throw unavailable;
        }
    }

    private byte[] readRecord() throws IOException {
        try (FileInputStream input = file.openRead()) {
            long length = input.getChannel().size();
            if (length <= HEADER_BYTES + TAG_BITS / 8 || length > MAX_RECORD_BYTES) {
                throw new IOException("Invalid pending handoff size");
            }
            byte[] record = new byte[(int) length];
            new DataInputStream(input).readFully(record);
            if (input.read() != -1) throw new IOException("Unexpected pending handoff data");
            return record;
        } catch (FileNotFoundException missing) {
            return null;
        }
    }

    private static SecretKey loadKey(boolean create) throws GeneralSecurityException, IOException {
        KeyStore keys = KeyStore.getInstance(KEYSTORE);
        keys.load(null);
        Key key = keys.getKey(KEY_ALIAS, null);
        if (key instanceof SecretKey secret) return secret;
        if (!create || key != null) return null;

        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(new KeyGenParameterSpec.Builder(
            KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .build()
        );
        return generator.generateKey();
    }

    private static boolean validPending(NativeSignIn.Pending pending, MobileLinks links) {
        return pending != null && pending.isLive(System.currentTimeMillis())
            && NativeSignIn.isSecret(pending.attempt()) && NativeSignIn.isSecret(pending.verifier())
            && links.nativeReturnPath(pending.readerPath()) != null;
    }
}
