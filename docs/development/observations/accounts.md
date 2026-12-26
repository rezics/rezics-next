# Earlier results for account access and settings

[Earlier acceptance results](../continuous-improvement.md)

Read each observation against its named revision and environment. Check [current release scope](../../scope.md) before relying on an earlier result.

## CI-ACCOUNT-01 · Find the data portability contact without signing in · installed verified, deployment open

Accounts/Auth owns the first-public contact defined by the [account contract](../../accounts.md).
Source `e317a8442ee8` added the public Website footer and an anonymous Auth page that uses the same configured
contact as deletion review. Nine focused cases passed and all eight locales were reviewed. Auth follow-up
`337f41985226d` adds links from ordinary Auth Home and Login. Managed A `mx6y6rrb-4a90bf12` passed 32 HTTP
assertions for valid, absent and invalid bindings. A `mx6ysndr-792e4079` passed 84 browser assertions for the
ordinary Auth entries, exact contact parity with deletion review and access after account deletion and session
removal. Auth fixture repair `d1b39c5eeb86` stopped the prior configured Worker before the ordinary mailto case.
A `mx735oms-52858b94` passed three cases and 65 assertions in one process. The installed Website and Auth
witness `bae7c3d96efc` passed 23 assertions on A `mx73mls9-07f29ab9`. A fresh anonymous browser activated the
ordinary Website footer, observed the Website's 303 to Auth without a session cookie, and reached Auth's 200 contact
page. It found the exact configured link and, with the binding absent, the unavailable state without a link.
The source and full check cleanup were verified. A reachable deployment and an operating production contact
remain separate acceptance boundaries.

## 18C · Distinguish a private account profile from a dependency failure · P1

