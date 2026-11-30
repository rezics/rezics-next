package com.rezics.mobile;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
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
    private static final String RETRY_QUERY = "?retry=1";
    private static final long GRANT_WAIT_MS = 60_000;
    private static final String SUBMIT_HANDOFF_FORM = """
        ((readerUrl, action, attempt, grant, verifier) => {
            if (location.href !== readerUrl || document.readyState !== 'complete') return false;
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
    private OfflineReaderBootstrap offlineReader;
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
        links = new MobileLinks(webOrigin);
        launchIntent = getIntent();
        handoff = new PendingSignInStore(this, webOrigin);

        String startPath = readerPath(launchIntent);
        NativeSignIn.Pending pending = handoff.read(links);
        boolean pendingSignIn = pending != null && pending.isLive(System.currentTimeMillis());
        boolean signInReturn = NativeSignIn.isReturnUrl(links, viewHref(launchIntent));
        if (startPath == null && pendingSignIn) {
            startPath = pending.readerPath();
        }
        if (startPath == null && state != null) {
            String savedPath = state.getString(READER_STATE);
            if (savedPath != null && savedPath.startsWith("/")) startPath = hostedReaderPath(webOrigin + savedPath);
        }
        if (startPath == null && isLauncherEntry(launchIntent) && !RezicsOfflineBookPlugin.isNetworkValidated(this)) {
            startPath = new OfflineChapterStore(getNoBackupFilesDir(), webOrigin).readLastHref();
        }
        readerPathToRetry = startPath;
        if (!pendingSignIn && !signInReturn) {
            offlineReader = OfflineReaderBootstrap.prepare(this, webOrigin, startPath);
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
                WebResourceResponse packaged = offlineReader == null ? null : offlineReader.intercept(request);
                return packaged == null ? super.shouldInterceptRequest(view, request) : packaged;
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
                super.onPageStarted(view, url, favicon);
                if (isErrorPage(url)) return;
                String path = hostedReaderPath(url);
                if (path != null || signInCompletion == null) readerPathToRetry = path;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                finishHandoffNavigation(view, url);
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                clearCompletion();
                WebView view = bridge.getWebView();
                if (view.canGoBack()) view.goBack();
                else moveTaskToBack(true);
            }
        });

        if (signInReturn) completeSignIn(launchIntent, true);
        else handoff.clear();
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
        String path = readerPath(intent);
        if (path == null) return;
        handoff.clear();
        clearCompletion();
        setIntent(intent);
        readerPathToRetry = path;
        String destination = webOrigin + path;
        if (!destination.equals(view.getUrl())) view.loadUrl(destination);
    }

    @Override
    public void onPause() {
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
                current == null || isErrorPage(current) ? readerPathToRetry : hostedReaderPath(current));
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
        String readerUrl = webOrigin + completion.readerPath();
        if (!coldStart && !readerUrl.equals(view.getUrl())) view.loadUrl(readerUrl);
        submitHandoffFromReader(view);
        view.postDelayed(() -> {
            if (signInCompletion == completion) clearCompletion();
        }, GRANT_WAIT_MS);
    }

    private void submitHandoffFromReader(WebView view) {
        NativeSignIn.Completion completion = signInCompletion;
        if (completion == null || checkingHandoffDocument || handoffSubmitted) return;
        String readerUrl = webOrigin + completion.readerPath();
        if (!readerUrl.equals(view.getUrl())) return;

        // A native WebView.postUrl sends Origin: null. An ordinary form keeps the Website's same-origin check.
        String call = SUBMIT_HANDOFF_FORM + "(" + JSONObject.quote(readerUrl)
            + "," + JSONObject.quote(webOrigin + NativeSignIn.COMPLETE_PATH)
            + "," + JSONObject.quote(completion.attempt())
            + "," + JSONObject.quote(completion.grant())
            + "," + JSONObject.quote(completion.verifier()) + ")";
        checkingHandoffDocument = true;
        view.evaluateJavascript(call, result -> {
            if (signInCompletion != completion) return;
            checkingHandoffDocument = false;
            handoffSubmitted = "true".equals(result);
            if (!handoffSubmitted) view.postDelayed(() -> submitHandoffFromReader(view), 250);
        });
    }

    private void finishHandoffNavigation(WebView view, String url) {
        NativeSignIn.Completion completion = signInCompletion;
        if (completion == null) return;
        if (!handoffSubmitted) {
            submitHandoffFromReader(view);
            return;
        }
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

    private String readerPath(Intent intent) {
        return links.readerPath(viewHref(intent));
    }

    private String hostedReaderPath(String href) {
        return links.isWebOrigin(href) ? links.readerPath(href) : null;
    }

    private boolean isErrorPage(String href) {
        String errorUrl = bridge.getErrorUrl();
        return errorUrl != null && errorUrl.equals(href);
    }

    private void retryHostedDocument(WebView view) {
        view.loadUrl(webOrigin + (readerPathToRetry == null ? "/" : readerPathToRetry));
    }

    private static boolean isLauncherEntry(Intent intent) {
        return intent != null && Intent.ACTION_MAIN.equals(intent.getAction())
            && intent.hasCategory(Intent.CATEGORY_LAUNCHER);
    }

    private static String viewHref(Intent intent) {
        return intent != null && Intent.ACTION_VIEW.equals(intent.getAction()) ? intent.getDataString() : null;
    }

    private boolean startBrowser(Uri url, boolean signIn) {
        Intent browser = signIn
            ? new CustomTabsIntent.Builder().setShowTitle(true).build().intent
            : new Intent(Intent.ACTION_VIEW);
        browser.setData(url).addCategory(Intent.CATEGORY_BROWSABLE);
        try {
            startActivity(browser);
            return true;
        } catch (ActivityNotFoundException ignored) {
            return false;
        }
    }
}
