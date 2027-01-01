# Review an account and its activity

[Auth pages](README.md) · [`account-home`](src/account-home.ts) · [`platform-admin`](src/platform-admin.tsx) · [`account-data`](src/account-data.ts) · [`activity-read`](src/activity-read.ts)

Start from the active identity. A private download, a security event and a platform administration decision each have their own authorization check.

## Account home

The Auth brand and `/` open REZICS Account. The identity panel sits beside task groups on desktop and stacks
above them on a narrow screen. One private `POST /account-identity` supplies the current account's email when
present and its ID behind a disclosure. Neither establishes permissions, human kind or operator status. A signed-in
visitor can switch accounts through the existing sign-in chooser. Signed-out, refused and unavailable reads stay
distinct. When sign-in status is unknown, the primary action checks the current account again.
Sign-in, registration and recovery remain available. Sign-in becomes primary only after confirmed sign-out.

The checkup, devices, connected apps and activity come first. Sign-in methods, apps, profile and account
management stay available in every read state. Links open [Security](security.md#security) at the requested section,
`/device` for a device code, the [developer console](developers.md), handle rename, privacy contact and
organization or automated-account creation. Account deletion has a separate review link with a permanence
warning. The destination checks current sign-in and permission requirements before any change.

The website owns profile editing, account settings, personal and Library downloads and the account directory. Home builds links
to `/{locale}/settings#profile`, `/{locale}/settings#account` and `/{locale}/accounts` using the interface locale
and the deployment's validated `PUBLIC_ORIGIN` (default `https://rezics.com`). Invalid origin configuration omits
these links. The website resolves its own session. No account identifier or email travels in the link.
An in-app alert links to [recent security activity](#recent-security-activity) when there is unreviewed
activity. No event details appear on Home. Session types without interactive access receive no alert data.
The disclosure in Organizations and automated accounts explains how to start a task that requires a selected
account. Keep the deletion review and its warning together after all four groups.

Membership needs an exact organization selection; organization deletion needs its exact ID. Operator transfer needs
the exact actor/source/destination request and destination acceptance before source submission. Session opening needs
the exact automated actor/current operator and replaces the browser session. These are explained without linking empty
selectors, guessing public-profile targets or preparing drafts. Native authentication, permission and consequence
checks remain on their owning flows. An uncertain result is never presented as deletion or cleanup completion.

Whole-call home cost: rendering, task navigation and language changes make zero home requests. Mount, explicit Retry
or persisted `pageshow` makes one `POST /account-identity` with `{activity:true}`. The shared `privateAuthRead` races a single
five-second deadline through headers and body even if transport ignores abort; timeout becomes unavailable with Retry.
The receiver bounds the successful DTO to 1,613 UTF-8 bytes including the optional governor link hint and passes that same
effective read signal through body consumption.
`pagehide` synchronously clears private data and aborts the old generation; source replacement makes one fresh read.
Late results cannot restore identity or focus. There is no polling, automatic retry, inventory fan-out, command prepare,
approval or write. Links have no background preflight, operands or workflow keys. Read Retry focuses current status
without navigation or authentication.

The local guide has phone/desktop and light/dark stories for current identity, missing email, loading, signed-out,
denied, unavailable and current-read replacement. The mounted language chooser updates all guide copy without a reload
or a required preference write.

## Finding a task and returning

[GitHub Primer navigation](https://primer.style/product/ui-patterns/navigation/#responsive-sidebar-navigation-patterns)
describes an index that gives way to a detail page on a phone. Its
[NavList guidance](https://primer.style/product/components/nav-list/accessibility/) calls for named groups,
complete labels at narrow widths and keyboard access to each destination.
[Primer React](https://github.com/primer/react/blob/main/packages/react/src/NavList/NavList.tsx#L66-L83)
uses the heading ID to name the navigation landmark. The console can reference its existing page heading
without repeating the title.

Use Account home as that index. Keep task descriptions in the link, align the arrows with the disclosure
and leave room around the focused row. A permanent settings sidebar would repeat independent destinations
beside a single handle form. Organization creation keeps its Security return and separate account comparison
link. On automated-account creation, keep Retry separate from the fixed Security and Account exits. The
developer console groups the directory and guide links so they can wrap together below the Account return.
The guide sits beside the workspace on wide screens.

Follow [Web settings](../web/src/settings/account-data-export.tsx) for standalone links and visible keyboard
outlines. [Local Editor](../local-editor/src/manuscript-outline.tsx) also lets controls grow with the label.
Use the [shared control sizes](../../packages/ui/README.md#control-sizes) and keep Account navigation rows at
least 44 pixels tall. The existing interface font and system light and dark palettes come from
[Maia Neutral](../../packages/ui/src/styles.css).

The comparison covers public design guidance and mounted browser views with synthetic data. It makes no
claim about GitHub’s signed-in settings, native hosts or live account operations.

## Platform administration

1. Sign in as a [platform governor](../../services/kernel/src/access/management-contract.md#platform-administration).
   If you need a passkey, open **Security → Passkeys** at `/security#passkeys`, choose **Add a passkey**
   and complete your device's verification. Keep a separate recovery method available.
2. Choose **Platform administration** in the signed-in panel on Account Home or open `/admin` on the
   same origin. Verify with the governor's passkey and complete any configured authenticator challenge.
   Check the governor ID and expiry shown above the controls. Verification lasts five minutes.
3. Choose **My account** or enter the complete account ID or current `@handle`. Check the account ID
   and state in the review. Each change requires separate confirmation. Suspension and restoration require a private
   reason or case reference. Suspension blocks sign-in and invalidates existing sessions. Restoration
   allows a new sign-in without reactivating old sessions. Governors cannot suspend themselves or other
   governors here.
4. Under **Direct product access**, choose **Allow** or **Remove** on one product. Check the target,
   product and action before confirming. New grants have no end date. The receipt names the change.
   Check the refreshed list for current access. Cancel returns to the same control.
   - **Realm discussion classification** covers the private discussion directory and classification
     tools for [public Realms](../../docs/capabilities/community/realm-classification.md#change-a-classification).
     Authors and managers still need permission to edit. Public browsing and the posting form
     have separate access rules.
   - **Realm book labels** lets the account see the [genres and topics](../web/src/features/catalogue/work-tag-reading/README.md#realm-labels-on-books)
     chosen by Realms it can read. Only a Realm manager can add or withdraw a label for that Realm.
   - These grants are independent. Neither changes membership or management rights. Removing one
     leaves the other and the Realm’s existing decisions in place.
   - **Platform Agent** allows an individual to request [hosted assistance](../../services/kernel/src/ai/README.md)
     when installed. Check the exact account ID and whether **Economy** is already granted. Economy
     also covers Wallet and other installed economic features. If access to both is intended, allow
     Economy first and confirm the refreshed status before allowing Platform Agent. The reader must
     approve each paid request. Neither grant gives staff authority.
   - To withdraw hosted assistance, remove **Platform Agent** and verify **No direct grant**. This
     works even after the provider is removed. Leave Economy in place for Wallet receipts unless
     you also intend to withdraw that access. A request already sent may still incur a charge.
   - Start the [Interactive Post pilot](../../services/kernel/src/access/gates/README.md#interactive-posts)
     with **Interactive Post reading**. Add **Interactive Post execution** for readers who can run
     approved versions. Add **Interactive Post authoring** for writers and **Interactive Post review**
     for independent moderators. Previews require execution too. Existing Post and moderation permissions
     still apply.
   - Remove execution to keep a text reader enrolled. Remove reading to block all pilot access.
     The other grants stay recorded, so review them before restoring reading.
   - Vault and Device authorization also support both actions. **Allow** for **Authenticator app**
     enables setup at `/security#authenticator`. Enrollment stays with the account holder.
     This page cannot withdraw that grant and strand an enrolled account.
5. Choose **Account activity** for the selected target or **Latest activity across all accounts** for the
   staff feed. Compare the acting account and target beside the action, reported result and local time.
   A matching handle comes from the selected lookup. A target can also be a group or a resource.
   **Recorded** describes the entry, **No change** reports an unchanged result and **Accepted for processing**
   leaves completion open. Expand a row for the exact IDs, command, result and supplied permission codes.
   Page forward in batches of up to 20. **Back to lookup** returns to the same selection.
   Reasons and credentials stay private.

If the review becomes stale, the lookup keeps the selected account ID even if its handle changed.
Choose **Find** to check the current identity and state before starting a new review.

If a change is unconfirmed, verify again, review the current account and check activity before considering
another change. A new lookup shows current state only. Refusal clears the workspace. Losing a role or session
prevents further access even if the link or an earlier review is still visible.

Home requests its own optional `governor: true` hint as part of the existing identity response.
The page sends private JSON to `POST /platform-admin`. No selection, reason, credential or cursor enters the
URL or browser storage. One bounded request checks the session. Each lookup, audit page or confirmed
mutation sends one request, with one fresh lookup after a confirmed mutation. Each call uses the existing
five-second transport and 64 KiB reply limit. The page never polls or resubmits a change automatically.

## Sign-in and app data

Visit `/data` from Account home or the [website download section](../web/src/settings/data-access.md#download-my-data).
Check the current account. Each explicit download requests a single [private JSON file](../../services/auth/private-reads.md#private-data-downloads).
Choose recent security events, application permissions or developer registrations. Permission files
describe standing connections. Registration files include optional scope declarations. Neither file
contains personal values shared with an app. Exporting events leaves the alert unchanged.

Each filename identifies a request to the browser. Check the browser’s downloads for the saved files.
A permission file can have another part. Use the next download to continue with the same session.
After the last part of a multipart request, the page shows the file count and offers **Download from the start**.
A single file keeps the ordinary download action. If the cursor expires or the session changes, start again.
File contents stay private even when they refer to an application in the public directory.
No local download can be recalled by REZICS.

## Recent security activity

Account and Security open `/activity`. An interactive human session can see up to 20 recent events
for their signed-in account grouped by local day. Follow the links to check devices and connections,
change a password or open recovery. No entry makes a risk or device-identity claim. Sign-in can return
to the fixed activity page. One private `POST /security-activity` on entry, manual refresh or persisted return waits at most five seconds for a complete 4 KiB response. Leaving retires
private rows and in-flight callbacks. Malformed or unavailable history never renders as no activity.

The activity response identifies the account by ID alone. Check its short reference above the events.
Focus it to inspect the full ID. Only **Mark reviewed** sends a private `POST /security-activity/review`
for the exact account and revision.
Looking at the page never clears the alert. After a changed revision or lost response, the page reads
the current status once using the [original viewer tag](../../services/auth/private-reads.md#recent-security-activity).
New events require a new decision. A cached return also checks this tag. A changed session hides all events
until a deliberate reload. A denial or wait instruction sends no automatic follow-up. Marking a history reviewed
leaves the events available and has no effect on sessions, app connections or credentials.
