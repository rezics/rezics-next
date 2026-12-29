# AI agent instructions

Follow the maintainer, this file, owner docs, then accepted [decisions](https://github.com/rezics/rezics-next-discussion).
One authority per topic. Replace adopted discussions with links in the same change.

- **Design for AI-native development and [agent-native products](docs/architecture/agent-native.md).**
  Give agents tools, docs, workflows and runtime APIs.
  AI and humans have an equal voice. Judge by evidence. Roles set authority.
  All roles use the [project model](.codex/config.toml). Match reasoning to risk.
- Start with [How REZICS works](docs/README.md) and the [owner](docs/development/ownership.md).
  Trace an omitted case. Fix causes and callers. Escalate maintainer decisions only.
  Design [complete operations at scale](docs/architecture.md#bounded-operations).
  Use `bun run guide --path <file>` or `bun run guide <UI task>`.
  [Reuse decisions](docs/development/delivery.md#reuse-a-decision).
- Follow [development](docs/development/README.md) and [agent conduct](docs/development/agent-conduct.md).
  Use [maximum efficiency](docs/development/delivery.md#maximum-efficiency-mode) on `dev`.
  Managers merge manually. Test near merges only to diagnose or confirm blockers.
  [Record and reuse evidence](docs/development/checks/evidence.md#evidence-and-repair).
  [Closeout](CONTRIBUTING.md#worktree-lifecycle) · [Deliverables](CONTRIBUTING.md#deliverables)
- Keep small tasks local. Reuse one owner per journey.
  [Discuss uncertainties](docs/development/delivery.md#before-assigning-work).
  Name the [manager and return path](docs/development/delivery.md#worker-questions).
  Only the top manager may ask the user.
- Write code, comments, docs and commits in English. Use task and ticket IDs in commits.
  Rewrite adopted topics without machine translation, attribution or obsolete material.
  Edit pre-release contracts, fixtures and data without shims or migrations.
- Keep `legacy`, `legacy-final` and `legacy-main-final` read-only outside merges.
  Port required behavior, cover gaps and cite `legacy-final:<path>` in the commit.
- Scratch in `.temp/`. Preserve credentials (incl. Telegram) in primary `.temp/.vault/`.
  Never print or commit them. Keep private network and recovery inputs out of Git.
- Own builds, [releases](tools/release/README.md), rollback and recovery here.
  [Ops](https://github.com/rezics/ops) owns hosts, shared infrastructure and independent services.
  Use `cf` for Cloudflare.
- Use [BrowserOS](docs/development/README.md#interactive-browser) only for external sites.
  For UI use [frontend design](.agents/skills/rezics-frontend-design/SKILL.md),
  [placement and components](docs/development/feature-design.md) and
  [resumable review](docs/development/interface-review.md).
- Follow [Kernel SQL](services/kernel/scripts/README.md#writing-kernel-sql).
  [Review tests](docs/development/verification.md#test-value) per behavior. Cover only missed defects.
  Remove obsolete, redundant and ineffective tests.
