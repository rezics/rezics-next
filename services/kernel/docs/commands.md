# Configure write limits and replay commands

Use [Commands](../src/command/README.md) for execution and transaction ownership. These settings govern
write admission, permanent receipt keys and anonymous replay. [Command costs](command-costs.md) separate the
storage and authorization costs.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Write rate deployment configuration

Every kernel application installs the shared write rate stage after authentication and body validation,
before command effects. Set `KERNEL_WRITE_RATE_SECRET` to a private, stable random secret of at least
32 bytes (for example `openssl rand -base64 32`). Keep it identical across replicas; rotating it starts
new counter identities. Missing keys and unavailable counter storage refuse writes with 503 and
`Cache-Control: no-store`. Exhausted capacity returns 429 with a positive integer `Retry-After`.
Never log the key, bearer tokens or client IP addresses.

`KERNEL_WRITE_RATE_OVERRIDES` optionally contains strict partial budget JSON, for example
`{"anonymous":{"write":{"maximum":10,"seconds":60}}}`. Unknown classes, families or fields,
noninteger values, maximum outside 1–1000000, and seconds outside 1–86400 fail startup validation.
The default is the versioned `RATE_LIMIT_V1` catalogue. The development database setup writes new-account and member
write overrides of 100,000 commands per minute for local dataset imports, preserving explicit existing
overrides. Report and provider capacity have separate
family keys from ordinary writes. Imports and semantic batches spend the total command count once,
up to 100, before any command runs; a denied batch spends no units.

Anonymous attribution uses the socket peer. Behind a proxy, set `KERNEL_RATE_TRUSTED_PROXY_PEERS`
to comma-separated exact literal peer IPs and optionally `KERNEL_RATE_CLIENT_IP_HEADER` (default
`cf-connecting-ip`). Each trusted peer must replace that header with a single validated client IP.
Untrusted forwarding headers are ignored. Equivalent IPv6 spellings and addresses within one /64
share capacity; IPv4-mapped IPv6 shares its IPv4 identity. Missing attribution shares a conservative
unknown-peer identity. `startServer` supplies Bun's actual socket address, including for custom methods.

Account age and private tier come from the existing verified actor anchor read. Ordinary human and
automated accounts use new-account capacity for seven days, then member capacity. Trusted capacity
requires the private server-administered `trusted` tier; service capacity also requires an active
automated actor explicitly provisioned with the `service` tier. Public profiles, JWT claims, OAuth
clients and request JSON cannot set these facts. Historic unknown creation times start at migration
time. Creation time is immutable. Tier provisioning is private database administration; there is no
public tier upgrade API. Changing class does not change the counter key.

The consumed Access counter is one routed UNLOGGED table. A spend performs one atomic PK upsert
for at most one row, including batch100; it creates no receipt, WAL event or outbox item. Crash or
partition movement may reset windows. Requests do not sweep counters or start background workers.
The route-led expiry index supports a separately registered cleanup job restricted to one admitted
local route and at most 1000 expired rows per tick, with a 48-hour retention bound. Limiter admission
grants capacity only; normal Access and command receipt ordering still apply. Turnstile and front
controls remain independent.

## Receipt storage configuration

