# Offline Studio preparation, interrupted updates, and device draft access

CI-RESEARCH-08 · 2026-12-03 · Open research for Studio and Web.
[CI-STUDIO-02](https://github.com/rezics/rezics-next/blob/a6abdd7d83dece787680f95c95866273c71fb9a4/docs/development/continuous-improvement.md#ci-studio-02--bound-offline-preparation-transfer--p1) ·
[REZICS source inspected](https://github.com/rezics/rezics-next/commit/77dc6c8555d288b08643305135a1d1e2c66d2449).

Studio now displays first-time preparation, activation and a retry. The remaining case is an update that fails
while a complete older editor is still available. The worker preserves that older generation during a failed
install. The prepare control can still hide its launch link and show only that preparation failed.
That difference is worth checking on a phone with the existing Studio verifier.

## Current Studio after CI-STUDIO-02

- **Baseline and readiness.** The earlier owner measurement recorded 23 precache resources and 8.12 MB
  uncompressed. That measurement predates the owner change that limits offline emoji data to the existing
  English dataset and fetches at most three files per batch. This research made no new transfer measurement.
  On a current unlocked visit, Studio now announces **Preparing the offline editor**, shows readiness on
  scoped worker activation, and offers **Retry offline preparation** after a rejected registration or
  redundant worker. The offline draft link additionally needs a stored entry. The current account, epoch,
  Post and controller fence the asynchronous result. Preparing assets and retrying a device save are
  separate operations. [Owner measurement and next check](https://github.com/rezics/rezics-next/blob/a6abdd7d83dece787680f95c95866273c71fb9a4/docs/development/continuous-improvement.md#ci-studio-02--bound-offline-preparation-transfer--p1) ·
  [landed owner change](https://github.com/rezics/rezics-next/commit/6b6ad1bab97bf26a80af10e204fc6c1b36522c03) ·
  [preparation observer](../../apps/web/src/studio/device-draft-offline-link.ts#L24) ·
  [visit and controls](../../apps/web/src/studio/device-draft-control.tsx#L71) ·
  [separate retries and link](../../apps/web/src/studio/device-draft-control.tsx#L202).
- **Install failure and successful replacement.** The worker fetches the fixed public graph without
  credentials. If a batch fails, it settles all started writes, removes that candidate cache and rejects
  install. An installing worker does not take over before install succeeds. The existing active worker and
  its cache can still serve its own generation after a failed candidate. A complete candidate calls
  `skipWaiting`. On activation it claims the scoped clients and deletes older Studio caches. This commit
  provides atomic install, while compatibility with a still-open older editor after successful activation
  remains a separate check. [Studio worker](../../apps/web/scripts/studio-offline-assets.ts#L16) ·
  [candidate cleanup fixture](../../apps/web/scripts/studio-offline-assets.test.ts#L86) ·
  [install algorithm](https://www.w3.org/TR/2026/CRD-service-workers-20261117/#install).
- **Visible update ambiguity.** From a registration containing active A and installing B, the observer picks B.
  The control uses one result for both availability and preparation. It can hide the offline draft link
  while B installs or after B becomes redundant, even if A is healthy and an enrolled copy is saved.
  The checked mock covers a failed install followed by a new call that receives an active worker. It does
  not model simultaneous A and B in one registration or a closed-page reopen after B fails. A currently
  activated worker can also outlive its cache if the browser evicts storage. Activation alone does not prove
  current cache completeness. [Candidate-selection order](../../apps/web/src/studio/device-draft-offline-link.ts#L44) ·
  [link condition](../../apps/web/src/studio/device-draft-control.tsx#L208) ·
  [mock lifecycle](../../apps/web/src/studio/device-draft-offline-link.test.ts#L55).

### Public shell and private draft

The worker serves allowlisted same-origin GETs under `/studio-offline/`. It validates response URL, type and
cache directives for the manifest. Its fetch handler leaves draft and Auth routes outside that set. The shell build and
the generated worker instructions determine its cache generation. The bookmark carries a scoped address in
the fragment. That address locates a device record and does not unlock it. The private vault uses
passphrase-derived AES-GCM with scope and version bound to its ciphertext. A valid offline open also needs
the current local account and epoch observation, an existing copy and a non-quarantined state.
[Worker routing](../../apps/web/scripts/studio-offline-assets.ts#L54) ·
[cache generation and shell](../../apps/web/scripts/studio-offline-assets.ts#L124) ·
[bookmark coordinates](../../apps/web/src/studio/device-draft-offline-link.ts#L3) ·
[vault key and additional data](../../apps/web/src/studio/device-draft-vault.ts#L48) ·
[offline access and reconnect view](../../apps/web/src/studio/device-draft-offline-app.tsx#L31).

On reconnect the offline editor closes. The online visit rechecks the feature grant and exact draft and
keeps comparison inputs for a changed head. Observed denial quarantines the copy. The public assets can
remain warm across an account switch. A warm shell, old or new, cannot authorize another account, another
epoch, or a server write. During disconnection remote revocation can only take effect locally when the
device obtains current evidence. [Studio contract](../../apps/web/src/studio/README.md#device-drafts) ·
[recheck and denial](../../apps/web/src/studio/device-draft-visit.ts#L146) ·
[native source for cross-tab and account-switch checks](../../apps/web/tests/native/studio-device-draft.host.test.ts#L199).

## Squoosh

BrowserOS opened the public image editor and observed **Ready to work offline** with an activated worker
controlling the page. The editor describes its image processing as local. The first controller change
triggers a five-second confirmation. Its initial cache covers the basic app graph. The first editor use
records an interaction and posts a message to warm heavier, device-specific processors. The feedback can
therefore confirm the app shell before all codecs needed for a future operation are cached.
[Public editor](https://squoosh.app/) ·
[first activation message](https://github.com/GoogleChromeLabs/squoosh/blob/e8d35e0fb66eb16eff6fe8fc773eabcbb7128de3/src/client/lazy-app/sw-bridge/index.ts#L61-L81) ·
[editor interaction](https://github.com/GoogleChromeLabs/squoosh/blob/e8d35e0fb66eb16eff6fe8fc773eabcbb7128de3/src/client/lazy-app/Compress/index.tsx#L330-L337) ·
[initial and selected processor graphs](https://github.com/GoogleChromeLabs/squoosh/blob/e8d35e0fb66eb16eff6fe8fc773eabcbb7128de3/src/sw/to-cache.ts#L52-L116).

Later installs prime a versioned cache and load the additional processors when prior interaction is recorded.
When an update reaches the installed waiting state, the bridge offers **Update available**, with Reload and
Dismiss. Reload sends an explicit request to activate; activation cleans up old static caches. A failed install
leaves the incumbent worker, but the bridge waits only for the installed state and has no explicit redundant
or retry outcome. The processor warmup is also fire-and-forget after recording interaction, so a failed warmup
can leave the current app without a processor and without an action to redo that warmup in the same release.
The transferable practices are readiness tied to an observed lifecycle step and an intentional update reload.
A transient toast or broad ready claim would be insufficient for protected draft reopen.
[Successful update and processor request](https://github.com/GoogleChromeLabs/squoosh/blob/e8d35e0fb66eb16eff6fe8fc773eabcbb7128de3/src/client/lazy-app/sw-bridge/index.ts#L83-L110) ·
[update wait](https://github.com/GoogleChromeLabs/squoosh/blob/e8d35e0fb66eb16eff6fe8fc773eabcbb7128de3/src/client/lazy-app/sw-bridge/index.ts#L21-L42) ·
[install and cleanup](https://github.com/GoogleChromeLabs/squoosh/blob/e8d35e0fb66eb16eff6fe8fc773eabcbb7128de3/src/sw/index.ts#L15-L49) ·
[cache population](https://github.com/GoogleChromeLabs/squoosh/blob/e8d35e0fb66eb16eff6fe8fc773eabcbb7128de3/src/sw/util.ts#L87-L100).

## draw.io

BrowserOS opened the diagram editor and its documented offline mode. The ordinary view initially had no
registration. The `offline=1` view later had an activated worker, while that first document still lacked a
controller. The public guide says an already loaded diagram can be edited after disconnection and explains
the limits of remote storage. That says less than guaranteeing a closed-page reopen of a private draft.
[Public editor](https://app.diagrams.net/) ·
[offline mode](https://app.diagrams.net/?offline=1) ·
[offline guide](https://www.drawio.com/docs/manual/editor/offline/) ·
[URL parameter](https://www.drawio.com/docs/reference/supported-url-parameters/#special-modes).

In the pinned source the ordinary startup can skip initial registration. Later starts update an existing worker
or register one in the supported mode. **Help → About draw.io**, where enabled, checks for an update and shows
**Updating** while it checks or waits. It asks the active worker for the version after activation or failure.
A newer ready version exposes Reload. An unknown or failed check can hide the status without offering an
in-panel retry. A later About visit or startup checks again. Before reload it asks to save unsaved work,
and it checks again for new work or a changed document while the asset update is pending.
[Startup and update](https://github.com/jgraph/drawio/blob/87d742c0a2dd2b730fac6a19d1896434367b6dbd/src/main/webapp/js/diagramly/App.js#L1330-L1387) ·
[update check](https://github.com/jgraph/drawio/blob/87d742c0a2dd2b730fac6a19d1896434367b6dbd/src/main/webapp/js/diagramly/App.js#L2057-L2145) ·
[About status and reload](https://github.com/jgraph/drawio/blob/87d742c0a2dd2b730fac6a19d1896434367b6dbd/src/main/webapp/js/diagramly/MessageTemplate.js#L607-L702) ·
[save and recheck before reload](https://github.com/jgraph/drawio/blob/87d742c0a2dd2b730fac6a19d1896434367b6dbd/src/main/webapp/js/diagramly/App.js#L2174-L2282).

Normally a failed install leaves the old worker running and later attempts can reuse correctly keyed files.
After at least seven days and at least three unsuccessful attempts since the last complete install, draw.io
allows a partial install. It keeps some older revisions of missing assets and can fall back to them if fetch
fails. The resulting shell can mix generations. This is a real tradeoff for a user repeatedly stranded on
one release. Studio's hashed editor and protected vault need coherent generation behavior, so a mixed-byte
repair would weaken the assurance of a fully prepared editor. Use the active-version check and dirty-work
guard as precedents. Keep the existing all-or-nothing candidate staging.
[Fallback policy](https://github.com/jgraph/drawio/blob/87d742c0a2dd2b730fac6a19d1896434367b6dbd/src/main/webapp/service-worker.js#L401-L418) ·
[install decisions](https://github.com/jgraph/drawio/blob/87d742c0a2dd2b730fac6a19d1896434367b6dbd/src/main/webapp/service-worker.js#L823-L939) ·
[old asset cleanup](https://github.com/jgraph/drawio/blob/87d742c0a2dd2b730fac6a19d1896434367b6dbd/src/main/webapp/service-worker.js#L942-L1006) ·
[request fallback](https://github.com/jgraph/drawio/blob/87d742c0a2dd2b730fac6a19d1896434367b6dbd/src/main/webapp/service-worker.js#L1056-L1105).

## One Studio follow-up

Use the existing owner verification to decide whether a confirmed active generation needs its own status
independent of the candidate. A phone with a saved draft may need two simultaneous facts, **Offline editor
ready** and **Update could not finish**. Where the active shell is still independently usable, preserve the
existing bookmark action and let **Retry offline preparation** retry only the candidate. An active worker
without its required cache should fail that readiness check. The first-install progress and retry now on
`dev` already cover the cold path.

A small scoped readiness observation costs a current-generation check and separate state in one control.
Avoid polling the whole asset graph or opening the draft from a worker callback. If the managed replay already
shows that usable A stays discoverable during and after failed B, close this candidate as covered. If the
separate successful-update check breaks an open dirty editor, evaluate deferring activation until a safe
reopen or retaining one complete prior generation while its clients still use it. The latter costs bounded
extra storage. Preserve each generation's code and asset identity.

### Falsifiable phone acceptance for the existing verifier

Observe three independent facts: the usable incumbent, the update candidate and the worker actually controlling
the reopened shell. Workbox Window maintains the compatible incumbent separately from a waiting candidate and
reports candidate redundancy independently of a controller change. The Service Worker install algorithm leaves
an existing registration in place when a candidate install rejects. A surviving active worker can still have
an incomplete cache. [Workbox registration](https://github.com/GoogleChrome/workbox/blob/v7.4.0/packages/workbox-window/src/Workbox.ts#L126-L164) ·
[Workbox lifecycle and controller events](https://github.com/GoogleChrome/workbox/blob/v7.4.0/packages/workbox-window/src/Workbox.ts#L454-L577) ·
[Service Worker install algorithm](https://w3c.github.io/ServiceWorker/#installation-algorithm)

The ordinary Studio page is outside `/studio-offline/`. In that visit, confirm the scoped active generation
and its required cache. Open the actual bookmark in a fresh page under the worker scope and verify its worker
response and controller. Switch the A and B scripts at the fixture HTTP origin and fail a required B asset
there. Playwright cannot route requests for an updated service worker's main script. Keep an open A client
as a separate successful-replacement control because premature `skipWaiting()` can interrupt its pending asset
reads. [Playwright routing limitation](https://playwright.dev/docs/service-workers#routing-service-worker-requests-only) ·
[Service worker lifecycle guidance](https://developer.chrome.com/docs/workbox/service-worker-lifecycle/)

1. **Cold preparation and retry.** Use one ordinary eligible Studio draft and an isolated mobile browser
   profile. Under a slow link, unlock, edit a distinctive paragraph and wait for the actual local write
   acknowledgement. Hold one required shell asset during preparation. Interrupt the network on that asset
   after at least one asset settles. The shell remains unready, the online draft panel reports the failed
   preparation and keeps the editor's working text. Restore connectivity and activate **Retry offline
   preparation** by touch. Observe exactly one current attempt, a polite success announcement only after
   activation, and a bookmark link for the stored copy. Close the tab, disconnect and reopen from the
   bookmark. The correct passphrase must restore the same title, exact saved base and working text.
2. **Warm A, failed candidate B.** Prepare and reopen complete build A first. With its saved copy intact,
   publish B in the same isolated test origin. Hold a required B script or style, then fail it with a
   network error or a wrong MIME response. Verify B never controls the scope, its partial cache disappears,
   and A stays reopenable offline after closing the editor. In the candidate UI verify the failed-update
   message, that the A link remains usable without a new unlock in online Studio, and that retry targets
   assets. Check a deliberately evicted A separately. Its missing cache must suppress the ready claim.
3. **Successful B while A has work.** Complete the retry while the device holds an unsent change and,
   where supported, another open A editor. Verify a closed-page B reopen loads one coherent generation and
   preserves the sealed draft, and that a still-open editor retains typed text and can complete its next
   offline action. An update must never turn a local edit into a server save. If applying B requires reload,
   wait for settled local storage and an explicit choice. Check narrow phone wrapping and keyboard focus
   on both Retry and the eventual open link. Announce preparation, failure and success without taking
   focus from the editor.
4. **Authority controls on both generations.** Record only public shell and allowlisted asset URLs in
   CacheStorage. Compare the vault scope and ciphertext before and after retry. Switch to another account
   or epoch on the same device and try the bookmark. Then test a grant denial on reconnect and reopen after
   that observed denial. Neither warm A nor active B may display protected text in those cases. A newer
   authorized head still goes to the existing comparison view.

BrowserOS observed public app states, and pinned source supplies the failure and update branches. This research
did not interrupt the deployed third-party apps or rerun the Studio transfer measurement or managed journey.
