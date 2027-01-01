package com.rezics.mobile;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebBackForwardList;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AlertDialog;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.lifecycle.Lifecycle;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.CapConfig;
import com.getcapacitor.ServerPath;
import java.net.URI;
import org.json.JSONObject;

public final class MainActivity extends BridgeActivity {
    private static final String READER_STATE = "readerPath";
    private static final String LAUNCH_CHAPTER = "launchChapter";
    private static final String LAUNCH_COLLECTION = "launchCollection";
    private static final String RETRY_QUERY = "?retry=1";
    private static final String DOWNLOADS_QUERY = "?downloads=1";
    private static final long GRANT_WAIT_MS = 60_000;
    private static final Uri BROWSER_SELECTOR_URI = Uri.parse("https://rezics.invalid/");
    private static final String SUBMIT_HANDOFF_FORM = """
        ((documentUrl, prepare, action, attempt, grant, verifier) => {
            if (location.href !== documentUrl || document.readyState !== 'complete') return false;
            if (prepare && !document.querySelector('[data-native-sign-in-prepare]')) return false;
            const form = document.createElement('form');
            form.method = 'POST';
            form.action = action;
            form.hidden = true;
            for (const [name, value] of Object.entries({ attempt, grant, verifier })) {
                const field = document.createElement('input');
                field.type = 'hidden';
                field.name = name;
                field.value = value;
                form.append(field);
            }
            document.body.append(form);
            HTMLFormElement.prototype.submit.call(form);
            return true;
        })
        """;

    private MobileLinks links;
    private String webOrigin;
    private Intent launchIntent;
    private String readerPathToRetry;
    private long readerVisit;
    private String disconnectedChapter;
    private DownloadPicker downloads;
    private AlertDialog downloadDialog;
    private volatile OfflineReaderBootstrap offlineReader;
    private PendingSignInStore handoff;
    private boolean leftForBrowser;
    private boolean pausedForBrowser;
    private boolean resumeFromReturnIntent;
    private NativeSignIn.Completion signInCompletion;
    private boolean checkingHandoffDocument;
    private boolean handoffSubmitted;

