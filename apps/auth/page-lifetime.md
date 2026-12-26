# Protect a private account page

[Auth pages](README.md) · [`auth-task-view`](src/auth-task-view.tsx) · [`private-auth-read`](src/private-auth-read.ts) · [`private-auth-json`](src/private-auth-json.ts) · [`account-operation-command`](src/account-operation-command.ts)

Use the same retirement rules for forms and review pages. A browser can return to a cached document under a different account while the original request is still in flight.

## Shared controls

Pages compose the shared shadcn card, field, input, input-group, button and alert components. Security
lists also use shadcn items and badges. Password reveal buttons have localized show/hide names and stay disabled
until hydration. Native form submissions keep their fields and actions; scripted actions retain their pending
states with an accessible busy indicator. Error text uses ink blue, with red reserved for the brand mark.

## Entry and recovery presentation

Login, signup, account choice and generic return/recovery views share `src/auth-task-view.tsx`:
a task title, form or deliberate action, attached status/warnings and separate optional help. Actions stack on phones
and wrap on desktop; help links retain a 44-pixel target. Native advice alone determines which actions exist. Generic
history stays separate from current identity and cannot imply authentication, cancel a send or reconstruct a command.
Signup requirements and errors both describe their fields; handle entry disables browser spelling/case correction.
Read Retry and a fresh authentication remain separate actions. Existing localized copy supplies all eight locales.

## Entering an existing password

Sign-in, step-up, automated account creation, operator transfer and organization membership use
[`PasswordSignInFields`](src/password-sign-in-fields.tsx) for email and current-password entry. Callers keep their
field IDs, autocomplete conditions, focus targets, read-only or disabled state and validation messages. The
route still chooses allowed methods, submits authentication and owns the current attempt and continuation.

## Leaving an in-progress task

[`src/auth-departure-dialog.tsx`](src/auth-departure-dialog.tsx) presents the Stay or Leave decision for sign-in, sign-up, recovery, step-up,
consent, account rename and deletion, organization creation and deletion, and operated session opening.
Stay receives initial focus. Escape has the same effect as Stay. Long copy wraps and scrolls inside the prompt
on a short viewport. Each journey supplies its warning, focus destination and decision callbacks. Leaving
retires local work according to that journey's rules. A possibly sent request can still finish.

The [Sign-in Page departure choice](src/stories/account/sign-in/sign-in-entry.stories.tsx) mounts the real
sign-in page with synthetic signed-out advice. [`tests/shadcn-pages.test.ts`](tests/shadcn-pages.test.ts) exercises the served sign-in and
password recovery pages at phone and desktop widths with fake native responses. The mounted departure tests
cover credential drafts, exact continuation, unknown results and late completion separately.

Automated account creation, operator transfer and organization membership use the same native departure dialog.
Creation and transfer share the router adapter that validates the current caller before blocking, checks for remaining
work and delegates retirement to the route. Membership supplies one pending decision for route changes and local
roster actions. Security uses the same title, description and action layout in its in-tree modal. It releases inert
state and the scroll lock synchronously on pagehide. Each page provides its own focus destination.

The [Create Operated Actor departure choice](src/stories/account/managed-accounts/create-operated-actor.stories.tsx)
uses the mounted route with synthetic advice. The existing Security Departure story uses the mounted Security view.
The four departure suites cover native cancel, exact focus return, authority replacement and local roster settlement.

## Retry a route or return to a cached document

Retry reads the current route again. It never repeats an earlier action. Missing pages keep
browser-document 404 classification and fixed `/login` and `/security` exits. The root provider retires callbacks on
pagehide, history changes and unmount. Cached return enables explicit Retry with generic copy, no
automatic read or reset. Retired completions cannot reset or focus. Successful rendering removes recovery UI and render failure reports in
the layout commit. Only the mounted boundary owns reset. Retry makes one router invalidation filtered to current match IDs.
The call includes the installed route chain’s loaders and their [native read bounds](work-bounds.md).
Existing deadlines apply. Retirement cancels no native work. Return and reset add zero I/O, polling or storage.

