package com.rezics.mobile;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.SystemClock;
import androidx.lifecycle.Lifecycle;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.util.UUID;
import java.util.function.Consumer;
import org.json.JSONException;
import org.json.JSONObject;

/** Exposes the app-private chapter library to the existing Web reader. */
@CapacitorPlugin(name = "RezicsOfflineBook")
public final class RezicsOfflineBookPlugin extends Plugin {
    private static final long PREVIEW_MS = 60_000;
    // Main thread only. Neither the manifest nor any viewer state belongs in a preview.
    private record Preview(String id, String origin, long visit, long expires, OfflineChapterStore.CopyInfo copy) {}
    private Preview preview;

    @PluginMethod
    public void previewExactChapter(PluginCall call) {
        String origin = bridge.getServerUrl();
        withDocument(call, origin, document -> {
            String href = call.getString("href");
            OfflineChapterStore.Chapter chapter = OfflineChapterStore.parseHref(origin, href);
            if (chapter == null || !chapter.href().equals(href) || call.getData().length() != 1
                || !(getActivity() instanceof MainActivity activity) || !active(activity)
                || !chapter.equals(selectedChapter(origin, document))) {
                call.resolve(state("unavailable"));
                return;
            }
            preview = new Preview(UUID.randomUUID().toString(), origin, activity.readerVisit(),
                SystemClock.elapsedRealtime() + PREVIEW_MS, null);
            inspectSelection(call, activity, chapter, preview);
        });
    }

    @PluginMethod
    public void exportExactChapterInfo(PluginCall call) {
        String origin = bridge.getServerUrl();
        withDocument(call, origin, document -> {
            if (!(getActivity() instanceof MainActivity activity) || !matchesPreview(call) || !live(preview, activity)) {
                call.resolve(state("expired"));
                return;
            }
            OfflineChapterStore.Chapter chapter = preview.copy().chapter();
            if (!chapter.equals(selectedChapter(origin, document))) {
                preview = null;
                call.resolve(state("changed"));
                return;
            }
            inspectSelection(call, activity, chapter, preview);
        });
    }

    @PluginMethod
    public void cancelExactChapterPreview(PluginCall call) {
        withDocument(call, bridge.getServerUrl(), document -> {
            boolean cancelled = getActivity() instanceof MainActivity activity
                && matchesPreview(call) && live(preview, activity);
            if (cancelled) preview = null;
            call.resolve(new JSObject().put("cancelled", cancelled));
        });
    }

    private boolean matchesPreview(PluginCall call) {
        return preview != null && preview.copy() != null && call.getData().length() == 1
            && preview.id().equals(call.getString("previewId"));
    }

    private static OfflineChapterStore.Chapter selectedChapter(String origin, String document) {
        return OfflineChapterStore.readerChapter(origin, new MobileLinks(origin).readerPath(document));
    }

    private static boolean active(MainActivity activity) {
        return activity.getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED);
    }

    private boolean live(Preview request, MainActivity activity) {
        return preview == request && request.origin().equals(bridge.getServerUrl())
            && request.visit() == activity.readerVisit() && active(activity)
            && SystemClock.elapsedRealtime() < request.expires();
    }

    private void inspectSelection(PluginCall call, MainActivity activity, OfflineChapterStore.Chapter chapter,
        Preview request) {
        String origin = request.origin();
        // Read through the ordinary validator on both calls. Recheck the visit after disk I/O.
        bridge.execute(() -> {
            OfflineChapterStore.CopyInfo copy;
            try {
                copy = store(origin).inspect(chapter);
            } catch (IOException unavailable) {
                bridge.executeOnMainThread(() -> {
                    if (preview == request) preview = null;
                    call.resolve(state("unavailable"));
                });
                return;
            }
            withDocument(call, origin, document -> {
                if (!live(request, activity)) {
                    call.resolve(state("expired"));
                    return;
                }
                preview = null;
                if (copy == null) {
                    call.resolve(state(request.copy() == null ? "unavailable" : "changed"));
                } else if (!chapter.equals(selectedChapter(origin, document))
                    || (request.copy() != null && !copy.equals(request.copy())) || !copy.current()) {
                    call.resolve(state("changed"));
                } else if (request.copy() == null) {
                    preview = new Preview(request.id(), origin, request.visit(), request.expires(), copy);
                    call.resolve(state("ready").put("previewId", preview.id()).put("chapter", entryResult(copy.entry())));
                } else {
                    call.resolve(state("exported").put("chapter", entryResult(copy.entry())));
                }
            });
        });
    }

    private static JSObject state(String state) {
        return new JSObject().put("state", state);
    }

    private static JSObject entryResult(OfflineChapterStore.Entry entry) {
        return new JSObject().put("href", entry.href()).put("publicationTitle", entry.publicationTitle())
            .put("chapterTitle", entry.chapterTitle());
    }

    @PluginMethod
    public void listExactChapters(PluginCall call) {
        dispatchStore(call, bridge.getServerUrl(), (store, online) -> {
            JSArray chapters = new JSArray();
            for (OfflineChapterStore.Entry entry : store.list()) {
                chapters.put(entryResult(entry));
            }
            call.resolve(new JSObject().put("chapters", chapters));
        });
    }

    @PluginMethod
    public void retryPackagedChapter(PluginCall call) {
        String origin = bridge.getServerUrl();
        withDocument(call, origin, document -> {
            String href = call.getString("href");
            OfflineChapterStore.Chapter chapter = OfflineChapterStore.parseHref(origin, href);
            if (call.getData().length() != 1 || chapter == null || !chapter.href().equals(href)
                || !(getActivity() instanceof MainActivity activity)) {
                call.resolve(state("unavailable"));
                return;
            }
            call.resolve(state(activity.retryPackagedChapter(document, href)));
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

    private void withDocument(PluginCall call, String origin, Consumer<String> operation) {
        // Capacitor's modern message listener admits only allowlisted origins and the main frame.
        if (bridge.getConfig().isUsingLegacyBridge() || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            call.reject("The offline reader requires an origin-scoped WebView.", "OFFLINE_HOST_REQUIRED");
            return;
        }
        bridge.executeOnMainThread(() -> {
            String document = getActivity().isDestroyed() ? null : bridge.getWebView().getUrl();
            if (origin == null || !origin.equals(bridge.getServerUrl()) || !new MobileLinks(origin).isWebOrigin(document)) {
                call.reject("The offline reader requires the REZICS Web origin.", "OFFLINE_HOST_REQUIRED");
                return;
            }
            operation.accept(document);
        });
    }

    private OfflineChapterStore store(String origin) {
        return new OfflineChapterStore(getContext().getNoBackupFilesDir(), origin);
    }

    private void dispatchStore(PluginCall call, String origin, LibraryOperation operation) {
        withDocument(call, origin, document -> bridge.execute(() -> {
            try {
                operation.run(store(origin), isNetworkValidated(getContext()));
            } catch (IllegalArgumentException | JSONException invalid) {
                call.reject("This is not an admitted offline chapter.");
            } catch (OfflineChapterStore.FullException full) {
                call.reject("Remove a download before saving another chapter.", "OFFLINE_LIBRARY_FULL");
            } catch (IOException unavailable) {
                call.reject("The offline chapter store is unavailable.");
            }
        }));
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