    @Override
    protected void onCreate(Bundle state) {
        webOrigin = CapConfig.loadDefault(this).getServerUrl();
        links = new MobileLinks(webOrigin, getResources().getBoolean(R.bool.rezics_shared_links_enabled));
        launchIntent = getIntent();
        handoff = new PendingSignInStore(this, webOrigin, links);

        String startPath = launchPath(launchIntent);
        NativeSignIn.Pending pending = handoff.read(links);
        boolean pendingSignIn = pending != null && pending.isLive(System.currentTimeMillis());
        boolean signInReturn = NativeSignIn.isReturnUrl(links, viewHref(launchIntent));
        if (startPath == null && pendingSignIn) {
            if (signInReturn && NativeSignIn.complete(links, viewHref(launchIntent), pending, System.currentTimeMillis()) != null) {
                startPath = NativeSignIn.handoffDocumentPath(links, pending.readerPath());
            } else if (viewHref(launchIntent) == null) {
                startPath = pending.readerPath();
            }
        }
        if (state != null) {
            String savedPath = state.getString(READER_STATE);
            if (savedPath != null && savedPath.startsWith("/")) {
                String saved = links.retryPath(webOrigin + savedPath, null);
                if (startPath == null) startPath = saved;
                else if (!signInReturn && (OfflineChapterStore.readerChapter(webOrigin, saved) != null
                    || (saved != null && URI.create(saved).getRawPath().endsWith("/play")))) {
                    // Recreation repeats the launch intent even on cancellation from a later chapter.
                    OfflineChapterStore.Chapter launch = OfflineChapterStore.readerChapter(webOrigin, startPath);
                    if (launch != null && launch.href().equals(state.getString(LAUNCH_CHAPTER))) startPath = saved;
                } else if (!signInReturn && viewHref(launchIntent) != null) {
                    startPath = links.restoreCollectionLayout(startPath, state.getString(LAUNCH_COLLECTION), saved);
                }
            }
        }
        if (startPath == null && isLauncherEntry(launchIntent) && !RezicsOfflineBookPlugin.isNetworkValidated(this)) {
            startPath = new OfflineChapterStore(getNoBackupFilesDir(), webOrigin).readLastHref();
        }
        readerPathToRetry = startPath;
        if (!pendingSignIn && !signInReturn) {
            startPath = prepareChapter(startPath, OfflineChapterStore.readerChapter(webOrigin, startPath));
        }
        if (offlineReader != null) {
            // Capacitor posts the first hosted load for an explicit asset path. Install the scoped client first.
            bridgeBuilder.setServerPath(new ServerPath(ServerPath.PathType.ASSET_PATH, Bridge.DEFAULT_WEB_ASSET_DIR));
        }

        config = new CapConfig.Builder(this)
            .setServerUrl(webOrigin)
            .setStartPath(startPath == null ? "/" : startPath)
            .setErrorPath("index.html")
            .setLoggingEnabled(false)
            .create();
        registerPlugin(RezicsOfflineBookPlugin.class);
        super.onCreate(state);
        if (bridge == null) return;

        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                OfflineReaderBootstrap reader = offlineReader;
                WebResourceResponse packaged = reader == null ? null : reader.intercept(request);
                return packaged == null ? super.shouldInterceptRequest(view, request) : packaged;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                // A failed hosted GET may finish from its retained copy. Never replay a form or a refusal.
                if (request.isForMainFrame()) {
                    String href = request.getUrl().toString();
                    String path = links.readerPath(href);
                    disconnectedChapter = isConnectionLoss(error) && "GET".equals(request.getMethod())
                        && href.equals(view.getUrl()) && links.isWebOrigin(href)
                        && getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)
                        && path != null && path.equals(readerPathToRetry) && offlineReader == null
                        && signInCompletion == null && !leftForBrowser
                        && !RezicsOfflineBookPlugin.isNetworkValidated(MainActivity.this)
                        ? path : null;
                }
                super.onReceivedError(view, request, error);
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                String href = request.getUrl().toString();
                if (request.isForMainFrame()) disconnectedChapter = null;
                int status = response.getStatusCode();
                if (request.isForMainFrame() && (status == 401 || status == 403 || status == 404)
                    && links.isWebOrigin(href) && links.sharedPath(href) != null) {
                    // Preserve the Web concealment page and its current-viewer hydration.
                    return;
                }
                super.onReceivedHttpError(view, request, response);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                String href = request.getUrl().toString();
                if (isErrorPage(view.getUrl())) {
                    if (href.equals(bridge.getErrorUrl() + DOWNLOADS_QUERY)) {
                        if (request.hasGesture()) chooseDownload(view);
                        return true;
                    }
                    if (href.equals(bridge.getErrorUrl() + RETRY_QUERY)) {
                        if (request.hasGesture()) retryHostedDocument(view);
                        return true;
                    }
                }
                if (NativeSignIn.isSignInUrl(links, href)) {
                    openSignIn(href);
                    return true;
                }
                if (links.isWebOrigin(href)) return super.shouldOverrideUrlLoading(view, request);
                // Outside pages and non-Web schemes stay outside the bridge's main frame.
                String scheme = request.getUrl().getScheme();
                if (request.hasGesture() && ("https".equals(scheme) || "http".equals(scheme))) {
                    startBrowser(request.getUrl(), false);
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                readerVisit++;
                clearDownloads();
                super.onPageStarted(view, url, favicon);
                if (isErrorPage(url)) return;
                disconnectedChapter = null;
                String path = retryPath(url);
                if (path != null || signInCompletion == null) readerPathToRetry = path;
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                // In-document router navigation can change the selection without starting a new page.
                readerVisit++;
                super.doUpdateVisitedHistory(view, url, isReload);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (isErrorPage(url)) showChapterRecovery(view);
                finishHandoffNavigation(view, url);
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                clearCompletion();
                goBack(bridge.getWebView());
            }
        });

        if (signInReturn) {
            completeSignIn(launchIntent, true);
        } else if (openUnhandledSharedLink(launchIntent)) {
            finish();
        } else {
            handoff.clear();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (bridge == null || intent == launchIntent) return;
        disconnectedChapter = null;
        if (NativeSignIn.isReturnUrl(links, viewHref(intent))) {
            resumeFromReturnIntent = pausedForBrowser;
            completeSignIn(intent, false);
            return;
        }

        WebView view = bridge.getWebView();
        if (isLauncherEntry(intent)) {
            if (isErrorPage(view.getUrl()) && RezicsOfflineBookPlugin.isNetworkValidated(this)) {
                retryHostedDocument(view);
            }
            return;
        }
        String path = launchPath(intent);
        if (path == null) {
            openUnhandledSharedLink(intent);
            return;
        }
        handoff.clear();
        clearCompletion();
        clearDownloads();
        setIntent(intent);
        openPath(view, path);
    }

    private void openPath(WebView view, String path) {
        OfflineChapterStore.Chapter chapter = OfflineChapterStore.readerChapter(webOrigin, path);
        readerPathToRetry = path;
        String destination = webOrigin + prepareChapter(path, chapter);
        if (!destination.equals(view.getUrl())) view.loadUrl(destination);
        else if (chapter != null || links.isSharedReturnPath(path)) view.reload();
    }

    private String prepareChapter(String path, OfflineChapterStore.Chapter chapter) {
        if (chapter == null) return path;
        String exact = chapter.href();
        // Only the packaged reader needs the canonical download key. Online, keep the full Web return path.
        offlineReader = OfflineReaderBootstrap.prepare(this, webOrigin, exact);
        return offlineReader == null ? path : exact;
    }

    long readerVisit() {
        return readerVisit;
    }

    @Override
    public void onPause() {
        readerVisit++;
        disconnectedChapter = null;
        if (downloadDialog != null) downloadDialog.dismiss();
        pausedForBrowser = leftForBrowser;
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (bridge != null && isErrorPage(bridge.getWebView().getUrl()) && downloads == null) {
            showChapterRecovery(bridge.getWebView());
        }
        if (pausedForBrowser) {
            // Android delivers onNewIntent before onResume when the browser returns by App Link.
            pausedForBrowser = false;
            leftForBrowser = false;
            if (!resumeFromReturnIntent) handoff.clear();
            resumeFromReturnIntent = false;
        }
    }

    @Override
    public void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (bridge != null) {
            String current = bridge.getWebView().getUrl();
            String saved = current == null || isErrorPage(current) || isHandoffDocument(current)
                ? readerPathToRetry : retryPath(current);
            state.putString(READER_STATE, saved);
            String path = launchPath(getIntent());
            OfflineChapterStore.Chapter launch = OfflineChapterStore.readerChapter(webOrigin, path);
            if (launch != null) state.putString(LAUNCH_CHAPTER, launch.href());
            else if (links.sameCollection(path, saved)) state.putString(LAUNCH_COLLECTION, path);
        }
    }

    private void openSignIn(String href) {
        if (signInCompletion != null) return;
        if (offlineReader != null) offlineReader.retire();
        String returnTo = NativeSignIn.returnTarget(links, href);
        if (returnTo == null) {
            handoff.clear();
            startBrowser(Uri.parse(href), true);
            return;
        }

        NativeSignIn.Pending pending = NativeSignIn.begin(returnTo, System.currentTimeMillis());
        if (!handoff.save(pending)) return;
        leftForBrowser = startBrowser(Uri.parse(pending.browserUrl(webOrigin)), true);
        if (!leftForBrowser) handoff.clear();
    }

    private void completeSignIn(Intent intent, boolean coldStart) {
        NativeSignIn.Completion completion = NativeSignIn.complete(
            links, viewHref(intent), handoff.read(links), System.currentTimeMillis()
        );
        if (completion == null || !handoff.clear()) return;
        leftForBrowser = false;
        pausedForBrowser = false;
        resumeFromReturnIntent = false;
        clearDownloads();
        signInCompletion = completion;
        readerPathToRetry = completion.readerPath();

        WebView view = bridge.getWebView();
        String documentUrl = handoffDocumentUrl(completion);
        if (!coldStart && !documentUrl.equals(view.getUrl())) view.loadUrl(documentUrl);
        submitHandoffFromDocument(view);
        view.postDelayed(() -> {
            if (signInCompletion == completion) clearCompletion();
        }, GRANT_WAIT_MS);
    }

    private void submitHandoffFromDocument(WebView view) {
        NativeSignIn.Completion completion = signInCompletion;
        if (completion == null || checkingHandoffDocument || handoffSubmitted) return;
        String documentUrl = handoffDocumentUrl(completion);
        if (!documentUrl.equals(view.getUrl())) return;

        // A native WebView.postUrl sends Origin: null. An ordinary form keeps the Website's same-origin check.
        String call = SUBMIT_HANDOFF_FORM + "(" + JSONObject.quote(documentUrl)
            + "," + links.isSharedReturnPath(completion.readerPath())
            + "," + JSONObject.quote(webOrigin + NativeSignIn.COMPLETE_PATH)
            + "," + JSONObject.quote(completion.attempt())
            + "," + JSONObject.quote(completion.grant())
            + "," + JSONObject.quote(completion.verifier()) + ")";
        checkingHandoffDocument = true;
        view.evaluateJavascript(call, result -> {
            if (signInCompletion != completion) return;
            checkingHandoffDocument = false;
            handoffSubmitted = "true".equals(result);
            if (!handoffSubmitted) view.postDelayed(() -> submitHandoffFromDocument(view), 250);
        });
    }

    private void finishHandoffNavigation(WebView view, String url) {
        NativeSignIn.Completion completion = signInCompletion;
        if (completion == null) return;
        if (!handoffSubmitted) {
            submitHandoffFromDocument(view);
            return;
        }
        if ((webOrigin + NativeSignIn.PREPARE_PATH).equals(url)) return;
        clearCompletion();
        if ((webOrigin + NativeSignIn.COMPLETE_PATH).equals(url)) {
            view.loadUrl(webOrigin + completion.readerPath());
        }
    }

    private void clearCompletion() {
        signInCompletion = null;
        checkingHandoffDocument = false;
        handoffSubmitted = false;
    }

    private String handoffDocumentUrl(NativeSignIn.Completion completion) {
        return webOrigin + NativeSignIn.handoffDocumentPath(links, completion.readerPath());
    }

    private boolean isHandoffDocument(String href) {
        return (webOrigin + NativeSignIn.PREPARE_PATH).equals(href)
            || (webOrigin + NativeSignIn.COMPLETE_PATH).equals(href);
    }

    private void goBack(WebView view) {
        WebBackForwardList history = view.copyBackForwardList();
        int current = history.getCurrentIndex();
        boolean skippedInternal = false;
        for (int index = current - 1; index >= 0; index--) {
            String href = history.getItemAtIndex(index).getUrl();
            if (isHandoffDocument(href) || isErrorPage(href)) {
                skippedInternal = true;
                continue;
            }
            if (skippedInternal && href.equals(view.getUrl())) continue;
            view.goBackOrForward(index - current);
            return;
        }
        moveTaskToBack(true);
    }

    private String launchPath(Intent intent) {
        return links.hostedPath(viewHref(intent));
    }

    private boolean isErrorPage(String href) {
        String errorUrl = bridge.getErrorUrl();
        return errorUrl != null && errorUrl.equals(href);
    }

    private String retryPath(String url) {
        return links.retryPath(url, offlineReader == null ? null : readerPathToRetry);
    }

    private static boolean isConnectionLoss(WebResourceError error) {
        return switch (error.getErrorCode()) {
            case WebViewClient.ERROR_CONNECT, WebViewClient.ERROR_HOST_LOOKUP, WebViewClient.ERROR_IO,
                WebViewClient.ERROR_TIMEOUT -> true;
            // Chromium reports an interrupted response as ERROR_UNKNOWN on some WebView versions.
            case WebViewClient.ERROR_UNKNOWN -> switch (String.valueOf(error.getDescription())) {
                case "net::ERR_INTERNET_DISCONNECTED", "net::ERR_NETWORK_CHANGED", "net::ERR_CONNECTION_CLOSED",
                    "net::ERR_CONNECTION_RESET", "net::ERR_EMPTY_RESPONSE" -> true;
                default -> false;
            };
            default -> false;
        };
    }

    private void showChapterRecovery(WebView view) {
        if (signInCompletion != null || bridge.getConfig().isUsingLegacyBridge()) return;
        String path = readerPathToRetry;
        OfflineChapterStore.Chapter chapter = OfflineChapterStore.readerChapter(webOrigin, path);
        if (chapter == null) return;

        // Verify copies off the UI thread. The local error document gets no URL, title or position.
        long visit = readerVisit;
        bridge.execute(() -> {
            OfflineReaderBootstrap reader = OfflineReaderBootstrap.prepare(this, webOrigin, chapter.href());
            if (reader == null) return;
            OfflineChapterStore.Recovery recovery = reader.recovery(chapter);
            bridge.executeOnMainThread(() -> {
                if (isDestroyed() || visit != readerVisit || signInCompletion != null || !path.equals(readerPathToRetry)
                    || !isErrorPage(view.getUrl()) || RezicsOfflineBookPlugin.isNetworkValidated(this)) return;
                boolean resume = path.equals(disconnectedChapter);
                disconnectedChapter = null;
                if (resume && recovery.available() && offlineReader == null && downloadDialog == null
                    && !isFinishing() && getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) {
                    reader.recoverLocally(chapter);
                    offlineReader = reader;
                    view.loadUrl(webOrigin + chapter.href());
                    return;
                }
                downloads = recovery.alternatives().isEmpty() ? null
                    : new DownloadPicker(path, DownloadPicker.titleFor(chapter.locale()), recovery.alternatives());
                String label = downloads == null ? "" : downloads.title();
                view.evaluateJavascript("if (location.href === " + JSONObject.quote(bridge.getErrorUrl())
                    + ") window.showChapterRecovery?.(" + JSONObject.quote(chapter.locale()) + ","
                    + recovery.available() + "," + JSONObject.quote(label) + ")", null);
            });
        });
    }

    private void clearDownloads() {
        downloads = null;
        if (downloadDialog != null) downloadDialog.dismiss();
    }

    private void chooseDownload(WebView view) {
        DownloadPicker picker = downloads;
        if (picker == null || !picker.path().equals(readerPathToRetry) || signInCompletion != null
            || downloadDialog != null || isFinishing()
            || !getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) return;
        long visit = readerVisit;
        downloadDialog = picker.show(this, copy -> {
            if (downloads != picker || readerVisit != visit || !isErrorPage(view.getUrl())
                || !picker.path().equals(readerPathToRetry) || signInCompletion != null) return;
            clearDownloads();
            if (!copy.current()) {
                // Discard the stale controls and read again, even if connectivity has since changed.
                view.reload();
                return;
            }
            // This explicit choice starts a new visit. Never attach the failed link's return coordinates.
            openPath(view, copy.chapter().href());
        });
        downloadDialog.setOnDismissListener(dialog -> {
            if (downloadDialog == dialog) downloadDialog = null;
        });
    }

    // The caller identifies the active document. Only the activity supplies the Website destination.
    String retryPackagedChapter(String document, String href) {
        OfflineReaderBootstrap reader = offlineReader;
        if (reader == null || signInCompletion != null || isFinishing() || !reader.isServing(document)
            || !getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) return "unavailable";
        WebView view = bridge.getWebView();
        if (!document.equals(view.getUrl()) || !document.equals(webOrigin + href)) return "unavailable";
        String path = links.retryPath(document, readerPathToRetry);
        if (path == null) return "unavailable";
        if (!RezicsOfflineBookPlugin.isNetworkValidated(this)) return "offline";

        // A Website retry must reach the normal hosted loader even if connectivity drops again.
        reader.retire();
        offlineReader = null;
        readerPathToRetry = path;
        view.loadUrl(webOrigin + path);
        return "opening";
    }

    private void retryHostedDocument(WebView view) {
        disconnectedChapter = null;
        clearDownloads();
        String path = readerPathToRetry == null ? "/" : readerPathToRetry;
        // Connectivity can change between the original request, the error page and this gesture.
        if (signInCompletion == null) {
            path = prepareChapter(path, OfflineChapterStore.readerChapter(webOrigin, path));
        }
        view.loadUrl(webOrigin + path);
    }

    private static boolean isLauncherEntry(Intent intent) {
        return intent != null && Intent.ACTION_MAIN.equals(intent.getAction())
            && intent.hasCategory(Intent.CATEGORY_LAUNCHER);
    }

    private static String viewHref(Intent intent) {
        return intent != null && Intent.ACTION_VIEW.equals(intent.getAction()) ? intent.getDataString() : null;
    }

    private boolean openUnhandledSharedLink(Intent intent) {
        String href = viewHref(intent);
        if (!links.isSharedWebsiteFallback(href)) return false;
        Intent browser = new Intent(Intent.ACTION_VIEW, Uri.parse(href)).addCategory(Intent.CATEGORY_BROWSABLE);
        // Resolve a generic HTTPS handler; deliver the original address without resolving our App Link again.
        browser.setSelector(new Intent(browser).setData(BROWSER_SELECTOR_URI));
        return launchBrowser(browser);
    }

    private boolean startBrowser(Uri url, boolean signIn) {
        Intent browser = signIn
            ? new CustomTabsIntent.Builder().setShowTitle(true).build().intent
            : new Intent(Intent.ACTION_VIEW);
        return launchBrowser(browser.setData(url).addCategory(Intent.CATEGORY_BROWSABLE));
    }

    private boolean launchBrowser(Intent browser) {
        try {
            startActivity(browser);
            return true;
        } catch (ActivityNotFoundException ignored) {
            return false;
        }
    }
}
