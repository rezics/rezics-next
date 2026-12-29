# Account verification review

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

The transport and command contracts are unchanged. Approval acceptance is distinct from public verification.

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
cursor has no inferred predecessor. Next admits one prior coordinate only after the replacement page is admitted;
Previous removes its target only after that target is admitted; First clears history only after the cursor-free page
is admitted. Refresh and Retry reread the current requested coordinate without changing the history.

Each initial, Next, Previous, First, Refresh or Retry action invokes one existing `readReviewPage` call. That call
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

Compare the current public subject with the latest application by ID. Show the kind when known
and expose the differing IDs when the entries would otherwise be indistinguishable. Release and
revocation concern the current public identity. Repeat that identity by those actions and reset
unsubmitted confirmation when the observed subject or request changes.