The HTTP server and worker require the same dedicated `KERNEL_RECEIPT_KEYS` ring: current
`version:base64url` entry first, one to four retained versions (0–255), each with at least
32 random bytes and no reuse of token-sealing key bytes. Trusted `createKernel` composition
passes `receiptKeys` explicitly. Missing keys fail startup; ephemeral token defaults never
supply permanent receipt keys. Normal and no-effect writers persist only current versioned
HMAC tokens. Central replay and every native completion reader accept original caller keys
through at most four retained tokens plus a pre-cutover raw lookup candidate. Checkout
count uses its exact two numbered outcomes. There is no production backfill or raw-writer
transition. Retiring a version requires re-keying all its receipts first. See the
[command configuration and retention rule](../src/command/docs/execution.md#receipt-storage-keys).
This does not complete the remaining shared-history erasure work.

## Anonymous command receipts

`src/command/command.ts` exports `CommandPrincipal`, `PrincipalCommandIdentity`, `PrincipalCommandReceipt`,
`PrincipalCommandOptions`, `CommandAttribution`, `ANONYMOUS_PRINCIPAL_ID`, `principalCommandIdentity(actor)`,
`normalizeCommandKey(principal, key)` and the additive `runCommand` principal overload. Construct identity only from
the verified request `Actor`: spread `principalCommandIdentity(actor)` into command options, place identity at
`options.principal`, and give `receipt` only `{ kind, key, digest }`. The separate basis contains `clientId` and
`requestedBy`, both null for anonymous. Existing account-only `actorAccountId` options still normalize to account
receipts, and account digest/client/requestedBy behavior stays compatible. Mixed identity forms are rejected.

The logical receipt key is `(principal_kind, principal_id, command_kind, idempotency_key)`; its physical primary key
starts with `partition_no`. Anonymous has kind `anonymous` and the nil UUID kind marker, never a fabricated account,
credential owner or trusted account bypass. Account principals cannot use that marker. Generated `actor_account_id`
columns preserve existing account read projections and return null for anonymous. Anonymous write bases have null
actor/client/requestedBy. The forward-only migration preserves existing account outcomes, digests, positions,
transactions and creation/recording timestamps. Receipt retention is unchanged.

Anonymous commands require a client-generated UUIDv4 possession key and trusted `CommandAuthorization`. Keys are
validated before checkout and normalized to lowercase. Nil, other UUID versions/variants, missing keys and arbitrary
strings fail; no server replacement is minted. `src/http/request.ts` exports
`idempotencyKeyOf(header, principal?)`, which keeps the existing structured-field string `Idempotency-Key` transport
and applies principal validation when supplied. Account keys retain the existing 1..255 text contract.

Every command attempt authorizes at fresh authoritative T before its receipt seek, including replay and conflicts.
Anonymous cannot use the account self-read replay exception. A holder of the same key and matching digest can replay
the stored outcome across requester/IP/cookie changes; a mismatched digest conflicts. Denial reveals no receipt and
commits no effect or position. Retry, fencing and atomic receipt/outbox/write-basis behavior use the existing executor.

### Bind the request and target

`src/http/request.ts` also exports `requestDigest(operation, actor, normalizedBody)` for either actor kind,
`anonymousRequestDigest(operation, { semantic, abuse? })`, and
`anonymousCommandTarget(routeKey, operation, key)`. The anonymous digest binds the operation and canonical semantic
JSON with fixed null anonymous client/requestedBy attribution; the executor binds it to the fixed anonymous receipt
principal. Supply every effect-relevant normalized field, including the report target,
reason and content, in `semantic`. Put already-verified Turnstile/CSRF and other request authentication/abuse evidence
in `abuse`; it is excluded from the digest. A fresh proof can retry the same semantic command. Proof verification,
Turnstile, CSRF and rate limits remain in front and never replace UUIDv4 possession or Access. Never pass raw request
JSON containing proof secrets as semantic input or publish keys/digests/proofs in incidental logs or events.

`anonymousCommandTarget` uses the existing stable deployment route key, operation and canonical UUIDv4 key to derive
a route and UUIDv8 target. Reuse that anchor across retries, including changed bodies, so the authoritative receipt can
return a conflict instead of relocating the command. No new environment variable or content-specific SQL is needed.

Owning routes must explicitly declare anonymous admission in their installed action catalogue and supply a real
`ResourceEligibility` from `createResourceAnonymousEligibility` through `Resource.eligibility` to
`accessCommandAuthorization`. Missing/forged evidence and unknown actions fail closed. Bad supplied bearer tokens
still fail authentication. PRIVATE report creation can be domain-eligible without making the report public.

### Check eligibility and storage cost

The installed Access evaluator and generic eligibility capability are exercised by
`test/access/anonymous-receipts.test.ts`, including successful execution/replay and denial after domain facts change.
The core receipt suite's trusted authorization fixtures separately prove executor ordering and atomicity. Owning
content commands and final conformance must still prove their actual domain eligibility and normalized request fields.

Per attempt, receipt access is one partition/principal/kind/key index seek, followed on a miss by one partition fence
and k bounded event/basis writes: fixed SQL count and O(k log R) index buffers, plus the owning bounded eligibility
callback and H container hops. No receipt-history scan or nil-account lookup is introduced.
`test/anonymous-receipts-growth.test.ts` uses the shared PostgreSQL plan/buffer harness at 1x/8x/64x with
512/4,096/32,768 unrelated receipts, outbox events and write bases in the same partition and anonymous namespace.
It holds one execute/replay/conflict sequence fixed, checks constant statements/rows and logarithmic shared-buffer
growth, and rejects receipt sequential scans. The trusted authorization fixture isolates core executor cost;
the owning eligibility callback and H-hop costs remain additional.
