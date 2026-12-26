# Use the pinned development toolchain

[Verification](../verification.md)

## Verification toolchain

Use the exact `bun@1.5.0` npm distribution pinned in the root
`packageManager`, development dependencies and lockfile. Its Linux x64 binary reports
`1.5.0+9749a871a` with `bun --revision` (full revision
`9749a871ac9f4fec0bc51eea60116890314e5e37`).
Bun 1.5 supplies the built-in linter and type checker. Use `bun run typecheck` from the root for
workspace checks. For direct Bun commands use `node_modules/.bin/bun` from the root. An older global
Bun can dispatch a package's `check` script even when passed `--no-script`.

`bun install --frozen-lockfile` installs this runtime into `node_modules/.bin`.
The remote runner puts that directory first on `PATH` after installation. The root gate and root typecheck
invoke the installed executable by path, because `Bun.spawn("bun")` selects its caller
even when `PATH` points to a newer Bun;
an older host Bun can bootstrap the install without selecting the runtime used for checks.
The check-host provisioner pins the same distribution and checks its full build revision.
Provision hosts with `scripts/provision-check-host.sh` as described in
[check-host provisioning](../../../scripts/docs/hosts.md#provisioning). No shared host runtime needs
to be changed while evaluating a candidate checkout.
Remote placement reads that pin from the candidate workspace `package.json` and the matching
installed `node_modules/bun` from that workspace, or from the original candidate when
`check-run` has frozen a snapshot without dependencies. The trusted driver's checkout is not
the pin or artifact source. Missing or mismatched candidate artifacts fail before a host slot
is acquired.

Run `bun scripts/gate.ts` for the [root release gate](../release.md#qualifying-and-publishing) and `bun run typecheck` for
the root typecheck. The [dev verifier](../verification.md#continuous-development-checks) selects checks after source integration. The
root gate also runs `scripts/toolchain.test.ts` and `scripts/toolchain-workspaces.test.ts`, which check formatter
compatibility, all six configured lint rules and their options, TypeScript diagnostics,
every workspace's checker selection and the declaration compiler.
Declaration generation continues to use tsc.

## Switch decisions

### Formatting

Use the repository's oxfmt pin for `bun run format`, `bun run format:check` and workspace gates.
On a temporary copy of the base tree, oxfmt 0.74.0 formatted all 3,170 eligible files in the completed comparison. Then
`bun fmt --check` used the same `.oxfmtrc.json` and reported exactly two differences:

| File                                         | Difference from oxfmt output                                                              |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `docs/research/throughput-audit-high.md:546` | Bun escapes the leading `=` before a code span as `\=`.                                   |
| `specs/imported-field-driver.ts:139`         | Bun puts `coverReference(key: string): Promise<{` on one line; oxfmt wraps the parameter. |

The Markdown difference remains with the current pin and has a fixed regression
fixture. Representative TS, TSX, JSON, CSS and Markdown fixtures match.

### Type checks

Workspaces without SQL content mappers use `bun check --no-script -p` with their
declared project. `--no-script` selects the checker when the workspace defines a
`check` script. Keep generation before checking the Auth website. Both checkers
reported zero errors in the historical paired run below.
The regression fixture also compares diagnostic locations, error codes and messages
for incompatible imported types, exact optional properties and indexed access, and
checks that the corrected source passes both tools.

| Workspace                | tsc seconds | Bun seconds | Diagnostics            |
| ------------------------ | ----------: | ----------: | ---------------------- |
| `apps/auth`              |       2.429 |       6.346 | Identical: zero errors |
| `apps/web`               |      13.259 |       6.975 | Identical: zero errors |
| `packages/auth-contract` |       0.374 |       0.263 | Identical: zero errors |
| `packages/client`        |      19.357 |       4.879 | Identical: zero errors |
| `packages/composition`   |       0.966 |       0.684 | Identical: zero errors |
| `packages/conversion`    |       3.784 |       8.238 | Identical: zero errors |
| `packages/definitions`   |       3.307 |       1.725 | Identical: zero errors |
| `packages/document`      |       0.611 |       0.350 | Identical: zero errors |
| `packages/filter`        |       0.458 |       0.467 | Identical: zero errors |
| `packages/ui`            |       5.786 |       2.663 | Identical: zero errors |
| `services/importer`      |       3.240 |       1.539 | Identical: zero errors |

For repeated local checks in a workspace without a mapper, append `--incremental --timing` to its
typecheck script, for example `bun run --cwd packages/client typecheck --incremental --timing`.
This preserves project selection and any generation steps. Keep the ignored `*.bun-check.tsbuildinfo`
local to this checkout. Append `--force` to rebuild it. Keep root and release checks full because
incremental diagnostics can differ for recursive types.

Kernel, Auth and both Web projects use the repository Bun checker with `--runExternalCode` for Reylo.
The shared arguments in [bun-check.ts](../../../scripts/bun-check.ts) preserve all file diagnostics for the gate
and request `--timing` for mapped programs. Use the workspace typecheck entrypoint to see load time,
check time and slow files on the check host.
[Bun disables incremental checking](https://bun.com/docs/runtime/check) for content mappers. SQL analysis
has its own schema and query cache. Use Bun for the root fallback too. Keep tsc for
declaration emit, configuration inspection and the diagnostic comparison fixture.

### Lint

On a task branch, `bun run lint:changed` runs the UI control review and limits Bun lint to changes
against local `dev`. Use `bun run lint:promises` for optional type-aware checks of floating and misused
promises in that diff. For just the staged files, use
`node_modules/.bin/bun lint --no-script --config .oxlintrc.json --staged`.
Keep `bun run lint` as the full review.

Use `bun lint --no-script --config .oxlintrc.json` in the root lint script and the
kernel/auth check runners. Keep the pinned oxlint package as the differential reference.
`bun lint --doctor` reports six native rules and zero JavaScript fallback rules. Against
the whole tree, Bun and oxlint reported exactly the same 80 JSON diagnostic objects,
including rule, severity, source position and message, after sorting. These existing errors were
not hidden or fixed as part of a toolchain switch. The regression fixtures require
each configured rule to reject a witness, compare diagnostic spans and severity, and
check the configured null comparison, unused argument, rest sibling and underscore
exceptions. No permissive unsupported-rule flag is used.
