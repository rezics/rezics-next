package com.rezics.mobile;

import java.io.UnsupportedEncodingException;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/** Transports a Web session handoff. The Web BFF owns Auth and the browser-to-WebView session. */
final class NativeSignIn {
    static final String SIGN_IN_PATH = "/auth/sign-in";
    static final String RETURN_PATH = "/auth/mobile/return";
    static final String PREPARE_PATH = "/auth/mobile/prepare";
    static final String COMPLETE_PATH = "/auth/mobile/complete";
    static final long LIFETIME_MS = 600_000;

    private static final Pattern SECRET = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Base64.Encoder BASE64 = Base64.getUrlEncoder().withoutPadding();

    record Pending(String attempt, String verifier, String readerPath, long startedAt) {
        boolean isLive(long now) {
            return now >= startedAt && now - startedAt < LIFETIME_MS;
        }

        String browserUrl(String origin) {
            return origin + SIGN_IN_PATH + "?return_to=" + encode(readerPath)
                + "&native_attempt=" + attempt + "&native_challenge=" + challenge(verifier);
        }
    }

    static Pending begin(String readerPath, long now) {
        return new Pending(random(), random(), readerPath, now);
    }

    static boolean isSignInUrl(MobileLinks links, String href) {
        return links.isWebOrigin(href) && SIGN_IN_PATH.equals(URI.create(href).getRawPath());
    }

    static String returnTarget(MobileLinks links, String href) {
        if (!isSignInUrl(links, href)) return null;
        Map<String, String> query = parseQuery(URI.create(href).getRawQuery());
        if (query.size() != 1) return null;
        return links.nativeReturnPath(query.get("return_to"));
    }

    static String handoffDocumentPath(MobileLinks links, String returnPath) {
        return links.isSharedReturnPath(returnPath) ? PREPARE_PATH : returnPath;
    }

    record Completion(String attempt, String grant, String verifier, String readerPath) {}

    static Completion complete(MobileLinks links, String href, Pending pending, long now) {
        if (pending == null || !pending.isLive(now) || links.nativeReturnPath(pending.readerPath()) == null) return null;
        Map<String, String> query = returnParameters(links, href);
        String grant = query.get("grant");
        if (query.size() != 2 || !pending.attempt().equals(query.get("attempt")) || !isSecret(grant)) {
            return null;
        }
        return new Completion(pending.attempt(), grant, pending.verifier(), pending.readerPath());
    }

    static boolean isReturnUrl(MobileLinks links, String href) {
        URI uri = MobileLinks.parse(href);
        return uri != null && links.isCallbackOrigin(href) && RETURN_PATH.equals(uri.getRawPath());
    }

    private static Map<String, String> returnParameters(MobileLinks links, String href) {
        if (!isReturnUrl(links, href)) return Collections.emptyMap();
        URI uri = URI.create(href);
        return uri.getRawFragment() == null ? parseQuery(uri.getRawQuery()) : Collections.emptyMap();
    }

    static Map<String, String> parseQuery(String rawQuery) {
        if (rawQuery == null) return Collections.emptyMap();
        Map<String, String> query = new LinkedHashMap<>();
        try {
            for (String item : rawQuery.split("&", -1)) {
                int equals = item.indexOf('=');
                if (equals <= 0) return Collections.emptyMap();
                String key = URLDecoder.decode(item.substring(0, equals), "UTF-8");
                String value = URLDecoder.decode(item.substring(equals + 1), "UTF-8");
                if (query.putIfAbsent(key, value) != null) return Collections.emptyMap();
            }
        } catch (IllegalArgumentException error) {
            return Collections.emptyMap();
        } catch (UnsupportedEncodingException error) {
            throw new IllegalStateException(error);
        }
        return query;
    }

    static boolean isSecret(String secret) {
        return secret != null && SECRET.matcher(secret).matches();
    }

    private static String random() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return BASE64.encodeToString(bytes);
    }

    private static String challenge(String verifier) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII));
            return BASE64.encodeToString(hash);
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }

    private static String encode(String value) {
        try {
            return URLEncoder.encode(value, "UTF-8");
        } catch (UnsupportedEncodingException error) {
            throw new IllegalStateException(error);
        }
    }
}
