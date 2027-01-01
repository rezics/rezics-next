# Private moderation reader lifetime

Reports, Appeals, Decision and Reporter Status capture the original QueryClient and exact successful session Query
before calling their existing server reader. Each server boundary prepares its Request once. The authorization used
for its bounded native reads also supplies the prepared subject and a SHA-256 fingerprint of the prepared CSRF token.
The fingerprint has distinct null and token domains. No bearer, raw CSRF, decoded token or expected browser identity
is transported as provenance. A follow-up carrying `X-Moderation-Visit` compares the previous prepared origin and
the exact read scope by digest before accessing native data. A mismatch conceals the resource. That comparison
can only narrow access. The native service still authorizes each read, and the browser still checks the original
visit after it finishes. Low-level injected read and presenter APIs remain separate from production admission.

Decision selects one exact composed native read and never hydrates a post or thread or rereads the decision to compose
the page. The installed generated client exposes closed `viewer.appeal` and `targetContext` variants. The producer's
final source observation is its opaque session response header. `bindDecisionSource` hashes that header without
decoding it or sending it to the browser; missing observation withholds the production read. Prepared subject/CSRF
origin and current browser admission remain independent requirements. Older injected tests may provide an explicit
source tuple; production does not construct one. A changed source fingerprint retires the entire visit and requires
an explicit fresh read of the same decision ID. Current context and the retained receipt render independently, and
native permitted advice plus current browser command admission controls the appeal form.

A healthy authenticated initial null-CSRF observation may read when its subject and distinguished null fingerprint
match that actual origin. This replaces the old initial missing-CSRF denial oracles. Unknown, preparing, anonymous,
missing origin, mismatched origin, native refusal and platform closure cannot disclose private evidence. Native
commands still require the existing current token and capability checks. Read admission grants no command authority.

The local cache source observes every external success, including equal data and equal null, error, explicit setState,
removal, recreation and observed hidden away/back transition. Observer, fetch and ordinary rerender notifications do
not retire an otherwise healthy owner. The original exact Query, session tuple and source revision remain checked
before queued effects and after awaits. No raw response root certifies ownership of structurally shared cache data.

The serializable binding carries non-secret comparison evidence and immutable scope identity, not authentication
authority. A same-cache handoff retains its original capture and abort signal. An independent server-to-browser transfer
captures its own known browser observation before comparing both the original expected fingerprint and actual origin.
This cannot establish unobserved credential history between separate caches. A browser-produced read cannot move to
another provider and borrow its observation. An old mounted owner cannot adopt a successor's provider or cleanup.
The local handoff registry correlates the immutable receipt through default cache structural sharing. Its entry holds
the original observation and signal, is claimed by one mounted owner, and is released on abort or retirement. Neither
its correlation ID nor a copied response object authorizes a read without the actual-origin comparison.
An independently transferred server receipt also retains its first browser observation across copied metadata and
remounts in that cache. Weak receipt retention preserves its retirement while the receipt is live; finalization removes
the correlation entry when that observation is collected. No strong retired-page history or history scan is introduced.

Each mounted owner checks its original input, provider, navigation, abort and connection. Retirement is monotonic and
hides obsolete evidence; pending effects and late success, failure and finally callbacks cannot change a successor.
Synchronous StrictMode reconnect may reconnect the same owner. Disconnection immediately fences queued effects and
marks the read unavailable to another mount; final unmount retires after that synchronous replay opportunity.

Recovery is explicit and bounded. A healthy unavailable reader may perform one fresh read with its original scope and
observation. Decision's explicit recovery after retirement creates a new preparation and new owner. A preparation
outage has no actual origin: recovery UI can belong to an observation without tagging private data with that browser's
expected identity. There is no automatic retry, refetch loop, extra session/native identity read or page expansion.

