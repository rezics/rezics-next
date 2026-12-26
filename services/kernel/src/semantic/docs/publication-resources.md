# CPU, ingress, digests and process memory

[Kernel Semantic](../README.md) · [Definition publication](../definition-publication-contract.md)

## Resource ownership

Core/Performance configure K beside `ADMISSION_LIMITS`, with `1 <= K <= permits` and K below processor count.
No literal production K is selected here. Fixed threads initialize once per process and are reused. Every job
holds its original admission permit. CPU waiters are at most permits minus K, visible within existing admission
running/waiting accounting, with no independent request/CPU queue or permit reacquisition. Existing overload is
503 beyond admitted capacity. Existing normal 8/reserved 2/queue 32 getters alone do not implement this sub-lane.

After EVERY transition, active plus retired threads must be at most K; idle ready threads also occupy their slots.
Deadline/abort/error retires and terminates the thread. Its slot and input-byte reservation stay occupied until
actual exit/termination completion has been observed. No replacement timer. Unobserved exit beyond an
owner-approved cleanup bound makes the process NOTREADY and leaves the slot retired. Late results have authority
only for the slot's still-live job identity. Shutdown stops intake, terminates/awaits every thread, reaches zero
jobs/threads/retained input reservations, and only then closes the pool. A close event, Promise.race, unref or
late-result check alone is not physical thread/heap reclamation evidence.

Bun ignores Worker resourceLimits; no runtime heap cap is claimed. Transfer one
owned wire buffer, never a structured clone of a parsed graph. Result is verdict, digests and at most 64 errors.
Charge actual ingress assembly, parent byte scans and allocations; transfer adds zero full-body copy.
Per-node JS parsing/traversal belongs in the job. Parse once.

The current adopted ingress declaration is `RELEASE_LIMITS.bytes + 65,536 = 4,259,840` wire bytes, independently
of the unchanged 4,194,304 canonical-release-byte cap. Send compact JSON: key ordering does not affect compact
length; the `{release: ...}` envelope adds 12 bytes. Whitespace/escape-inflated spellings count against wire
bytes. Content-Length over cap refuses before reading; streaming excess cancels and returns 413
`content_too_large`, with no receipt/key/effect or extra Access/receipt/rate-limiter call. Diagnostics disclose
sizes and codes only. Include the actual [ingress](../../http/body.ts), application and Definitions route in
the proof. For JSON, parse once. For raw mode, `detail['x-body-mode']='raw'` must skip request-path
decoding, parsing and body schema checking and expose owned bytes with a wire count. Verify raw handling
with non-JSON input. Publication must move parsing, validation, canonicalization and both digests into
the same bounded job. Registering raw mode alone does not remove the parent parse. Do not detach a buffer still owned by ingress or infer
mutable-buffer transfer ownership before delivered-code review. Both modes retain wire/reservation bounds;
pre-admission bodies consume ingress reservations independently of original request permits.

### Digest context and whole-process memory

The main thread derives exactly `{operation,client_id,requested_by}` from the mounted route and verified Actor.
Both identity fields are null for anonymous. Never use body principals, headers or arbitrary raw data as identity.
This small canonical context is data, never permission. No Actor/Access/T/client/authorization crosses the boundary.
No context is returned, logged or persisted. Discard parent references after transfer and job context after completion,
cancellation or retirement; late results must not echo it.

`http/request.ts` currently owns one `requestDigest(operation,actor,body)` implementation. The future shared
extractor must split ONE pure core over context/body and use it from BOTH that wrapper and the job, keeping
all real consumers/imports/tests byte-compatible. This SPEC exports no core/signature. The existing canonical
envelope sorts `body`, `client_id`, `operation`, `requested_by`. Incremental hashing feeds `{"body":`, canonical
BODY bytes, then the comma-prefixed canonical client/operation/requested-by members and `}` in that order.
BODY here is `{params:{},body:{release}}`, not the release alone. This preserves the receipt digest domain exactly;
never hash raw-wire spelling or invent a context-first domain. Release SHA-256 remains its separate JCS domain.
Anonymous idempotency-key restrictions and the receipt-key codec remain unchanged.

