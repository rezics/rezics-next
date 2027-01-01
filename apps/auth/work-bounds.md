# Count account page requests

[Auth pages](README.md)

Count entry, deliberate actions, review and return separately. Each task guide describes its own full-call limits. Consult the [issuer cost table](../../services/auth/cost-contract.md) for work behind each request.

## Cost

Static frames make no service calls. Development forwarding streams without buffering: one Auth request per
forwarded request. Auth pages make no kernel calls. Sign-in reads `POST /signin/page` once on entry/BFCache return
or explicit Retry/Review and again before continuing as a displayed account. A browser with a
current or retained login also reads `POST /signin/accounts` on chooser entry. Selecting, adding
or signing out a saved login sends one command there and returns to review. A review never retries authentication. Password sign-in adds one
`POST /signin` and navigation. A primary passkey ceremony uses two Auth requests and navigation.
Add one `POST /signin/authenticator` per submitted factor and the [installation calls](security.md#account-protection) when required.
Recovery and step-up each make one Auth request per submit. Passkey sign-up sends one each to `/signup/passkey/start`, `options` and `finish`. Standard sign-up makes one browser
`POST /signup` and one browser `POST /signin`.

## Account home

- **Touches:** one same-origin `POST /account-identity` on entry, explicit Retry or BFCache return; one five-second deadline through body validation, even if transport ignores abort
- At most one indexed alert lookup and one optional governor discovery share that request. No event list or mutation runs.
- **Growth check:** [`tests/account-home.test.tsx`](tests/account-home.test.tsx): separate viewers and each explicit renewal own one independent read

## Passkey sign-in

- **Touches:** `POST /signin/passkey/options` and `POST /signin/passkey`; autofill and the button share one set of options
- **Bound:** 2 Auth requests and 0 kernel reads, whatever the number of passkeys the person has
- **Growth check:** `tests/passkeys-cost.test.ts`: a passkey sign-in makes two Auth requests however many passkeys the person has

## Passkey step-up

- **Touches:** the same two requests as a passkey sign-in
- **Bound:** 2 Auth requests and 0 kernel reads
- **Growth check:** `tests/passkeys-cost.test.ts`: a passkey step-up makes two Auth requests however many passkeys the person has

## Interrupted step-up review

- **Touches:** one bounded `POST /recovery/page` per review or Retry; an exact retained account or management continuation adds one bounded `GET /session`. Deliberate Continue repeats those same reads and uses the existing exact local return-marker transition before navigation.
- **Bound:** at most 1 recovery-page read and 1 exact session read per review attempt, 0 kernel reads, 0 authentication or account-command requests. A separate password confirmation uses 1 Auth request; a fresh passkey confirmation uses the existing 2.
- **Recovery:** current advice and exact continuation selectors determine whether Continue is offered. Unavailable, stale or replaced reads never restore former account detail or erase an unknown send.
- After a failed explicit Continue recheck, fresh authentication stays hidden until deliberate Retry obtains current advice.

## Passkey list

- **Touches:** native `GET /security-page`, with current viewer/advice, at most 64 sessions and 32 passkeys and explicit truncation; direct `GET /passkeys` reads up to 33 rows and reports truncation only when more than 32 exist.
- **Bound:** one bounded native Security read; 0 browser-to-kernel requests; missing/truncated rows do not establish causal enrollment settlement.

## Adding a passkey

- **Touches:** current admitted advice, `POST /passkeys/register/options`, one browser ceremony, `POST /passkeys/register`, then one bounded Security readback after acknowledgement.
- **Bound:** 2 Auth requests for registration plus 1 readback, with any required current-advice/preflight reads counted separately. No replay of the ceremony or registration POST.
- [Return coverage](tests/passkey-enrollment-return-cost.test.ts) checks that acknowledgement history and dismissal never replay registration. Current inventory alone cannot settle an unknown send.

## Removing a passkey

- **Touches:** current `GET /session`, then the existing exact-key `POST /passkeys/remove`; an interrupted reply can add one current `GET /security-page` with its native viewer, inventories and advice
- **Bound:** 2 Auth requests for dispatch and 0 kernel reads; one automatic recovery or each explicit read retry adds 1 native Security page read and 0 kernel reads
- [Dispatch counts](tests/passkeys-cost.test.ts) and [readback](test/security-reconciliation.test.ts) cover current identity, exact retry and lost replies.

## Operated session opening and return

- **Touches:** page entry reads one human `GET /session`; review reads the human session and makes one `POST /account-management/operators/opening-page`. Before confirmation is sent, the page repeats that bounded native point observation, the existing approval stage reads the current human session and makes one `POST /account-operations/approve`, then one `POST /operator-sessions/open` issues the session. The approval reference remains only in the request stack. Submitted return and each explicit current-session Retry make one `GET /session` through `readOpenedSession`.
- **Bound:** a complete opening uses at most 3 `GET /session` reads, 2 bounded opening-page observations, 1 approval request and 1 issuance request; finite reply receiving adds no native requests. Each command POST has one five-second allowance through headers/body; each unsent Retry repeats at most 1 human-session read and 1 opening-page observation. A submitted return or read Retry uses exactly 1 `GET /session` and 0 metadata, approval or issuance calls, with one five-second browser read allowance through body/BFF completion. Each ordinary focus validation adds at most 1 human-session read. There is no inventory scan, poll or automatic issuance replay. Required fresh sign-in remains the existing native step-up flow; each native opening-page service read retains its separate ten-second deadline.
- **Growth check:** [`tests/operator-session-opening-route.test.tsx`](tests/operator-session-opening-route.test.tsx) covers exact proof acknowledgement, narrow refusal mapping, bounded/malformed replies and late completion; [`tests/operator-opening-return-cost.test.ts`](tests/operator-opening-return-cost.test.ts) verifies one readback request and no approval or issuance; [`tests/operator-opening-return.test.tsx`](tests/operator-opening-return.test.tsx) verifies cached return, replacement cookies and zero replay after Retry.
