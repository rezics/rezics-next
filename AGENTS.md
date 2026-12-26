# AI agent instructions

Follow the maintainer's current instruction, this file, owner docs, then accepted [discussion decisions](https://github.com/rezics/rezics-next-discussion).
Keep one authority per topic. Replace an adopted discussion page with a pointer in the same change.

- Start with [How REZICS works](docs/README.md) and the [owner](docs/development/ownership.md).
  Infer the need behind examples. Follow a realistic omitted case. Fix shared causes and affected uses.
  Keep solutions simple. Escalate only decisions needing maintainer authority or context.
- Design AI-native tools, APIs and workflows for discovery, change and verification. Skip human-only optimizations.
  Find the owner and examples with `bun run guide --path <file>` or `bun run guide <UI task>`.
  [Fix what leads agents to repeat a mistake](docs/development/delivery.md#reuse-a-decision).
  Use the [project model](.codex/config.toml) for every role. Reassess reasoning effort with risk.
- Follow [development](docs/development/README.md) and [agent conduct](docs/development/agent-conduct.md).
  On `dev` use [maximum efficiency](docs/development/delivery.md#maximum-efficiency-mode).
  Managers merge manually. Skip tests before and after merging unless diagnosing or confirming a blocker.
  Complete [automatic closeout](CONTRIBUTING.md#worktree-lifecycle).
- Keep small tasks local. Give each independent journey one owner. Reuse owners and decisions.
  [Discuss uncertainties first](docs/development/delivery.md#before-assigning-work).
  Give workers a [manager and return path](docs/development/delivery.md#worker-questions).
  Only the top manager may prompt the user.
- Write code, comments, docs and commits in English. Include task and ticket IDs in commits.
  Rewrite adopted topics without machine translation, attribution or obsolete material.
  Change pre-release contracts, fixtures and local data directly. No compatibility shims or migrations.
- Keep `legacy`, `legacy-final` and `legacy-main-final` read-only outside merges. Port only required behavior.
  Cover gaps and cite `legacy-final:<path>` in the commit.
- Use `.temp/` for temporary files. Preserve development credentials including Telegram configuration in the primary
  `.temp/.vault/`. Never print or commit them. Keep private network inputs and recovery data outside Git.
- Own builds, [releases](tools/release/README.md), rollback and recovery here. Use [ops](https://github.com/rezics/ops)
  for hosts, shared infrastructure and independent services. Use `cf` for Cloudflare.
- Use [BrowserOS](docs/development/README.md#interactive-browser) for external sites. Keep local debugging and Storybook out.
  Use the [frontend skill](.agents/skills/rezics-frontend-design/SKILL.md), [shared components and placement](docs/development/feature-design.md)
  and a [resumable review](docs/development/interface-review.md) for visible changes.
- Follow [Kernel SQL](services/kernel/scripts/README.md#writing-kernel-sql).
  [Review test value](docs/development/verification.md#test-value) for every behavior. Add cases only for concrete gaps.
  Remove obsolete, redundant or ineffective tests encountered.