For this route, mounted `operationId` is `definitions.publish` (19 ASCII bytes). Actual Auth `text` in
`services/auth/src/service.ts` and verified claims in `access/authenticate.ts` limit client id to 1,024 UTF-16
units. Existing Auth `registerClient` accepts these units without a repertoire restriction, including controls.
The worst allowed JSON string content is six UTF-8 bytes per unit (for example an escaped control); do not assume
1,024 bytes. `requestedByPattern` fixes `urn:rezics:request:` (19 bytes), two 36-byte UUIDs and one colon:
92 bytes; requested_by is otherwise null.

C counts the complete receipt-envelope overhead around canonical BODY: JCS byte length of
`{body:null,...context}` minus the JCS byte length of `null`. Empty client/requested strings with the mounted
operation cost 76 bytes by this accounting; anonymous null identities cost 80. Thus
`C_max = 76 + 6*1024 + 92 = 6,312` bytes, also covering ordinary accounts. The standalone canonical
`{operation,client_id,requested_by}` object still has maximum length 6,304 bytes. Its earlier use as C omitted
the eight-byte `{"body":` prefix from both charged terms. Charge those eight bytes exactly once in C, never
again in I, B or c. Canonical BODY retains the normalized `{params:{},body:{release}}` shape and is accounted
separately from this envelope overhead.

The existing pure size witness asserts this arithmetic; it proves neither native Actor/consent issuance,
transfer nor admission. The required native maximum-context case uses existing `registerClient` plus the
existing resolved delegated-token path: create a native delegation assignment, take its requestedBy value,
and request an Auth token for the assigned actor with that requested_by, then authenticate it normally.
It needs no new issuance API or fabricated Actor. Actual native maximum admission remains REQUIRED.

Never concatenate context and body into a second full buffer in the parent. Transfer the owned body ArrayBuffer
with a transfer list, detaching every parent view; send context separately as small bounded canonical data.
The actual ingress producer must settle transfer/release ownership; a borrowed accessor alone is insufficient.
REQUIRED native maximum-wire-body plus maximum-context admission, detached parent bytes/no retained parent
reference, and disposal/late-result-no-context-echo schedules. Hash equality against the existing wrapper must
cover real account, delegated and anonymous requests; changing either client_id or requested_by must change
its digest/conflict, while whitespace and escape variants remain JCS-equivalent. Future extractor scope includes
`http/request.ts`, its actual consumers/tests and Accounts review. No copied digest implementation in test support.

With idle JOB heap H0 bytes, working-set amplification c bytes/byte EXCLUDING the transferred input, and actual
ingress reservation I, the whole publication/ingress process bound is
`I + K*(H0 + c*B_wire_max + C_max) + bounded result bytes`, plus separate runtime-read cache storage.
Here `B_wire_max = 4,259,840`, `C_max = 6,312`, and
`I = (permits+queue)*1,048,576 + 2*4,259,840 = 50,462,720 bytes` (40 MiB plus two largest bodies).
Ingress keeps its reservation UNTIL THE REQUEST ENDS, including while its buffer is transferred to the job;
the input is already in I. Do not add another K*B or permits*B term. Count actual ingress assembly/framing
buffers under I, context and message overhead separately, active AND retired allocations until disposal, and
result allocations until consumed. This formula grants neither a new buffer allowance nor a pool size.

Measure H0 and c from JOB heap after forced GC following parse/validation at all three changed-input sizes,
excluding transferred input bytes. Record runtime/host/load and fit/qualify c; whole-process RSS is insufficient.
Transient parse/checker/JIT/message allocations, framing and retained successful result serialization for the
existing DB insertion need precise native measurement/binding. A verdict plus digests alone cannot insert a
release body: no parent graph clone/reparse/JSONB serialization may hide as free. REQUIRED Semantic/Core bounded
successful-result/DB binding and Performance byte review; no invented result DTO is selected here. Performance
sets memory budget and K after those measurements and the idle-host A_max/max-body native margin observation.
No literal K/c/cleanup duration or production pool is shipped before that evidence. Bun resourceLimits provides
no heap cap, and post-GC slope is not a physical reclamation or peak allocation proof.

[Runtime reads](../definition-release-read.ts) use recency limits of 16 releases, 64 extensions and
16 composed bodies. A count limit supplies no byte limit. For any canonical-byte reuse during preparation
require the digest **and pool**, at most eight entries and 8 MiB, with oldest insertion evicted until both
limits hold. Exclude pending promises, composed entries and arbitrary pattern proofs. Charge retained
parsed graphs at c times bytes. Cold misses need current-policy and digest verification. Publication keeps
no body cache. Verify residency and eviction at 1E, 8E and 64E, including allocation and reuse.