## Mounted operation lifetime

Current private advice and generic operation history are separate. Mounted history keeps the first unresolved
generic unknown plus the latest review/interruption, at most two records, until explicit dismissal. It contains no
private account/client/target/key/scopes/payload, and adds no persistence. Fresh documents invent no history.
Later acknowledgement, refusal, decline, actor/request replacement, inventory and current reads never settle the
earlier unknown. Dismissal hides text only: it cannot cancel or confirm work, remove a marker/fence, authorize resend
or remove an unresolved attempt's departure caution.

Distinguish unsent, staged/approved/applied, acknowledged/refused and possibly-sent unknown. Lost, malformed or
timeout mutation replies are uncertain effects, not editable failures. Supported native idempotent retry retains
the original exact actor/client/key/payload/scopes in its existing attempt/descriptor. Read Retry fetches current
advice only. Fresh work requires deliberate review and installed warning acknowledgement; no observation attributes
an earlier effect. Existing Stay/Leave and unload guards protect meaningful drafts and unresolved sends.

Adopt a validated native acknowledgement while its original callback and descriptor are current, before an
independent final session read. If that read fails, signs out or replaces identity, keep the generic acknowledgement;
private created details and navigation still need unchanged before/after proof. Replies arriving after retirement
remain unknown. Retry, return and dismissal cannot reopen an acknowledged invocation or clear replacement markers
or drafts. An older completion cannot consume a newer descriptor.

