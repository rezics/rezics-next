# Module ownership and the architecture check

Start with [the operation](services.md) and [the dependency rules](scale.md#modules-and-boundaries).
Use the [manifest](modules.json) to find the owner of a production file, then open the public entry
closest to the behavior. [Bindings by domain](bindings.md) explains where an application gets its
dependencies. For user-facing ownership start with [the area briefs](../areas/README.md).

Follow [bounded operations](scale.md#bounded-operations) across the whole call,
including work deferred to a producer. Use the [growth scenarios](scale.md#first-release-growth)
to compare a new service boundary with the existing local operation.

[Cross-device Library](library.md) separates portable resources, local bindings and execution.

## Changing a boundary

1. Register a production directory or a single entry point in `sourceRoots`. The
   [workspace scan](../../scripts/docs/source-checks.md#workspace-imports) also finds missing JS/TS
   source directories. Assign every covered file to one module after exclusions. Keep tests, stories,
   fixtures and workspace configuration separate.
   Platform owns Kernel foundation code without a product owner.
2. Look at the module's kind, public entries, registered capabilities and allowed dependencies.
   Route a new consumer through the defining public entry, including for type imports. If an
   implementation would have to import its caller, pass the required operation into the application
   and bind the implementation at composition.
   Use `compositionEntries` for exact source paths that only a composition root should import,
   such as a route registrar. The root still needs the dependency. Other callers use `publicEntries`.
   Keep helpers, SQL and wildcard patterns out of the composition list.
3. When moving an entry, update its importers, registration and path patterns in the same change.
   Keep SQL in the declaring adapter. Pure modules can accept a clock value or an ID as input.
   A consumer that only needs a contract should be able to load it without a database or network.
4. Remove resolved exceptions from [the baseline](boundary-baseline.json). Each entry records an
   owner, a reason and a particular existing violation. The baseline may only shrink. A resolved edge cannot return under an unused entry.

Use `bun run guide --path <source>` before moving exports. `directImports.missingExports` flags
names missing from relative TypeScript providers, even in tests, scripts and stories. For production
files, check `callersInProduction`, `callersOutsideProduction` and their `missingExports` too.
Before moving a tracked JSON, WebP, SVG or CSS file, look up its path even outside production roots.
Both groups list explicit relative imports in JS/TS, including loader queries such as `?url`.
Each group reads up to 128 caller files and 8 MiB. Use `--all` past four results.
If a group exceeds its limit, the guide flags that group and still reports the other one.
Review computed imports and untracked callers separately.

For Kernel source, the guide and publication review also report imported values read during
initialization, even when only the use changed. They read direct dependencies to identify literal
constants. When a Kernel module stops exporting only literal data, publication also follows its
relative imports back to unchanged Kernel callers. Only reads from the affected modules are
rechecked in those callers. Git reads are capped at 8 MiB per request. If a request or the native
parser is unavailable, use the captured-base comparison for a complete review.

After publication, [worktree closeout](../../CONTRIBUTING.md#worktree-lifecycle) compares added and
edited production sources with the previous Origin tip. It reports newly written imports of private
entries and forbidden dependencies, including type imports. Follow the source line with
`bun run guide --path <target>` for the owning contract. Advice uses the published source paths,
aliases and package exports, even when the primary checkout has local edits.
When `modules.json` withdraws an exact entry, closeout also rechecks unchanged production callers using
relative imports or exact workspace package exports. For each package name with one declared code target
in the previous tip, closeout checks access at the published tip and reports imports that lost their target.
Restricting an entry to composition preserves eligible roots. Use the captured-base comparison for
wildcards, conditional exports with different targets and aliases declared only in TypeScript paths.

When a JSON, WebP, SVG or CSS file moves or disappears, closeout identifies JS/TS callers that still import the
old path. It checks the published files and declared generated entries first. Editing a recording,
image or package version in place leaves its import path intact.

Check whether newly imported code outside the roots ships. The same advice covers JSON and SQL
value imports inside a root that omits their file type. Register shipped inputs under the owner,
including [Search mappings](../../services/kernel/db/search/indices/subjects.json). Keep tools and fixtures excluded.
This advice does not count as an import violation.

When Kernel, Auth or Geo first imports a workspace value in production, closeout compares the
resolved entry with the published [native image context](../../tools/release/Dockerfile.dockerignore).
Keep the [shipped sources](../../tools/release/README.md) aligned with the exact entries the service uses.
The notice covers direct imports with one code target, including a type import becoming a value import.
It recognizes the current allowlist and trailing exclusions. Review other selector forms manually.
Changes to the selector alone and dependencies reached through unchanged imports need separate review.

On each baseline edit, closeout compares the exact module, rule, source and edge at both
revisions. It reports added exceptions even when an equal number were removed. Detecting
a restored private import under an unchanged exception still needs the captured-base comparison.

Closeout also flags private-entry exceptions still recorded at the published tip after a
caller, target or import occurrence disappears, or an exact entry becomes available to the caller.
The notice never edits the baseline. Confirm the retired entries with the full
[`--update-baseline` scan](#commands-and-exit-codes) and review the deletions.

Closeout counts deleted JSON, WebP, SVG and CSS paths toward the 1,024-file limit for production changes
and deletions. It reads JS/TS sources in groups of at most 128. When a group exceeds 8 MiB,
it uses Git object sizes to retry smaller groups, keeping both revisions of a file together.
A single pair over 8 MiB still needs manual review. Closeout prints the first eight issues and a
command to inspect the full list. An unavailable lookup leaves publication intact. Use the comparison
with a [captured base](#commands-and-exit-codes) for changed package exports, uncovered cycles or
other rules affecting unchanged callers.

For example, the Benchmark worker needs network execution. A page showing provider choices
needs only an approved projection of the registry. Its report reader needs neither. See the
[three dependencies](bindings.md#benchmarks) for the concrete entries.

## Reusing a cycle comparison

A successful full audit can retain one local cycle comparison base in
`.temp/architecture/graph.json.cycles`. Look for `Retained cycle comparison base` and the commit ID.
The same applies when `--changed <base>` runs a full clean audit of the candidate. A changed-file
refresh, an unchanged-input shortcut or baseline pruning cannot create this evidence.

For an already approved remote audit, declare `--returns .temp/architecture/graph.json.cycles` on the
[stack run](../../scripts/docs/checks.md#route-a-stack-or-walk). Pass `bun` as a separate command argument
for the [Git snapshot](../../scripts/docs/transport.md#bind-the-git-snapshot). The runner clears declared
outputs first. Use a fresh destination in the launching checkout. Verify the successful audit, expected
commit, [return digest and settlement](../../scripts/docs/results.md#bounded-returned-artifacts).
For closeout from another checkout, copy the verified bytes to a temporary sibling in the primary
checkout and rename into an empty destination without overwriting an existing audit.

When closeout reviews imports, it reconstructs the previous published tip from the audited commit.
An intervening documentation edit can reuse the audited cycle keys. When production files, owners or
exceptions changed, it computes the predecessor’s keys before comparing them with the new tip. This keeps
an earlier regression out of a later publication’s findings. For a different interval or a publication
outside that review, use `bun scripts/architecture.ts --imports <base-sha> <tip-sha>`. Both comparisons
leave the audit intact and cover only their endpoints.

The comparison checks the Git delta against the saved production files. It resolves every saved import
again, including unchanged callers of added or deleted files. It reports new and restored cycle edges and
cycles that lost their exception. File cycles use value imports. Module cycles also use type imports and
the owners at each revision. The notices are advisory and do not change the direct review's exit status.

Reuse requires matching tools, resolver, roots, intact cache and ancestry from audit through base to tip.
Both intervals share 1,024 production changes, 8 MiB of changed import records and five seconds for cycle
comparison. The saved graph projection is capped at 8 MiB. Earlier source changes must fit one additional
Git read of up to 128 code files, 128 KiB per file and 8 MiB total. On a miss, the direct review can
still find same-module value cycles through its bounded walk. Use `--changed <base>` at the intended
candidate for a complete boundary comparison.

## Parser and runtime

Bun identifies value imports. A lexical pass keeps type-only imports and source locations.
The resolver follows aliases, conditional exports, dotted route names and SDK declarations.
Data files such as SQL and the browser version pin are targets. No source module is executed.

Register ignored app outputs such as the route tree and translation runtime in `generatedEntries`
and exclude their generated bodies. Their importers have the same owners and boundaries on a
clean checkout and after generation. Keep tracked declarations in the ordinary source roots.
Every concrete public entry must resolve to its declaring module. Use `bun run guide --path <file>`
to see which exact registrations to update when moving a file.

`--changed <files...>` hashes the production roots, reparses changed files and checks against
the full cache in `.temp/architecture/graph.json`. Missing changes, a new resolver, or changes to
the manifest or workspace resolution require a fresh scan.

`--changed <base>` compares the candidate with a Git revision. If the manifest, baseline, resolution files, and production source tree match the captured commit, the diff proves there are no new architecture violations. Otherwise it audits the final candidate once, reconstructs the graph at the captured Git commit from unchanged source edges plus the changed source blobs and base resolution files, and reports only errors newly present in the candidate. Existing violations do not block a candidate that adds none. The boundary baseline still cannot grow.

## Commands and exit codes

Use [the checker](../../scripts/architecture.ts) for a specific dependency investigation.
[Delivery](../development/delivery.md#maximum-efficiency-mode) governs check placement.

| From the repository root | Result |
| --- | --- |
| `bun scripts/architecture.ts --map services/kernel/src/benchmarks apps/web/src/benchmarks` | Show matching owners, public entries and dependencies for repository-relative paths. Include all owner rows and the neighboring modules if they fit |
| `bun scripts/architecture.ts --map` | Compact module map, capped at 6,800 characters. Consult the manifest for omitted entries |
| `bun scripts/architecture.ts --imports <base-sha> <tip-sha>` | Review imports, lost files and exports, and new or stale exceptions |
| `bun scripts/architecture.ts` | Check the manifest, production graph and baseline, then refresh the cache |
| `bun scripts/architecture.ts --changed <files...>` | Recheck the listed edges against the cached graph |
| `bun scripts/architecture.ts --changed <base>` | Report new violations, added exceptions and reactivated exceptions since a Git revision |
| `bun scripts/architecture.ts --update-baseline` | Remove only unused entries after a full scan. Review the diff. Missing roots, parser or ownership errors prevent edits. Other findings still fail the audit |

Closeout checks new relative named imports and re-exports against explicit TypeScript providers
inside and outside production. Lost types, values and files also reach unchanged fixtures.
Values include namespace and JSX members, literal `await import()` and ordered `Promise.all` bindings.
Review aliases, computed access, wildcards and shadowing separately. Syntax errors preserve other
findings and make `--imports` exit 2.

Exit status 0 means success, 1 signals an architecture or manifest violation, and 2 means invalid
input, unavailable cache or tool failure. A full check targets under 30 seconds. A cached check of
changed files targets under five seconds. See [earlier measurements](bindings.md#earlier-measurements)
for the scope of historical results.
