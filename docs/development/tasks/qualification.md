# External checks deferred to pre-release qualification

All five checks remain pending until the relevant release candidate is pinned. Before publication, assign
each applicable check to its owner and verify the named prerequisites. Record the tested artifact or deployed
revision and observed result. Report missing prerequisites separately under [release qualification](../release.md).

| Owner and condition | Verification to assign |
| --- | --- |
| Web deployment with a reachable canonical Website origin | Verify Home, Check-in, redirects, robots and sitemap on that origin. Compare W35 in the [installed results](../continuous-improvement.md). Check a withdrawn Book against fresh and conditional requests. |
| Accounts with an operating privacy contact and a deployed Website and Auth pair | Follow the current signed-out Privacy entry to Auth. Check the configured destination without sending a message. Reconcile the entry change in `9a674b69379df` with CI-ACCOUNT-01. |
| [Editor](../../editor-source-and-desktop.md) with a Windows x64 host and WebView2 | Open the packaged editor, edit, save and reopen the same document. Match the tested package to the release candidate. |
| [Desktop](../../../apps/desktop/README.md) with each supported installed platform | Open a linked Subject through the installed application. Check upgrade recovery only when a matching signed artifact and upgrade target exist. |
| [Mobile](../../../apps/mobile/README.md) with an opted-in Android build and verified HTTPS association | Follow a real Book link into the app, finish sign-in and return to the same Book. Test offline reading separately on an explicitly downloadable title. |
