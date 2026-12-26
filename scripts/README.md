# Scripts

Use this guide from the repository root. Choose a command for the question you
need to answer. The [development workflow](../docs/development/README.md) and
[verification policy](../docs/development/verification.md) determine when to run it.

## Find a tool

| Task | Entry point |
| --- | --- |
| Find a module boundary, import violation or undeclared dependency | [Architecture and workspace checks](docs/source-checks.md) |
| Inspect a new control override or a broken Markdown link | [UI lint](docs/source-checks.md#ui-control-lint) and [documentation checks](docs/source-checks.md#documentation-checks) |
| Distinguish an empty page from a missing seed or failed API read | [Page data check](docs/page-data.md) |
| Choose a test, compiler check, workspace or gate command | [Run a check](docs/checks.md) |
| Launch a detached command, wait for its ID or recover a stopped worker | [Worker checks](docs/workers.md) |
| Verify an external runner’s final or settle an interrupted invocation | [Trusted check-run settlement](docs/handoff.md) |
| Account for a retained source snapshot before removing a checkout | [Snapshot maintenance](docs/snapshots.md) |
| Compare queue, install, compiler and test costs | [Run measurements](docs/measurements.md) |

## Operate check hosts

A check host is a Linux machine reached over SSH, including a loopback host.
It runs a disposable checkout under `rezics-check.slice` with systemd, cgroup v2
accounting and Docker. A busy host, a lost connection and a failed command call
for different actions.

- [Configure hosts and diagnose admission](docs/hosts.md) for host selection, slot
  pressure, express capacity, provisioning and resizing.
- [Follow a remote run](docs/transport.md) from snapshot capture to transfer,
  command launch and cleanup. Keep the original host, run ID and source identity.
- [Inspect the result and returned outputs](docs/results.md) before treating a
  command as terminal or a generated file as safe to publish.
- [Maintain the shared dependency cache](docs/maintenance.md) for install locks,
  garbage accounting and service recovery.

The shared hosts file remains `<main checkout>/.temp/goal/remote-check-hosts.json`.
Detached records remain under `.temp/goal/checks/`. Those names are used by live
callers and retained runs. No controller service is required to use the tools.

## Use the owning workflow

- [Taskfile](../Taskfile.yml) exposes the [development stack](../docs/development/local-stack.md),
  telemetry, local data setup and focused workspace commands.
- [Interface review](../docs/development/interface-review.md) explains design inventory,
  Storybook, screenshots and review evidence.
- [Kernel scripts](../services/kernel/scripts/README.md) cover SQL and generated bindings.
  [Release tooling](../tools/release/README.md) owns build and deployment commands.
- [Worktree lifecycle](../CONTRIBUTING.md#worktree-lifecycle) covers
  [finishing a branch](finish-worktree.ts). [Temporary file policy](../docs/development/checks/cleanup.md#temporary-files)
  covers [janitor scope](tmp-janitor.ts).
