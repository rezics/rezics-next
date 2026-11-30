package com.rezics.mobile;

import java.net.URI;
import java.util.Map;
import java.util.regex.Pattern;

final class MobileLinks {
    private static final String PUBLIC_ORIGIN = "https://rezics.com";
    private static final String DEBUG_LINK_ORIGIN = "com.rezics.mobile://open";
    private static final String UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
    private static final Pattern EDITION_ID = Pattern.compile(UUID_PATTERN);
    private static final Pattern READER_PATH = Pattern.compile(
        "/[A-Za-z]{2,3}(?:-[A-Za-z]{2,8})?/books/" + UUID_PATTERN + "/read"
    );

    private final String webOrigin;

    MobileLinks(String webOrigin) {
        this.webOrigin = webOrigin;
    }

    String readerPath(String incoming) {
        URI uri = parse(incoming);
        if (uri == null || !allowedOrigin(origin(uri)) || !READER_PATH.matcher(uri.getRawPath()).matches()) {
            return null;
        }
        // Preserve TanStack's serialized address. Web owns the route schema and publication admission.
        return uri.getRawPath() + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery());
    }

    String frozenReaderPath(String path) {
        if (path == null || !path.startsWith("/") || readerPath(webOrigin + path) == null) return null;
        URI uri = URI.create(path);
        Map<String, String> query = NativeSignIn.parseQuery(uri.getRawQuery());
        String release = query.get("release");
        if (uri.getRawFragment() != null || release == null || !EDITION_ID.matcher(release).matches()
            || "catalogues".equals(query.get("view"))) return null;
        return path;
    }

    boolean isCallbackOrigin(String href) {
        URI uri = parse(href);
        if (uri == null || !"https".equals(uri.getScheme())) return false;
        return webOrigin.equals(origin(uri));
    }

    boolean isWebOrigin(String href) {
        URI uri = parse(href);
        return uri != null && webOrigin.equals(origin(uri));
    }

    private boolean allowedOrigin(String origin) {
        return webOrigin.equals(origin) || PUBLIC_ORIGIN.equals(origin) || DEBUG_LINK_ORIGIN.equals(origin);
    }

    private static String origin(URI uri) {
        return uri.getScheme() + "://" + uri.getRawAuthority();
    }

    static URI parse(String href) {
        if (href == null || href.length() > 16384) return null;
        try {
            URI uri = URI.create(href);
            if (uri.isOpaque() || uri.getRawUserInfo() != null || uri.getRawAuthority() == null || uri.getRawPath() == null) return null;
            return uri;
        } catch (IllegalArgumentException error) {
            return null;
        }
    }
}
