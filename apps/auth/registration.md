# Create an account or recover access

[Auth pages](README.md) · [`registration-page`](src/registration-page.ts) · [`signup-attempt`](src/signup-attempt.ts) · [`recovery-page`](src/recovery-page.ts) · [`recovery-attempt`](src/recovery-attempt.ts)

Registration and recovery both preserve the original attempt after a lost response. They use separate proofs, retry rules and destinations. See [native recovery](../../services/auth/recovery.md).

## Sign-up

The sign-up page and its sign-in link keep the original query. The default form asks for a handle and email.
After Turnstile, enter the emailed code, save and confirm the Account recovery key offline, create and exercise
a discoverable passkey and set up the first approval device. The server acknowledges creation without a session.
Use the sign-in link to continue. Cancelling stops the ceremony. A cancelled handle remains reserved until expiry.

Recovery offers a saved Account key when all approvers are lost. Enhanced uses the previously verified mailbox
and Advanced requires a registered spare security key. Repeat this verification after the 72-hour hold.
Security shows the pending request and lets the signed-in owner cancel it. A replacement requires a new key,
passkey and approval device. The browser promotes the staged installation key only after a confirmed recovery.
Account recovery cannot restore Vault access.

The explicit Standard alternative asks for a password and confirmation. Email uses `autocomplete="email"`.
Password uses `autocomplete="new-password"` and the shared in-field show and hide control. Field errors are tied
to their inputs with `aria-describedby`, and focus moves to the first invalid field.

Sign-up and organization creation share `normalizeSignupHandle`: case-fold first, then accept 3–64 ASCII letters a–z,
digits, underscores or hyphens, with a letter or digit at both ends. Whitespace is refused without trimming. An
acceptance test compares the browser pattern's source with the kernel's claim pattern; the pages have no runtime
dependency on kernel or Auth modules. Reserved handles are checked by the server and get the same taken-or-reserved
field message as taken handles.