Pagehide and authority replacement synchronously clear private DOM, including detached inputs, and retire callbacks.
Cached return retains only generic history until current advice and deliberate review. Late callbacks cannot restore
identity, focus, reset or navigation. Exact continuation operation/target/key/return destination must match before
and after observation; account equality alone is insufficient. Retained private retry operands use only the existing
supported descriptor/attempt lifetime; generic history cannot reconstruct them. Language changes use the mounted
[language chooser](development.md#development) without navigation or command replacement. Focus, dismissal and history add
zero I/O. For advice, preflight and readback see [request counts](work-bounds.md).

## Operation keys and private state

The canonical writer stores `{signature,key}`, where `signature` is JSON for `[actor,operation]` and the 16-byte
generated key is 32 lowercase hexadecimal characters. Actor and delete-target IDs keep their existing 4,096-code-unit
admission bound; organization handles keep the normalized 3–64 ASCII-character contract. The native workflow accepts
opaque operation keys from 1 to 128 code units, so restoration also admits older nonempty keys through 128 without
requiring the generated 32-character spelling. For deletion, an empty-operand envelope contributes 72 code units;
each of the two maximum IDs contributes at most seven after nested JSON string escaping (six inner escaped code units
plus the outer signature-string backslash), and a retained key contributes at most six per code unit. The exact cap
is `72 + 7 × (4,096 + 4,096) + 6 × 128 = 58,184`. The organization envelope with its 64-character handle is
`139 + 7 × 4,096 + 6 × 128 = 29,579`, so deletion sets the shared limit. Both generic storage readers check this raw
UTF-16 length before JSON parsing. A malformed, oversized or unsupported record is unresolved, preserved exactly,
and cannot fall through to a new key or command. A valid retained descriptor keeps its exact key; storage absence or
actual browser-storage unavailability follows the existing mounted memory fallback.

## Private review reads

Private reads keep one five-second deadline through headers, body and BFF delivery, caller cancellation,
unavailable/Retry, independent inventory availability and generation-based retirement. They never retry writes.

`private-auth-json.ts` counts bytes before retaining chunks, then performs fatal UTF-8 decoding and JSON parsing.
It rejects announced excess, checks dishonest/missing lengths and cancels excess/abort without awaiting cleanup.
Errors disclose no body excerpts. The identity allowance is derived from the native DTO: a 36-byte lowercase UUID,
254 UTF-16 email code units (252 worst-case six-byte JSON escapes plus `@` and `.`), and 28 bytes of fixed JSON syntax,
for 1,578 bytes. It uses the installed `privateAuthRead` signal and five-second whole-call deadline, with no nested
timer or retry. Sign-in keeps its native 16,384-byte allowance, five-second full-call bound and request count: zero
extra requests.

Selected Security inventory and `/session` share trusted `AUTH_SECURITY_SCOPE_CONFIGURATION` and the
existing five-second whole-call signal.

The human management proof reader applies the [native session budget](../../services/auth/private-reads.md#count-the-serialized-response) before decoding and parsing. `C` comes only from the mounted native `siteActions` union, including protocol scopes. The
reader keeps one native GET and the existing five-second lifetime, with no retry, discovery or command. Its complete
proof remains advice. Require the exact client, ordered profile scopes, actor, [interactive methods](../../packages/auth-contract/src/sign-in-response-bounds.ts) and ten-minute
freshness before explicit review. Native approval still decides authority.
Unavailable, invalid or retired advice cannot approve or advance an old return.

The public `@rezics/auth-contract` exports are `securityResponseLimits`, `securityScopeLimit(siteActions?)`,
`securityJsonStringBytes(units)` and `securityResponseByteBudgets(scopeLimit, selectedLimit=20)`. The required,
nonsecret `AUTH_SECURITY_SCOPE_CONFIGURATION` Worker binding is `catalogue:<C>`, where deployment derives
`C=securityScopeLimit(siteActions.keys())` from the same Access `siteActions` map passed to native Auth. Only an
explicit `native-no-catalogue` value selects the native 1,000-scope fallback; a missing, malformed or overflowing
configuration makes dependent reads unavailable. Local `pages` launch derives this value from its actual mounted
Kernel and Access composition. Production deployment supplies it from its own mounted composition, never from the
Web client's requested scopes.

`/clients` and `/consents` each retain one native page read of 20 selected rows. Their BFF admits bytes with
`securityResponseByteBudgets(C, 20).clients` or `.consents` through `readJsonBounded` before UTF-8 decoding and JSON
parsing. The existing `privateAuthRead` five-second deadline reaches the issuer fetch and body reader through the
same BFF request signal; there is no second timer or extra native call. Overflow, malformed input, missing
configuration, a stalled body and retirement are unavailable. 401 remains signed-out, 403 denied, and 400 with a
cursor indicates expiry. Exact cursor forwarding and browser history still commit only after an admitted replacement.

## Fixed and configured response budgets

`securityFixedResponseByteBudgets` exposes the native `securityPage`, `passkeys` and
`registrationPage` allowances without C. The production `/security-page`, both `/passkeys` readers and both
`/registration-page` readers (registration advice and password-change limits) use those allowances through
`readJsonBounded` with the BFF request signal through body consumption. This keeps legal escaped maxima while
rejecting overflow before parsing. `/clients` and `/consents` retain their selected-page budgets from trusted C.

`/session` receives `securityResponseByteBudgets(C).session` through `readJsonBounded` before UTF-8 decoding and JSON
parsing. It retains one native `GET /session` per user read, forwards the original cookie only to the configured
issuer and adds no metadata request, SQL read, retry or command. The [shared formula](../../packages/auth-contract/src/security-response-bounds.ts) includes the largest supported method sequence, escaped strings and integer widths. The reader validates only consumed account/client identifiers and scopes against
`securityResponseLimits.id`, `securityResponseLimits.scope` and C; native proof fields remain native authority. The
same `privateAuthRead` signal bounds issuer headers and body consumption. Missing or malformed trusted configuration,
overflow, a stalled read or retirement remains failure; native 401 remains signed-out.

Together, `/clients`, `/consents`, `/session`, `/security-page`, both `/passkeys` readers and both
`/registration-page` readers are bounded before parsing; public consent approval is separate. The fixed endpoints
use native C-independent budgets, while inventory and session retain the same trusted C composition. Sign-in keeps
its native 16,384-byte allowance and five-second full-call bound with zero extra requests.
