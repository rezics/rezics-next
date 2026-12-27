package com.rezics.mobile;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebBackForwardList;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.browser.customtabs.CustomTabsIntent;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.CapConfig;
import com.getcapacitor.ServerPath;
import org.json.JSONObject;

public final class MainActivity extends BridgeActivity {
    private static final String READER_STATE = "readerPath";
    private static final String LAUNCH_CHAPTER = "launchChapter";
    private static final String RETRY_QUERY = "?retry=1";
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
                else if (!signInReturn && OfflineChapterStore.readerChapter(webOrigin, saved) != null) {
                    // Recreation repeats the launch intent even on cancellation from a later chapter.
                    OfflineChapterStore.Chapter launch = OfflineChapterStore.readerChapter(webOrigin, startPath);
                    if (launch != null && launch.href().equals(state.getString(LAUNCH_CHAPTER))) startPath = saved;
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
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                String href = request.getUrl().toString();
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
                if (request.hasGesture() && isErrorPage(view.getUrl()) && href.equals(bridge.getErrorUrl() + RETRY_QUERY)) {
                    retryHostedDocument(view);
                    return true;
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
                super.onPageStarted(view, url, favicon);
                if (isErrorPage(url)) return;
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
        setIntent(intent);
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
        pausedForBrowser = leftForBrowser;
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (bridge != null && offlineReader != null && offlineReader.isServing()
            && RezicsOfflineBookPlugin.isNetworkValidated(this)) {
            bridge.getWebView().reload();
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
            state.putString(READER_STATE,
                current == null || isErrorPage(current) || isHandoffDocument(current) ? readerPathToRetry : retryPath(current));
            OfflineChapterStore.Chapter launch = OfflineChapterStore.readerChapter(webOrigin, launchPath(getIntent()));
            if (launch != null) state.putString(LAUNCH_CHAPTER, launch.href());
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

    private void showChapterRecovery(WebView view) {
        if (signInCompletion != null || bridge.getConfig().isUsingLegacyBridge()) return;
        String path = readerPathToRetry;
        OfflineChapterStore.Chapter chapter = OfflineChapterStore.readerChapter(webOrigin, path);
        if (chapter == null) return;

        // Verify the copy off the UI thread. The local error document gets no URL, title or position.
        bridge.execute(() -> {
            OfflineReaderBootstrap reader = OfflineReaderBootstrap.prepare(this, webOrigin, chapter.href());
            if (reader == null) return;
            boolean available = reader.isRetainedReaderUrl(webOrigin + chapter.href());
            bridge.executeOnMainThread(() -> {
                if (isDestroyed() || signInCompletion != null || !path.equals(readerPathToRetry)
                    || !isErrorPage(view.getUrl()) || RezicsOfflineBookPlugin.isNetworkValidated(this)) return;
                view.evaluateJavascript("if (location.href === " + JSONObject.quote(bridge.getErrorUrl())
                    + ") window.showChapterRecovery?.(" + JSONObject.quote(chapter.locale()) + "," + available + ")", null);
            });
        });
    }

    private void retryHostedDocument(WebView view) {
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
