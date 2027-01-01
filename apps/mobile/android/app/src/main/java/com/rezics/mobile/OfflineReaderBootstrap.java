package com.rezics.mobile;

import android.content.Context;
import android.content.res.AssetManager;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;

/** Serves the packaged Web reader for exact retained chapters in an offline launch. */
final class OfflineReaderBootstrap {
    private static final String PACKAGE_PATH = "offline-reader/";
    private static final String ASSET_URL_PATH = "/__rezics_offline__/";
    private static final String DOCUMENT = "mobile-offline.html";
    private static final int MAX_MANIFEST_BYTES = 256 * 1024;
    private static final Pattern ASSET_PATH = Pattern.compile("assets/[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,199}");
    private static final Map<String, String> ASSET_HEADERS = assetHeaders();

    private final Context context;
    private final String origin;
    private final OfflineChapterStore store;
    private final String assetBaseUrl;
    private final Map<String, String> documentHeaders;
    private final Set<String> packagedAssets;
    private String servingUrl;
    private String recoveryUrl;
    private boolean retired;

    private OfflineReaderBootstrap(Context context, String origin, Set<String> packagedAssets) {
        this.context = context;
        this.origin = origin;
        this.store = new OfflineChapterStore(context.getNoBackupFilesDir(), origin);
        this.assetBaseUrl = origin + ASSET_URL_PATH;
        this.packagedAssets = packagedAssets;
        Map<String, String> headers = new HashMap<>(ASSET_HEADERS);
        headers.put("Content-Security-Policy", "default-src 'none'; base-uri 'none'; form-action 'none'; "
            + "script-src " + assetBaseUrl + "; style-src " + assetBaseUrl + " 'unsafe-inline'; "
            + "font-src " + assetBaseUrl + "; img-src " + assetBaseUrl + " data:");
        headers.put("Referrer-Policy", "no-referrer");
        this.documentHeaders = Collections.unmodifiableMap(headers);
    }

    static OfflineReaderBootstrap prepare(Context context, String origin, String href) {
        OfflineChapterStore.Chapter chapter = OfflineChapterStore.parseHref(origin, href);
        if (chapter == null || !chapter.href().equals(href) || RezicsOfflineBookPlugin.isNetworkValidated(context)
            || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
            || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return null;

        try {
            Set<String> assets = readAssets(context.getAssets());
            return new OfflineReaderBootstrap(context.getApplicationContext(), origin, assets);
        } catch (IOException | JSONException unavailable) {
            return null;
        }
    }

    // Recheck the selected copy at interception. A race must never turn recovery into a Web request.
    synchronized void recoverLocally(OfflineChapterStore.Chapter chapter) {
        recoveryUrl = origin + chapter.href();
    }

    // WebView invokes shouldInterceptRequest off the UI thread.
    synchronized WebResourceResponse intercept(WebResourceRequest request) {
        String url = request.getUrl().toString();
        boolean recovery = request.isForMainFrame() && url.equals(recoveryUrl);
        if (retired) return recovery ? failedRecovery() : null;
        boolean get = "GET".equals(request.getMethod());
        if (request.isForMainFrame()) {
            servingUrl = null;
            recoveryUrl = null;
            if (!get || RezicsOfflineBookPlugin.isNetworkValidated(context) || !isRetainedReaderUrl(url)) {
                return recovery ? failedRecovery() : null;
            }
            WebResourceResponse document = open(DOCUMENT, "text/html", "UTF-8", documentHeaders);
            if (document != null) servingUrl = url;
            else if (recovery) return failedRecovery();
            return document;
        }
        if (servingUrl == null || !get || !url.startsWith(assetBaseUrl)) return null;
        String asset = url.substring(assetBaseUrl.length());
        if (!packagedAssets.contains(asset)) return null;
        String extension = MimeTypeMap.getFileExtensionFromUrl(asset);
        return switch (extension) {
            case "js", "mjs" -> open(asset, "text/javascript", "UTF-8", ASSET_HEADERS);
            case "css" -> open(asset, "text/css", "UTF-8", ASSET_HEADERS);
            case "woff2" -> open(asset, "font/woff2", null, ASSET_HEADERS);
            default -> {
                String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
                yield open(asset, mime == null ? "application/octet-stream" : mime, null, ASSET_HEADERS);
            }
        };
    }

    private static WebResourceResponse failedRecovery() {
        // Capacitor routes failed main-frame responses back to the local retry page.
        return new WebResourceResponse("text/plain", "UTF-8", 503, "Offline reader unavailable", ASSET_HEADERS, null);
    }

    OfflineChapterStore.Recovery recovery(OfflineChapterStore.Chapter chapter) {
        return store.recovery(chapter);
    }

    private boolean isRetainedReaderUrl(String url) {
        OfflineChapterStore.Chapter chapter = OfflineChapterStore.parseHref(origin, url);
        if (chapter == null || !url.equals(origin + chapter.href())) return false;
        try {
            return store.contains(chapter);
        } catch (IOException unavailable) {
            return false;
        }
    }

    synchronized void retire() {
        servingUrl = null;
        retired = true;
    }

    synchronized boolean isServing(String document) {
        return servingUrl != null && servingUrl.equals(document);
    }

    private static Map<String, String> assetHeaders() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        return Collections.unmodifiableMap(headers);
    }

    private WebResourceResponse open(String path, String mime, String encoding, Map<String, String> headers) {
        try {
            InputStream body = context.getAssets().open(PACKAGE_PATH + path);
            return new WebResourceResponse(mime, encoding, 200, "OK", headers, body);
        } catch (IOException unavailable) {
            return null;
        }
    }

    private static Set<String> readAssets(AssetManager assets) throws IOException, JSONException {
        try (InputStream input = assets.open(PACKAGE_PATH + "asset-manifest.json")) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (bytes.size() + count > MAX_MANIFEST_BYTES) throw new IOException("Offline asset list is too large");
                bytes.write(buffer, 0, count);
            }
            JSONArray paths = new JSONArray(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
            Set<String> result = new HashSet<>();
            for (int index = 0; index < paths.length(); index++) {
                String path = paths.getString(index);
                if (!ASSET_PATH.matcher(path).matches() || !result.add(path)) {
                    throw new IOException("Invalid offline asset list");
                }
            }
            if (result.isEmpty()) throw new IOException("The offline reader has no assets");
            return result;
        }
    }
}
