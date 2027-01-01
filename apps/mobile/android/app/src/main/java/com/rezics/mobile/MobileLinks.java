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
    private static final String SUBJECT_ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
    private static final String LOCALE = "/(?:en|de|es|fr|ja|ko|zh-Hans|zh-Hant)";
    private static final Pattern PLAY_PATH = Pattern.compile(LOCALE + "/books/" + UUID_PATTERN + "/play");
    private static final Pattern SUBJECT_PATH = Pattern.compile(LOCALE + "/subjects/" + SUBJECT_ID + "(?:/([^/]+))?");
    private static final Pattern SUBJECT_WEBSITE_PATH = Pattern.compile(LOCALE + "/subjects/" + SUBJECT_ID + "(?:/.*)?");
    private static final Pattern COLLECTION_PATH = Pattern.compile(LOCALE + "/collections/" + UUID_PATTERN);
    private static final Pattern SUBJECT_REALM = Pattern.compile("realm=" + SUBJECT_ID);
    private static final Pattern SUBJECT_SLUG = Pattern.compile("[\\p{L}\\p{M}\\p{N}]+(?:-[\\p{L}\\p{M}\\p{N}]+)*");

    private final String webOrigin;
    private final boolean sharedLinksEnabled;

    MobileLinks(String webOrigin) {
        this(webOrigin, false);
    }

    MobileLinks(String webOrigin, boolean sharedLinksEnabled) {
        this.webOrigin = webOrigin;
        this.sharedLinksEnabled = sharedLinksEnabled;
    }

    String readerPath(String incoming) {
        URI uri = parse(incoming);
        if (uri == null || !allowedOrigin(origin(uri)) || !READER_PATH.matcher(uri.getRawPath()).matches()
            || !OfflineChapterStore.validReaderSelection(uri)) {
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

    // A trial lives in this WebView. Validate its optional public reader coordinates
    // with the chapter parser, but never use the play URL as a download key.
    private String playPath(String incoming) {
        URI uri = parse(incoming);
        if (uri == null || !isWebOrigin(incoming) || uri.getRawFragment() != null
            || !PLAY_PATH.matcher(uri.getRawPath()).matches() || uri.getRawQuery() == null) return null;
        String query = "?" + uri.getRawQuery();
        String path = uri.getRawPath();
        String reader = path.substring(0, path.length() - "/play".length()) + "/read";
        return frozenReaderPath(reader + query) == null ? null : path + query;
    }

    String hostedPath(String incoming) {
        String reader = readerPath(incoming);
        return reader == null ? sharedPath(incoming) : reader;
    }

    String retryPath(String currentUrl, String offlineRequest) {
        if (!isWebOrigin(currentUrl)) return null;
        String current = hostedPath(currentUrl);
        if (current == null) return playPath(currentUrl);
        // A packaged load drops the Web return coordinates. Restore them only for that exact download.
        OfflineChapterStore.Chapter requested = OfflineChapterStore.readerChapter(webOrigin, offlineRequest);
        return requested != null && requested.href().equals(current) ? offlineRequest : current;
    }

    String sharedPath(String incoming) {
        if (!sharedLinksEnabled) return null;
        URI uri = parse(incoming);
        if (uri == null || !allowedOrigin(origin(uri)) || uri.getRawFragment() != null) return null;
        String path = uri.getRawPath();
        String query = uri.getRawQuery();
        var subject = SUBJECT_PATH.matcher(path);
        if (subject.matches()) {
            if (query != null && !SUBJECT_REALM.matcher(query).matches()) return null;
            if (subject.group(1) != null) {
                String slug = uri.getPath().substring(subject.start(1));
                if (slug.codePointCount(0, slug.length()) > 60 || !SUBJECT_SLUG.matcher(slug).matches()) return null;
            }
        } else if (!COLLECTION_PATH.matcher(path).matches()
            || (query != null && !"layout=grid".equals(query) && !"layout=list".equals(query))) {
            return null;
        }
        return URI.create(path + (query == null ? "" : "?" + query)).toASCIIString();
    }

    boolean isSharedReturnPath(String path) {
        return path != null && path.startsWith("/") && path.equals(sharedPath(webOrigin + path));
    }

    boolean sameCollection(String launch, String saved) {
        if (!isSharedReturnPath(launch) || !isSharedReturnPath(saved)) return false;
        String path = URI.create(launch).getRawPath();
        return COLLECTION_PATH.matcher(path).matches() && path.equals(URI.create(saved).getRawPath());
    }

    String restoreCollectionLayout(String launch, String previousLaunch, String saved) {
        // A fresh link can select a different layout on that same Collection.
        return launch != null && launch.equals(previousLaunch) && sameCollection(launch, saved) ? saved : launch;
    }

    boolean isSharedWebsiteFallback(String incoming) {
        if (!sharedLinksEnabled) return false;
        URI uri = parse(incoming);
        if (uri == null || !"https".equals(uri.getScheme()) || !allowedOrigin(origin(uri))) return false;
        String path = uri.getRawPath();
        return (SUBJECT_WEBSITE_PATH.matcher(path).matches() || COLLECTION_PATH.matcher(path).matches())
            && sharedPath(incoming) == null;
    }

    String nativeReturnPath(String path) {
        if (path == null || !path.startsWith("/")) return null;
        if (isSharedReturnPath(path) || path.equals(playPath(webOrigin + path))) return path;
        return frozenReaderPath(path);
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