Reporter Status can check the current outcome while a report is pending. Once it closes, the reported item can
still change availability. Keep that optional check with the item. Both use the same original reader, hide the
prior submission while loading and recover unavailable reads separately. A [confirmed withdrawal](README.md#own-reporter-inventory)
that still appears pending follows the same receipt for up to three visible checks.

Reports retain individual and sequential bulk controllers, loaded-only maximum 20, immutable payloads/keys and confirmed
receipts. Appeals passes its original-current command callback to AppealResolution before freeze/retry/send/settlement.
After generated appeal advice arrives, Decision retains its immutable uncertain appeal retry and draft through current
transient recovery. Reporter Status copies only the original reader's own report reference and checks its original
connection at copy and settlement. Definitive refusals require fresh reads. Retirement never turns known native
success into uncertainty.

Decision's appeal form registers composition with the shared authoring departure owner, including standalone
presenters. The form is offered only when the selected native decision supplies `viewer.appeal` advice in the
`permitted` state and current browser command admission succeeds. Nonempty changed statements and immutable sending
or uncertain commands require its accessible Stay/Leave decision.
Stay preserves the exact decision ID, statement, idempotency key and captured CSRF request header through uncertain
retry. Each attempt prepares the native Authorization credential from the same admitted session and the native command
repeats authorization. Command acknowledgement and its separate current decision readback remain distinct; a read
never confirms a lost command. Acknowledged writing releases command protection while later edits remain protected.
An explicit refresh and command readback are independent, and a different native source observation retires reasons,
context, links, advice, draft, command/readback state and delayed focus. Confirmed Leave synchronously retires the
original private reader and fences pending callbacks. Existing origin, session, cache and query admission remain
authoritative; standalone injected fixtures acquire no production authority.
Decision: confirmed draft discard forgets only local writing and retry recovery, keeps the current reader, and never
claims to cancel or undo a native request.

### Decision consumer cost

- Touches: one selected composed decision GET plus existing session preparation; after publication, one explicit appeal
  POST and [scoped readback](README.md#affected-author-decision-receipt). Native `permitted` advice and
  current browser command admission enable the form. The native command repeats authorization.
- Bound: the exact decision ID only. Web performs no target hydration, queue scan, human review polling, persistent private draft,
  or accumulated receipt history. It retains one response, draft, intent and readback for one visit.
- Growth: the producer schema currently declares no `maxLength` or byte cap for read-side decision statements,
  appeal resolution statements, or target titles. Appeal submission is capped at 2,000 characters and takedown
  reason writes at 1,024. Consumer checks vary supplied text/context and unrelated fixture history without enumerating
  it. These schema limits do not cap nested native work or total response bytes; Content/controller owns physical
  growth evidence.

Moderator resolution forms share one queue departure decision for nonempty local statements and pending or uncertain
commands. Stay retains exact input and the frozen outcome, payload and key; Leave retires every original intent and
the admitted page before navigation resumes. Validated resolution receipts release protection immediately without a
parent read; persisted outcomes and untouched forms need no decision. Session or admission retirement remains immediate.
Decision: Appeals departure identity includes pathname, tab, thread, post and cursor; unrelated Reports selection metadata preserves the admitted queue and local resolution forms.

Native limits remain 20 Reports/Appeals plus existing distinct-target/revision/author/media enrichment. Subscriptions
are fixed per cache/owner and rendering is O(returned evidence); no history or per-row identity scan is added.

The connected campaign uses actual prepared Request/native-client/server-function seams and mounted QueryClients.
Serialization and createRoot coverage are not hydrateRoot first-paint proof. Private first-render producer/SSR and
unobserved cross-cache credential history remain unresolved; this change retains the existing server presentation
boundary and makes no new SSR authority claim. Shared session, query, producer, command and native proof roots remain
read-only. Canonical story IDs and standalone presenters remain; SessionRetirement is an honest separate presenter
fixture, not fabricated production provenance.

The frozen Goal acceptance, native, browser, SSR/hydration, Storybook and physical-growth checks remain deferred to
controller integration. This consumer change does not claim native outcomes, rendered matrix coverage, hydration proof
or nested-work cost bounds. Historical typing evidence in the Reports lifetime document belongs only to that earlier implementation.

The current source typing receipt on 2026-11-02 is `bun run --cwd apps/web typecheck`, run locally from the assigned
worktree root in foreground terminal session 53075. Its existing generation and route-generation prerequisites
completed, followed by `No type errors in 1,546 files [1013.65ms]`, with terminal exit 0. Earlier foreground runs
also passed before the final ownership fixes. This historical receipt does not cover the current consumer changes.
