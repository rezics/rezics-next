# Refresh the API client and published schemas

Use the official generator for a changed [HTTP contract](http.md). The receiving checkout publishes a
complete verified declaration tree from the admitted source.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Generate from the repository root

After an HTTP contract change, run
`bun run --cwd services/kernel typecheck --generate-only --emit-client --emit-openapi`
from the repository root. This [generation pass](../scripts/README.md#typecheck-phases) produces the SDK,
OpenAPI and action manifest from the same source and disposable database.

`--generate-only` requires `--emit-client`. It compiles the production API roots and constructs
the contract. It omits full workspace typing of `src`, `test` and `scripts`. For both the full
workspace compiler and generation, drop `--generate-only`. OpenAPI writes `contracts/openapi.json`
and `contracts/actions.json`. Add `--emit-schema=core,library` for just those schema outputs.
The [compiler placement contract](../../../docs/development/compiler-check-placement.md) governs
the admitted host, prepared source, diagnostics and return of generated files.

## Client declaration output placement

`typecheck --emit-client` declares `KERNEL_CLIENT_OUTPUT` from
[`scripts/check-output-tree.ts`](../../../scripts/check-output-tree.ts): the closed `kernel-client-v1` profile owns exactly
`packages/client/src/kernel`. Combined `--emit-schema=library,search` declares each selected existing module schema
file from the same migrated compiler database; `core` selects the core schema. The official generator
runs once after physical admission, migration validation and prepared-source custody; compiler/database placement and
exit codes retain the compiler contract. `reylo/.cache` entries are never returned. External `REYLO_CONFIG` stays unsupported.

Emit source-checked declarations before the compiler and construct checks so tests can
consume refreshed client types. All selected checks must pass before publication. The generated closure includes modules
referenced by the public client entrypoint as well as mounted routes. The declaration compiler inherits the prepared
SQL analysis environment, including its Reylo project when the database URL is intentionally removed.

### Preserve native types

Publish the complete declarations for mounted operations and the public entry point together.
Keep generated public aliases tied to native callables.

Declare the client's public Access, Bounds, Money, Operations, Progress and Search Text package
dependencies in the architecture map. The architecture check verifies that graph. Preserve the
contract identities when updating public aliases. Use the mounted callable once it provides the
complete operation. For example, reviewed Person changes use guarded native read and merge operands,
a `202` merge admission (`operation.id`) and an operation status read. Callers retain that ID and
read the completed operation before checking publication. Public helper types derive from those mounted callables.
Grouped release match evidence is optional because the native grouped reader omits it; ordinary catalogue evidence
retains its explicit state. Publication fixtures cover installed public entry points and
retained operational engine-request accounting.
Publication fixture assertions use native retained-candidate discriminants and current candidate ranks for adoption,
complete native references, and fetch callables with their connection API. The command-capture adapter preserves
the supplied port type so review commands remain available to the existing native journeys. Archive result readback
retains each confirmed choice across later edits; private-entry callers retain native authorization and idempotency
headers through the generated command signatures. Watch removal retains the same native credentials, and bodyless
Library export creation sends credentials and its original key as request options.
Native basis composition retains the original SQL query identities used by its bound and
projection maps. Static Source costs re-export the canonical leaf declaration, and ordinal SQL initializes before
runtime dependencies can request its bound during module assembly.

Account client exports project mounted route types and add no parallel producer for account profile, avatar,
managed-account navigation or unread data.

## Output limits

The [output profile](../../../scripts/check-output-tree.ts) owns the transport limits.

The profile admits 2,048 regular members, 64 MiB decoded total, 8 MiB per member, 16 relative path components and
1024 UTF-8 path bytes. Paths must be normalized NFC, collision-free under case folding, and free of traversal,
backslashes, control characters and ambiguous trailing dots/spaces. Links, multiple hard links and special files,
including symlink ancestors at capture, staging or destination, refuse the whole result. Empty directories are not
members. Capture enumerates at most `1 + 2048 * 16` directories.

The deterministic uncompressed version 1 format is a 21-byte magic line, a JSON header line of at most 1024 bytes,
at most 2,048 ordered JSON member lines of at most `6 * 1024 + 160 = 6304` bytes each, then the exact raw member bytes.
Line bounds include newlines. Thus the complete manifest is at most 12,911,616 bytes and the complete transport at
most 80,020,501 bytes. Count/encoded bounds precede catalogue parsing and content allocation; each member's size,
SHA-256, aggregate size and the ordered catalogue SHA-256 must agree. Unknown versions/profiles refuse explicitly;
there is no general archive extractor or arbitrary profile registration.

For historical comparison, the service README at `e26bb4fbe7fde` reported a 543-member
declaration tree under the prior 1,024-member profile with 32 MiB total and 2 MiB per member.
The current profile above supersedes those limits.

## Verify the returned files

The real transport file is `.temp/check-output-tree/kernel-client-v1.bin`. The ordinary `returns: string[]` API and
schema 1 artifact/physical return manifests remain compatible, with their unchanged 64-file, 256-MiB and path bounds.
`stack-run`, `remote-check` and `check-run` additionally accept `--output-tree kernel-client-v1`, which selects that
exact transport declaration before admission. Frozen original invocations must declare the profile while freezing
source. Nested official emitters using an ordinary physical artifact envelope reserve the same named transport before
upload; the artifact envelope and bundle both pass normal inventory/hash validation. Combined emissions capture the
schema alongside the bundle. A legacy artifact receiver only replays a bundle after the physical receiver has already
published it, checking the retained publication receipt and every current member.

`withKernelClientOutput` recognizes the actual confined process and reads its fixed host prepared-input receipt;
`encodeOutputTree` binds host/run/source, profile/root and the full ordered catalogue. `currentCheckSourceManifest`
uses check-run's existing exact source fingerprint/catalogue for direct placement, excluding only declared outputs
and the profile's fixed staging area. The physical return receiver supplies `OutputTreeAuthority` from its own native
receipt, prepared-source evidence and authenticated transport SHA-256. A bundle's claimed identity cannot supply this
authority. `receiveOutputTrees` verifies all inventory and bytes, then `restoreOutputTree` publishes; original check-run
terminal receiving and reconciliation repeat these checks against their frozen source and original physical result.
`parseArtifactManifest(bytes, physicalRunId)` is the shared bounded schema 1 parser for ordinary and nested envelopes;
old ordinary manifests may omit declarations/hashes, while a nested tree requires a complete declared, hashed catalogue.
A source change, mixed source/attempt/profile, missing/incomplete bundle or nonzero command cannot publish or allow a
successful downstream client/Web compiler continuation. Failed commands retain their native status and may return
ordinary diagnostic artifacts. A zero-member replacement requires successful official completion and an authenticated
complete empty bundle; a missing bundle never requests deletion.

## Publish or recover a declaration tree

Publication stages validated bytes under the fixed owned sibling `packages/client/src/.kernel-output-tree` and takes
an exclusive process-identity lock. It durably journals the exact source/run/bundle authority before staging, fsyncs
files/directories, renames the prior owned tree to `backup`, then the candidate to `kernel`. Only this owned tree is
replaced; obsolete members disappear and unrelated siblings remain intact. A successful publication receipt precedes
backup cleanup. Validation failures leave the prior tree intact. An interruption between renames retains the prior
backup; only receiving the same authenticated terminal result may recover it, finish publication and clean up. A
published candidate is revalidated before completing interrupted cleanup. A live owner or a different interrupted
result refuses concurrent receiving. Missing/malformed lock custody fails closed. Repeating the same terminal result
checks the receipt and entire current catalogue without replacing it. The original foreground command, cancellation,
parent-group closure, receiving fence and cleanup retain their existing lifetime; this profile adds no retry/launcher.

## Check declaration freshness

Realm presentation schemas and the Search scope work ledger initialize in dependency-free native leaves.
Their existing entry points re-export the same definitions, preserving readers, media validation and work ceilings
while avoiding the cold-import errors exposed by the original native tests.

Declaration freshness tests prepare the official complete SQL fixture before the timed declaration assertions, then
use a fresh declaration cache and an incremental emit. Both must equal the committed public closure. The declaration
timeout and the file lane's setup and wall bounds remain unchanged. Generator fixtures use relative workspace paths
and enter the migrated Kernel lane through `test/client-generator.test.ts`; route inventory lists each distinct mounted
method/path exactly once.

Publication retains the native memoized schema factories and derives public types from their schema return values.
Literal tuple and nullable-response repairs belong inside those factories; integration retains current typed fixtures
and native work dimensions rather than replacing them with earlier transport casts or estimates.
Work ledgers use named classes behind their existing constructor factories so declaration emission retains private
state without exposing anonymous class types. AniList review and page responses retain the native counted-vote
observation, including distinct absent, counted and clear states; the native import test asserts counted and clear
readback instead of the retired nullable vote projection.
