package com.rezics.mobile;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import org.json.JSONException;
import org.json.JSONObject;

/** Exposes the app-private chapter library to the existing Web reader. */
@CapacitorPlugin(name = "RezicsOfflineBook")
public final class RezicsOfflineBookPlugin extends Plugin {
    @PluginMethod
    public void listExactChapters(PluginCall call) {
        dispatchStore(call, bridge.getServerUrl(), (store, online) -> {
            JSArray chapters = new JSArray();
            for (OfflineChapterStore.Entry entry : store.list()) {
                chapters.put(new JSObject().put("href", entry.href())
                    .put("publicationTitle", entry.publicationTitle())
                    .put("chapterTitle", entry.chapterTitle()));
            }
            call.resolve(new JSObject().put("chapters", chapters));
        });
    }

    @PluginMethod
    public void readExactChapter(PluginCall call) {
        dispatch(call, false, (store, chapter, online) -> {
            if (online) {
                call.resolve(new JSObject().put("state", "online"));
                return;
            }
            JSONObject manifest = store.read(chapter);
            call.resolve(new JSObject().put("state", "offline")
                .put("manifest", manifest == null ? JSONObject.NULL : manifest));
        });
    }

    @PluginMethod
    public void storeExactChapter(PluginCall call) {
        dispatch(call, true, (store, chapter, online) -> {
            store.write(chapter, call.getObject("manifest"));
            call.resolve();
        });
    }

    @PluginMethod
    public void removeExactChapter(PluginCall call) {
        dispatch(call, false, (store, chapter, online) -> {
            store.remove(chapter);
            call.resolve();
        });
    }

    @PluginMethod
    public void readExactPosition(PluginCall call) {
        dispatch(call, false, (store, chapter, online) -> {
            OfflineChapterStore.LocalPosition position = store.readPosition(chapter, call.getString("viewer"));
            call.resolve(positionResult(position));
        });
    }

    @PluginMethod
    public void storeExactPosition(PluginCall call) {
        dispatch(call, false, (store, chapter, online) -> {
            OfflineChapterStore.LocalPosition position =
                store.writePosition(chapter, call.getString("viewer"), call.getObject("position"));
            call.resolve(positionResult(position));
        });
    }

    @PluginMethod
    public void removeExactPosition(PluginCall call) {
        dispatch(call, false, (store, chapter, online) -> {
            boolean removed = store.removePosition(chapter, call.getString("viewer"), call.getString("revision"));
            call.resolve(new JSObject().put("removed", removed));
        });
    }

    private static JSObject positionResult(OfflineChapterStore.LocalPosition value) {
        return new JSObject().put("position", value == null ? JSONObject.NULL : new JSObject()
            .put("blockId", value.position().blockId())
            .put("offset", value.position().offset())
            .put("revision", value.revision()));
    }

    private void dispatch(PluginCall call, boolean writesDownload, StoreOperation operation) {
        String origin = bridge.getServerUrl();
        OfflineChapterStore.Chapter chapter = OfflineChapterStore.parseHref(origin, call.getString("href"));
        if (chapter == null) {
            call.reject("An exact chapter link is required.");
            return;
        }
        dispatchStore(call, origin, (store, online) -> {
            if (writesDownload && !online) {
                call.reject("Open the chapter online to download it.");
                return;
            }
            operation.run(store, chapter, online);
        });
    }

    private void dispatchStore(PluginCall call, String origin, LibraryOperation operation) {
        // Capacitor's modern message listener admits only allowlisted origins and the main frame.
        if (bridge.getConfig().isUsingLegacyBridge() || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            call.reject("The offline reader requires an origin-scoped WebView.");
            return;
        }
        bridge.executeOnMainThread(() -> {
            String document = bridge.getWebView().getUrl();
            if (!new MobileLinks(origin).isWebOrigin(document)) {
                call.reject("The offline reader requires the REZICS Web origin.");
                return;
            }
            bridge.execute(() -> {
                try {
                    boolean online = isNetworkValidated(getContext());
                    operation.run(new OfflineChapterStore(getContext().getNoBackupFilesDir(), origin), online);
                } catch (IllegalArgumentException | JSONException invalid) {
                    call.reject("This is not an admitted offline chapter.");
                } catch (OfflineChapterStore.FullException full) {
                    call.reject("Remove a download before saving another chapter.", "OFFLINE_LIBRARY_FULL");
                } catch (IOException unavailable) {
                    call.reject("The offline chapter store is unavailable.");
                }
            });
        });
    }

    static boolean isNetworkValidated(Context context) {
        ConnectivityManager manager = context.getSystemService(ConnectivityManager.class);
        if (manager == null) return false;
        Network active = manager.getActiveNetwork();
        NetworkCapabilities capabilities = active == null ? null : manager.getNetworkCapabilities(active);
        return capabilities != null && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    private interface StoreOperation {
        void run(OfflineChapterStore store, OfflineChapterStore.Chapter chapter, boolean online)
            throws IOException, JSONException;
    }

    private interface LibraryOperation {
        void run(OfflineChapterStore store, boolean online) throws IOException, JSONException;
    }
}
