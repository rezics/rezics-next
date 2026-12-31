# Account identities and verification

Open **Accounts → Pen names and verification** to manage your account. For an organization,
open its details and choose **Verification status**. A Person or Organization record offers
**Claim or represent this entry** in its resource menu. The directory carries its exact Subject
ID across account choice and pagination. Sign-in precedes the private visit. The shared
[application form](../settings/verification.md) resolves the exact selection against current
Search admission and the active definition release. The visitor can change it before submitting.

A self-claim requests the public identity of this account. A pen name or representative link
keeps its own catalogue record. The applicant starts these links privately and can publish one
later. Choose **Add a pen name** only when creating a new Person. A byline can name that Person
while the link to the account stays private. Work roles stay with their credits. Representation
confers neither authorship nor catalogue editing rights.

## Manage links

The latest application can be unrelated to the current public identity. Compare publication
only for self-claims. Keep the self-release command on that identity even after a later pen
name is approved. Each independent link offers only its returned operations. Confirm the
exact name and Subject ID before publishing, hiding, removing or revoking a link. Publishing
changes both public destinations. A visibility command carries the observed old value. A lost
response retains the exact command and key for deliberate retry during the mounted visit.

The [private client](claims.ts) reads a single 20-row window and an opaque continuation.
Both public and private claim lists offer the next native page and up to eight recent addresses.
Switching pages is unavailable during a claim edit.
A namesake on row 25 must remain reachable and distinguishable from row one. A new name
returns to the first window. A change to an existing row rereads its current coordinate.
The Studio byline picker uses the separate byline window. Continue through an empty page
with a cursor. Staff use the governance inventory after reviewer admission. It is never a
fallback for personal reads. A revocation requires a reason and targets one account and
claim ID.

The public profile and catalogue entry use the [public list](public-claims.tsx) with no
viewer credentials. Read up to 20 public relations at a time and resolve catalogue-side
handles in one bounded account batch. Omit missing handles. A declared name and a reviewed
link are visibly distinct. Public requests carry no private claim ID, statement or links.

## Review applications

The [Accounts directory](../../../../docs/capabilities/accounts/management.md#accounts-directory) and verification status link to review
only after the same reviewer check. Discovery of `account.revoke_verification` allows one native pending-list
read with limit one. Only a successful read, including an empty page, admits the link. Discard the evidence on
the server without resolving labels. A failed, cancelled or denied read supplies no entry. The directory checks
separately after the current inventory arrives and on Refresh. Match the server reader fingerprint to the
current session, viewer and locale. Like [Staff tools](../staff/README.md), expire the directory
entry within 30 seconds of the native probe and recheck the observation on activation. Paging either feed
needs no additional check. The queue and each decision still check their own authority.

Review and status both return to the localized Accounts directory, which checks reviewer access again.
Keep navigation, evidence disclosure and decision controls at least 44 CSS pixels tall on phones.
Each application opens its evidence and supported decisions inline,
so closing the evidence returns to the same page. Independent evidence links open their supplied HTTPS destinations.

Accepted decisions disable only their application so reviewers can continue the current list.
A recoverable failure retains the original application, action, reason and command key in this browser tab;
reconciliation replays that input before another decision is allowed. Feedback remains available during a failed
list refresh and after the application leaves the pending page. Late responses cannot update another viewer or
account scope. A restored draft grants no authority: current native authorization and completion remain decisive.

Approval acceptance is distinct from public verification. Withdrawal names the original request ID.

Reviewer requests use the existing Web account ten-second deadline for headers and body decoding, composed with
caller cancellation. Queue account and subject labels resolve independently in parallel; failed labels remain
missing references without suppressing the authorized bounded page or changing its cursor. Discovery and page reads
also run independently. Account review bounds latest-request, identity, discovery, publication and governance reads;
failed publication is unknown and failed governance grants no control. Refresh retries the current cursor; First page
explicitly restarts it. Readback must finish before a saved decision can resume through current native authority.

Review-window coordinates use the released native list-cursor grammar: ASCII base64url tokens of at most 4,096
UTF-8 bytes. Retain at most eight prior accepted coordinates and one current coordinate (36,864 bytes); one staged
movement target may coexist with them during its read (40,960 bytes maximum). The retained history contains only
cursor coordinates, while the query cache replaces one bounded page per reviewer observation and locale. A direct
cursor has no inferred predecessor. Show the retained page numbers and the one offered continuation. A gap
can jump only within the contiguous retained range. Keep First page separate when an earlier address expired.
Only a successful read adds a prior coordinate, truncates the trail at a selected destination or clears it
after a return to the first page. Refresh and Retry reread the requested coordinate without adding a visit.

An initial read, a page choice, Refresh or Retry invokes one existing `readReviewPage` call. That call
runs one native discovery request and one pending-page request in parallel. A non-empty page retains the existing
label reads: at most one batched Accounts request and one subject request per returned row (at most 20); an empty
page adds no label requests. No history entry retains a page, row, evidence or decision draft.

Decision: allow 35 seconds for the page round trip (session plus two read phases) and 25 seconds for a command
(session plus dispatch); a deadline leaves the original command uncertain, with explicit same-input/key recovery only.
These observation deadlines also settle non-cooperative transports and release timers and abort listeners; late
responses cannot settle retired attempts. Existing unavailable, uncertain and refresh copy applies in all eight locales.

Show the public identity and latest application together when space permits. Keep the reason and
publication state readable with the private statement and proof links collapsed. Pair a supplied
link label with the parsed HTTPS host. After a decision leaves the queue, the receipt links to the
returned account's status. A read in progress preserves feedback without supplying decision authority.

Approval names the requested catalogue subject. Only a fresh public profile for the same account
can confirm publication, and a different public subject leaves this request unconfirmed. Resolve
the requested name with at most one subject read alongside the public and reviewer reads, only
after an exact-account private application is available. A failed or mismatched subject lookup
keeps the requested destination. If the same verified subject cannot supply a name either,
show the short ID from the admitted application alongside its link. Only the account owner
gets the path back to their settings.

Check the public handle without viewer authority or cached data. Require the same active account
and current handle before offering the public profile. A failed check calls for a retry. A profile
with no verified link can be checked later, but approval alone supplies neither a deadline nor a
guarantee that a link will appear. The profile independently checks permission to return to status.

Compare the current public subject with the latest self-claim by ID. Show the kind when known
and expose the differing IDs when the entries would otherwise be indistinguishable. Release and
revocation concern the current public identity. Repeat that identity by those actions and reset
unsubmitted confirmation when the observed subject or request changes.