The anonymous Private Activity story showed unavailable Discussion and Lists even with activity hidden.
Web published `a1f3d10213b47` to omit Subject sections for an account-only response and to use that shape in
the story. Ten focused cases and the public `8dae224378d7` browser readbacks passed at 1280 and 390 pixels.
Intentional suppression showed neither activity nor Retry. A linked-Subject 503 still offered Retry. The ordinary
visitor preview used a public biography and Collection while the owner remained signed in, without showing
private follower counts or Collections. BrowserOS on `e990c66744c3` observed the Settings fixture's switch-only
play leave its activity choices unsaved. The installed owner-to-visitor witness needs the explicit save and a
fresh read of the same anonymous Profile Collections address after Back. A listing change should hide the
profile row while the same public member link still works. A Collection privacy change has its own current
member readback. [Discovery and existing-link acceptance](../../research/collection-occurrence-sharing-codex.md#bookwyrm--discovery-and-an-existing-link)
[Published Storybook](https://github.com/rezics/rezics-next/actions/runs/47020915572)

The revised public Settings fixture passed the explicit save and readback at 1280 and 390 pixels.
Source `26819a5889259` places the installed listing witness before unrelated organization checks. The
managed run reached three browser sign-ins and exited 137 at its 8 GiB limit, with no Back verdict.
`24ea4b44c4cb3` publishes the isolated case with the necessary owner and anonymous contexts. B `mx77ohpq-3e02c905`
on `86133bee9fb7` saved the owner's profile, seeded the public Collections and opened the named profile URL with
HTTP 200 in an independent anonymous context. The witness waited for the profile name as the page heading and
stopped before Back, cursor withdrawal or direct reopening. `f57695b3feac` now checks the named Collections
heading and the link to the exact public profile, and retains those downstream checks for the next run.
A replay on B `mx78w03h-1e68d9f5` again confirmed the exact URL and HTTP 200. It did not find the expected
Collections heading. Web owns the current projection and landmark diagnosis. The cold Back and old-cursor
checks remain open.
A separate source review found no Profile-listing reread on persisted pageshow. Chrome history restoration via
BFCache has a distinct witness requirement. [Browser restoration behavior](https://web.dev/articles/bfcache#update_stale_or_sensitive_data_after_bfcache_restore)

B `mx79bun6-1c7925cd` passed the anonymous Profile overview, including the exact visible Collection row,
description and direct link. The named Collections page returned HTTP 200 at the exact address but did not
show the expected heading. No persisted return was observed. Web owns the named page diagnosis and published
the projection and document observation in `7f1118243768` for the next independent replay.

Cold B `mx7a0lnw-9dbbc4d2` on `7f1118243768` returned the current anonymous identity, public Collections
admission, the exact Collection and Next in a 24-row BASIC window. The native named pages:read had no read
issues. The associated Website response was 200 with an Account retry state in SSR and after hydration.
Both BFF pages:read observations returned 200. Profile Web is tracing the named rendering boundary before
running either Back case again.

`8236b4913e9c` binds the independently read named view to the exact canonical Account. B
`mx7atjc7-8a43ec34` passed the cold 18C case with 35 assertions. The named view opened, the original Next cursor
was exercised, Back after the owner's change withheld that listing, and the separately public Collection still
opened at its original URL. Its journal and cleanup were verified. Profile Web owns the separate persisted Back
witness on the published fix.

Host B `mx7b7lnv-97d82378` on published `1d45f4fb59e8` opened both anonymous views and the exact cursor before
withdrawal. Back made two new documents. The named view redirected to the overview, which hid the former row and
Next. The original public Collection URL still returned HTTP 200. Chromium reported no-store on the overview and
on a script-initiated network response. The returned journal and cleanup were verified. The cold-return result
passed those observations. The persisted-document case was inconclusive because Chromium restored neither original
document. Profile Web owns the remaining persisted Back witness.

The [prebuilt browser case](../../../apps/web/tests/native/README.md#persisted-back-observation) on
`3d0cbc0de7b65` completed 40 assertions on A. None of the three documents loaded Vite or opened a WebSocket.
Back produced new documents again, with a 302 followed by a 200 for the named view and a 200 for the overview.
The withdrawn row and Next were absent. The original public Collection still opened with HTTP 200. Both
trusted `pageshow` events had `persisted === false`, so the case exited nonzero and remains **inconclusive**.
Chromium reported no-store for the document and a script request, no browsing instance swap and cookie
modification. The locale cookie expiry advanced on both navigations. Its causal role is unproven.

The prebuilt case repeated both cold returns with the same exclusions on `04bbaa4d9fbf1` and on
`ffbda5cd21cc2` (managed B `mxkjt6fz-58cd0094`). Each trusted
`pageshow` had `persisted === false` and a different document identity. Neither view showed the withdrawn
listing, description or Next. The separately public Collection returned 200. Restored-document privacy
remains **inconclusive**.

Profile Web can repeat the native check when a supported internal environment can restore the original
documents with the existing cookie, network and cache policies. The [mounted route checks](../../../apps/web/tests/public-account-collection-windows.test.tsx)
passed all four cases on `806a3a9f1763e`, including withdrawal, late responses and retry under simulated
transitions. They cannot establish browser eligibility or first-frame privacy.

## CI-GROWTH-01 · Open Check-in for the current Space · verified

Published `0bd78e2e504f` opens the standalone Check-in page from the joined Space's existing More menu and
selects the exact Space without paging or writing attendance. Fifteen focused Web cases passed 130 assertions for
the current member, account replacement, membership loss and Global-only XP admission. Space attendance worked
while Space XP and history stayed withheld. The published Storybook follows the exact Check-in address but does
not exercise the Space More menu. Progression and Realm Web own the mounted witness from that menu. The current
member enters the selected Space without a write, then records one attendance command for the exact Space.
With a Global-only grant the Space controls send no XP or history request.
Source `87a9a4c19da5e` adds the named installed More-menu case and checks Space XP exposure before
requesting any Space XP data. On `0660715f9d290`, managed B `mx76dgb5-669e5218` passed that named
case. The ordinary member opened Check-in from the exact Space with no attendance write, then
made one exact Space write after clicking. A Global-only member received native 403 for the Space
XP and history controls, and the mounted visit sent neither request. The sibling Book case failed
separately. Source and cleanup were verified.
[Check-in owner contract](../../../services/kernel/src/incentive/README.md#global-and-realm-check-in)

## COLD-SETTINGS-RETURN · Reopen the intended Settings control after sign-in · verified

Web published `24255589df88` to retain the recognized Settings fragment from a cold document visit. B
`mx78w03h-1e68d9f5` on `6f20857da8e4` passed the named native case. A visitor opened the exact French
Notifications address, completed ordinary Website sign-in and received a 303 to the same locale, query and
fragment. Before admission there were zero private preference reads. The hydrated Notifications panel
focused the Reply switch.
