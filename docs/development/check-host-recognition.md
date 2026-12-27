# Check-host recognition

This document records the physical handoff used by `scripts/remote-check.ts` and received by
`scripts/check-placement.ts` and `scripts/stack-run.ts`. Recognition establishes physical placement. A native test or
compiler result requires separate evidence.

## Producer handoff

`remote-check` uploads each run beneath `/srv/rezics-check/runs/<run-id>`. Its generated host entry starts an
independent Python lifetime monitor. After enabling subreaper behavior and establishing its own session, the monitor
writes `.remote-check-supervisor` in that run directory. The schema is the shared
`CHECK_HOST_SUPERVISOR_MARKER_SCHEMA` in `scripts/check-placement.ts`; the generated producer emitter, producer
control validator and receiving predicate all use that representation.

Version 1 is a closed JSON object with exactly these seven fields:

| Field     | Meaning and bound                                                              |
| --------- | ------------------------------------------------------------------------------ |
| `schema`  | Integer `1`.                                                                   |
| `host`    | Configured host name matching `^[A-Za-z0-9][A-Za-z0-9-]{0,63}$`.                               |
| `run`     | The lowercase run id, matching `[a-z0-9-]{1,64}`.                              |
| `pid`     | The lifetime monitor pid, a safe integer of at least `2`.                      |
| `started` | The monitor's `/proc/<pid>/stat` start-time token, one to twenty ASCII digits. |
| `group`   | The monitor's process group; it must equal `pid`.                              |
| `uid`     | The monitor's current uid, a nonnegative safe integer.                         |

The marker is limited to 4 KiB. The producer checks the same closed fields and bounds before it accepts source or
prepared controls. It emits field names from the shared schema rather than a second handwritten key list. The shell
entry starts the generated command under the matching `rezics-check-<run-with-hyphens-replaced-by-underscores>.slice`
and `rezics-check-<run>.scope`.

## Receiving predicate

`recognizeCheckHostRun` returns either an admitted identity or one bounded refusal code. It checks that the absolute
cwd is lexically below a valid run directory, the run directory is a physical child of the fixed runs root, and the
cwd's real path remains below that run directory. It then requires one well-formed unified cgroup v2 path containing
exactly one matching run slice and scope.

The receiver opens the marker without following symlinks, requires a regular file no larger than 4 KiB, and parses
the exact seven-field version 1 object. Its host must match the name pattern, its run must equal the directory name, and its uid
must equal the fixed current process uid. It then reads `/proc/<pid>/stat` with a 4 KiB bound and checks the pid,
known live state, start time and process group. A pid below `2`, unsafe numeric values, a nonleader group, unknown
schema, missing or extra fields, and malformed or foreign evidence are refused. The optional recognition reader is
an inert in-memory test seam; the regular entry uses fixed filesystem, cgroup, proc and uid sources. Environment
markers and caller-supplied run ids do not supply identity.

The producer records the selected name from the [hosts file](../../scripts/docs/hosts.md#hosts-file).
The receiver validates its spelling and binds the physical directory, scope and live monitor.
Only `performance: true` in the configured pool admits a host for heavy checks. Neither a familiar
name nor the presence of a marker independently proves that the name maps to a particular machine.

For a lexical candidate below the run root, a failed physical predicate is terminal. `stack-run` preserves the
bounded predicate diagnostic and returns transport failure before host discovery. It neither nests host admission nor
falls through to local or native work. A genuinely recognized inner compiler returns `null` from `runOnCheckHost`,
so the caller continues under the original lifetime monitor and cgroup. Ordinary outside-run placement still admits
only hosts `a` and `b`; pure standalone typing remains local, while the Kernel and Auth database-backed compilers
remain remote.

## Prepared-input transport

Every remote command containing `--emit-client` requests the closed client-output transport before upload
and host admission; mutable sources are fingerprinted there, while frozen callers must already declare that
transport. The prepared-input receipt remains available through output publication and physical terminal custody.

`runScript` generates frozen-source verification and prepared-input evidence only when `expectedSourceSha256` is
supplied. `withOutputTreeSource` supplies it for a declared client-output return, a direct `--emit-client` command,
or a nested emitter with a declared artifact return. A frozen manifest that omits the transport is refused before
remote work begins; mutable sources receive a manifest before host admission. The producer writes
`/srv/rezics-check/receipts/<run>/prepared-inputs.json` after frozen install and every declared preparation command,
before `command-started`. `withKernelClientOutput` reads that exact receipt and matches its source, run and host to the
physical supervisor marker before invoking the compiler callback. Run cleanup leaves the receipt in the shared
receipt root, so result recovery and declared-output transfer can finish before terminal custody is recorded.
Ordinary stack and gate commands that do not emit client output still represent absent generic evidence as
`preparedInputs: null`, with their native exit, declared returns and cleanup unchanged.

## Evidence and limits

The inert recognition matrix derives marker keys from the shared schema and inspects the generated producer source
included by `runScript`. It covers accepted host names, stale three-field, missing, extra, unsupported,
malformed and foreign marker values; pid, start, group, state, uid, cgroup, symlink, size and escaped-path refusals;
and refusal without nested discovery. The authored lifetime oracle also keeps `unknown` ahead of `pending` when
cleanup is unknown and candidate observations are rejected, while preserving the original final and immutable history.

[Recognition fixtures](../../scripts/check-placement-recognition.test.ts) exercise the shared schema.
For a real refusal, retain the receiving predicate and original physical run identity. Historical exit 75
alone cannot identify which observation failed.
