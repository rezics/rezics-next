# AI agent instructions

Follow current maintainer instructions, this file, owner docs, then accepted [discussion decisions](https://github.com/rezics/rezics-next-discussion).
Keep one authority per topic. Replace adopted discussions with pointers in the same change.

- Start with [How REZICS works](docs/README.md) and the [owner](docs/development/ownership.md).
  Infer the need from examples. Trace an omitted case. Fix shared causes and callers simply.
  Escalate only decisions needing the maintainer.
- Design tools, APIs and workflows for agents to find, change and verify code. Skip human-only optimizations.
  Find examples via `bun run guide --path <file>` or `bun run guide <UI task>`.
  [Prevent repeated mistakes](docs/development/delivery.md#reuse-a-decision).
  Use the [project model](.codex/config.toml) for all roles. Match reasoning effort to risk.
- Follow [development](docs/development/README.md) and [agent conduct](docs/development/agent-conduct.md).
  On `dev` use [maximum efficiency](docs/development/delivery.md#maximum-efficiency-mode).
  Managers merge manually. Skip tests around merges unless diagnosing or confirming a blocker.
  [Record and reuse verification](docs/development/checks/evidence.md#evidence-and-repair) across worktrees.
  Complete [automatic closeout](CONTRIBUTING.md#worktree-lifecycle).
- Keep small tasks local. Reuse owners and decisions. Assign one owner per journey.
  [Discuss uncertainties first](docs/development/delivery.md#before-assigning-work).
  Specify the [manager and return path](docs/development/delivery.md#worker-questions).
  Only the top manager may ask the user.
- Use English for code, comments, docs and commits. Commit with task and ticket IDs.
  Rewrite adopted topics without machine translation, attribution or obsolete material.
  Change pre-release contracts, fixtures and data directly without shims or migrations.
- Keep `legacy`, `legacy-final` and `legacy-main-final` read-only outside merges. Port only required behavior.
  Cover gaps and cite `legacy-final:<path>` in the commit.
- Keep temporary files in `.temp/`. Preserve development credentials including Telegram configuration in the primary
  `.temp/.vault/`. Never print or commit them. Keep private network and recovery inputs out of Git.
- Own builds, [releases](tools/release/README.md), rollback and recovery here. Use [ops](https://github.com/rezics/ops)
  for hosts, shared infrastructure and independent services. Use `cf` for Cloudflare.
- Use [BrowserOS](docs/development/README.md#interactive-browser) for external sites. Exclude local debugging and Storybook.
  Use [frontend design](.agents/skills/rezics-frontend-design/SKILL.md), [shared components and placement](docs/development/feature-design.md)
  and a [resumable review](docs/development/interface-review.md) for visible changes.
- Follow [Kernel SQL](services/kernel/scripts/README.md#writing-kernel-sql).
  [Review tests](docs/development/verification.md#test-value) for each behavior. Cover only concrete gaps.
  Remove obsolete, redundant and ineffective tests.