The widget uses the [documented compact size](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/#widget-sizes)
(150 × 140 pixels) so its fixed iframe fits the phone form column; size changes no verification operands or lifecycle.
The page loads the Turnstile script once and renders the widget explicitly with the public `TURNSTILE_SITE_KEY`,
`action: "signup"` and the page locale. In development, `TURNSTILE_SCRIPT_URL` replaces the script address. The
submit button is enabled before a token arrives; submitting without one shows a localized message beside the widget
and sends no request. A local password confirmation must match but adds no Auth policy. Password and confirmation
visibility are independent, and both password fields use Auth's native length bounds.

## Standard registration request

`POST /signup` sends `{ key, handle, email, password, turnstile_token }` as JSON with same-origin credentials. The
captured handle is lowercase, email is trimmed and lowercase, and the password is preserved exactly. In development
that POST is forwarded to AUTH_ORIGIN; GET /signup remains this page. Only an admitted exact 201 `{ accountId }`
acknowledgement confirms creation; it sets no session. Creation and automatic sign-in are distinct stages: after acknowledgement the form and
retained creation credentials are cleared, and the page signs in once with the captured email and exact password.
On success it resumes with `signInTarget`. If sign-in fails or its response is uncertain, the created-account panel
keeps the original query on Sign in. [Recovery](#recovery) starts separately. Neither action repeats creation.
The page starts with one no-store Auth registration read containing the current viewer, native field limits and
available actions. `readRegistrationPage` owns one five-second private-read deadline from before configuration
loading through server-function/BFF completion, even when transport ignores cancellation. Its optional caller signal
retires browser ownership; an already aborted caller starts no work. Rejection, timeout or cancellation returns
dependency unavailable, without retrying or cancelling native work. Each deliberate read has its own lifetime and
no shared advice cache.

An existing session shows **You’re already signed in**. Registration advice has no recognizable account label.
For Website registration, **Choose an account** opens the sign-in chooser with the original request.
Other entries retain **Continue** through `signInTarget` and the **Sign in** link. To create another account,
open [Devices and sessions](security.md#review-sessions-and-devices) in a new tab and review sign-out for
**This device**. The registration tab keeps its original query. On return, its existing focus read must
allow registration before the form appears.

A failed read or missing Turnstile configuration shows an unavailable state before the form.
This read is advice only. `POST /signup` repeats native validation and verification.
The read costs one existing Turnstile configuration read and one BFF/native `GET /registration-page`, with zero
additional Auth or Kernel calls or commands; the native issuer keeps its own deadline, origin/cookie and no-store rules.
The BFF admits issuer reads with the Auth or issuer Origin. Without Origin, only `Sec-Fetch-Site`
`same-origin` or `none` admits a navigation; it forwards the Auth origin. Cross-site and foreign origins are refused.
Nonblank handle/email, any password or confirmation, or a pending creation prompts Stay/Leave; Stay
preserves input, validation and the same attempt, while confirmed creation releases the warning before sign-in.
Reload/close warns only for that unfinished work; Leave clears in-memory details and retires browser continuations
without undoing a dispatched creation. A persisted browser return clears entered values, challenge tokens, request
payloads and old callbacks, then shows only a generic summary for a possibly completed creation or confirmed creation
whose automatic sign-in did not establish a session. Before showing registration controls, it reads fresh native advice.
Explicit Leave captures that generic outcome before retiring the active attempt, so replacing the route cannot
erase an unresolved creation. Retiring a journey removes its challenge without resetting it; detached credential
inputs are cleared by their owning form. Failed automatic sign-in focuses its existing error before offering login.
An untouched draft or known terminal refusal restores without a warning, after the same fresh advice read. A deliberate
review acknowledgement can open a new form only while native advice permits registration; the form has a new key and
explains that the earlier result remains unknown. Browser restoration never replays registration or automatic sign-in.

## Review an uncertain registration

An uncertain acknowledgement retains the normalized original business input and request key in the
mounted journey, shows the retained handle/email without the password, and allows only an explicit exact retry with
a fresh Turnstile token or sign-in/recovery. A failed verification or refusal of that retry does not resolve the
earlier unknown result. A retry-after delay gates the explicit retry without claiming to cancel creation. Pagehide
retires this credential-bearing lifetime; the return summary cannot retry or attribute the old write to a current viewer.

Only a first-response 409 `handle_unavailable` establishes the safe handle-correction transition. It has no
account effects; after choosing a different valid handle, the page starts a new request with a new key. A 400
`registration_denied` before any uncertain result permits the same draft to continue with a fresh challenge. Generic
409 responses remain non-enumerating and offer sign-in/recovery without opening a changed registration request.
Network failures, unread responses and 503 responses stay uncertain. Malformed 201, unsupported 200, extra fields,
invalid IDs and malformed refusal envelopes cannot establish creation or refusal. Native refusal is the exact
`{ error: "registration_denied" }` at 400 or 409, or `{ error: "handle_unavailable" }` at 409. The mounted native
writer has no 429 branch; unsupported rate-limit output stays uncertain without a Retry-After gate.

Registration uses its own closed public projection, with opaque nonempty account IDs of at most 128
UTF-16 units for historical callback hosts; native Access supplies a routed UUID from `registrationTarget(key)`.
The compact success allowance is `16 + 6 * 128 = 784` UTF-8 bytes, including punctuation and worst-case escaping;
the two exact compact refusal envelopes need at most 31 bytes. `readJsonBounded` admits actual streamed bytes
before fatal UTF-8 decoding and JSON parsing; Content-Length cannot enlarge either allowance. One five-second
submission lifetime covers fetch and body completion even when abort is ignored. This adds no native call.
Only the still-owned acknowledged attempt releases its frozen credentials to one existing separate sign-in;
its original destination is captured before submission. Replacement and departure retire old completions.
Login and signup both read the raw query from router history, retaining duplicate resources and empty operands.

## Recovery

The recovery chooser pairs trusted-device approval with sign-in and the saved Account key with the
72-hour minimum wait. The Standard protection limit belongs with password reset. Opening the key form
needs no account lookup. Cancel returns focus to the key option. A trip to the inbox refreshes the
available methods. Keep the key challenge mounted but hidden and disabled until that read succeeds.
Show the entered mailbox with the code field. A failed read can be retried without resending the code.
The departure guard covers unfinished key recovery, including a pending challenge. Withdrawal of
the key method or leaving the journey retires that work.

Sign-in, sign-up and step-up share one [recovery destination](src/recovery-navigation.ts). Account recognizes
a Website request only with a single exact callback from the [installed origin list](../../services/auth/production.md#optional-clients)
and the expected client and proof fields. Cancelling returns to that callback with only the denial and state.
The originating site still verifies its own transaction.

Only a recognized Website request carries the fixed `continue=website` marker into recovery. The email identifies
no product, path or action. Sign-in after this recovery starts a fresh transaction on Main, the first registered
origin. Other recovery exits use `/login`. Never pass credentials or a pending action from confirmation into recovery.

Recovery has an email-start form and a new-password form. Each submit makes one browser Auth request; native commands retain their existing Access checks. Every 200 start response shows the same acceptance acknowledgement while leaving the email editable.
Focus the acknowledgement and require a deliberate new link request before another submission to that address.
Editing the address clears the acknowledgement. A missing reply stays unresolved across edits and a new send. A recovery fragment is
removed from browser history before the completion form can send a request. Completion sends the account id, token and
new password as JSON; the token is not rendered in the page or placed in a request URL. The page sets
`Referrer-Policy: no-referrer` and `Cache-Control: no-store`.

Successful completion revokes the account's sessions and returns the person to sign-in with a localized success notice.
An invalid or expired link offers a new recovery link. Rate limits show a valid `Retry-After` duration, and outages
ask the person to try again later.

The installed command transport accepts only the exact 16-byte `{"success":true}`
acknowledgement or a matching closed native refusal within 33 UTF-8 bytes. It
uses the five-second
POST lifetime through fetch and complete streamed-body parsing, and treats every
unadmitted response or post-dispatch error as unknown. Completion retries keep
the immutable original account, token and password until admitted success or
owned retirement.

Leaving or replacing the recovery journey discards its browser results and private inputs; returning from a cached
document starts a fresh form without retrying a mutation. Departure cannot undo a completed native password change.
an unknown completion retains the original account, token and password only in the mounted attempt; explicit retry sends that exact submission, while restart or departure discards it without asserting cancellation. Definitive first validation refusals allow correction; a later refusal cannot resolve an earlier unknown outcome. Start acknowledgement confirms acceptance only.

Recovery and step-up read `POST /recovery/page` with only `stage` (`start`, `complete` or `step-up`).
The native producer returns installed handler methods, stage actions, native password limits, and whether to return
through sign-in or review after authentication. This is advice, never credential eligibility, proof validity or a
prepared operation. Anonymous reads perform zero account, email, credential or token lookups, even with a signed-in
cookie. The step-up viewer uses the existing authorized exact-self identity read: three fixed human-proof
observations, two full-key client admission seeks and one full-key user seek, with the existing issuance guard.
The complete viewer observation has a three-second deadline and no inventory scan or fan-out. Responses are at
most 4 KiB; the request is the existing bounded JSON body containing one fixed stage. Browser reads have the existing
five-second whole-read bound, including streamed body consumption. Failure is explicitly unavailable with Retry,
never inferred sign-out. Focus or visibility refresh removes old viewer advice; route replacement/departure rejects
late results. Browser WebAuthn support gates the passkey ceremony alongside the installed native method flag.

The existing recovery completion notice is consumed only after current native sign-in advice is ready, so initial sign-in attempt replacement cannot discard it.

## Returning to recovery

The mounted recovery page retains only a fixed start/complete outcome classification: dispatched with unknown
outcome, or acknowledged. It retains no account, email, token, password, payload or reconstructible link. This
summary is never written to storage, a URL, history state or cookies; an ordinary reload makes no historical claim.
Page departure immediately clears the inputs (including detached DOM nodes), retires command callbacks and aborts
advice reads. Leaving cannot cancel a native effect. A retained document first reads current `/recovery/page` advice
before enabling new work. Loading and read failure have visible states, fixed sign-in exits and an explicit read Retry.
The generic return explanation replaces retired private controls without taking reader focus.

A start acknowledgement confirms neither account existence nor mail delivery. An unavailable start response keeps
its outcome unknown. Requesting another link is deliberate new work: the person reviews fresh start advice and
confirms another send. A later refusal or another send's acknowledgement cannot settle an earlier unknown request.
A first definitive refusal still establishes that submission was not executed. Completion retry keeps the exact
original credentials only in its active attempt. After retirement, the fragment and credentials stay cleared;
current advice or a successful sign-in cannot establish what the earlier reset did. Historical uncertainty never
creates the login completion notice. Only native completion acknowledgement uses the existing notice owner.
Stay preserves active work; explicit Leave clears it and warns that a sent request may still finish.

Deliberate fresh recovery opens an empty start form after current start advice, while generic earlier
uncertainty remains visible and independent of the new request.

Only a focused keyboard activation of Retry or fresh recovery owns orientation to its matching form,
return explanation or failed-read boundary. Keep the requesting control focusable during its pending advice read,
without admitting another action. Focus movement, pointer use, another action, focus/visibility observation,
attempt replacement, retirement and unmount cancel intent. Initial loading, pointer activation and unrelated
advice results never take focus; equal results and delayed replies obey the same ownership. Invalid-fragment and
submission feedback retain their existing local focus boundaries. Intent uses O(1) mounted state and adds zero I/O.

Whole-call cost: summary capture and display make zero requests. Entry, retained return, focus/visibility refresh,
explicit read Retry and deliberate transition from completion history to a fresh start each make at most one installed
`POST /recovery/page` read (stage only), zero kernel reads and no command. The existing five-second/4 KiB bounds apply.
A start or completion submit makes one existing Auth command request, with no reconciliation read, polling, inventory
scan or speculative retry. Resend confirmation rereads one start advice response; its eventual explicit send makes
one command. Language changes and displaying history make no requests. Read advice is never an execution receipt.

Recovery advice uses the installed `readJsonBounded` reader with the existing `privateAuthRead` signal; the
native 4 KiB response ceiling, browser five-second whole-call deadline and one-read request cost stay unchanged.
Reader cleanup releases ownership without awaiting stream cancellation.

Recovery commands use exact native envelopes and the existing five-second POST bound; every other response
preserves mounted uncertainty and the original completion input until admitted success or retirement.
