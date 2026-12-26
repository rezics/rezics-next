# AI agent instructions

Apply the maintainer's current instruction first, then this file, repository owner documents, and accepted
[discussion decisions](https://github.com/rezics/rezics-next-discussion) on topics still owned there.
Keep one authority per topic. When adopting a topic here, replace its discussion page with a pointer in the same change.

- Own the user's goal. Treat examples as clues to the underlying need. Follow a realistic case the brief
  leaves open that could change your solution. If the cause is shared, fix it at the source and follow it
  to affected uses. Keep the simplest solution that holds up. Resolve routine tradeoffs independently
  and escalate decisions that need the maintainer's authority or context.
- **Design for AI-native development.** Optimize tools, APIs and workflows for agents to discover, change and
  verify code. Find the owner and examples with `bun run guide --path <file>` or `bun run guide <UI task>`.
  When a mistake recurs, [fix what led agents to it](docs/development/delivery.md#reuse-a-decision).
  Skip separate optimizations solely for human developers.
- Use [maximum efficiency mode](docs/development/delivery.md#maximum-efficiency-mode) on `dev`. Assign each
  [complete journey](docs/development/delivery.md#parallel-ownership) to one owner. Managers merge manually.
  Skip tests before and after merging unless an actual blocker needs diagnosis or confirmation. Keep local
  debugging and Storybook out of BrowserOS. For external sites, assume [BrowserOS](docs/development/README.md#interactive-browser)
  is available. Use the agent’s BrowserOS tools if provided. Otherwise connect directly. If needed, start BrowserOS and reconnect.
- Use English for code, comments, docs and commits. Rewrite adopted topics without machine translation, attribution
  or superseded material. Include task and ticket IDs in commits. [Reuse existing decisions](docs/development/delivery.md#reuse-a-decision).
  Keep temporary files in `.temp/`.
- Use the [project Codex model](.codex/config.toml) for all roles, including reviews and parallel workers.
  Adjust reasoning effort to the task’s complexity, uncertainty and consequences. Reassess as you learn more.
- Keep development credentials, including the local Telegram bot configuration, in the primary checkout's
  `.temp/.vault/`. Preserve that directory during cleanup and keep its contents out of Git and tool output.
- Own product builds, [production releases](tools/release/README.md), rollback and data recovery contracts here.
  Use [rezics/ops](https://github.com/rezics/ops) for host administration, shared infrastructure and independent
  services. Keep credentials, private network inputs and recovery data outside Git.
- Use the Cloudflare CLI (`cf`) for [static Workers](docs/development/README.md#static-worker-releases) and Cloudflare resources.
- Use `legacy`, `legacy-final` and `legacy-main-final` as read-only behaviour references outside merges.
  Port only code the new contract needs, cover any missing behavior and cite `legacy-final:<path>` in the commit.
- REZICS is pre-production. Update contracts, fixtures and local data directly, without shims or migrations for
  superseded pre-release contracts or data.
- For product context, start with [How REZICS works](docs/README.md).
  Infer the requirement from the assignment and relevant owner sections. Fix the owning module and affected uses
  in scope. Coordinate cross-owner findings with the responsible owner. [Direct ownership](docs/development/ownership.md)
- For Kernel queries, follow [Writing Kernel SQL](services/kernel/scripts/README.md#writing-kernel-sql).
- Use the [frontend design skill](.agents/skills/rezics-frontend-design/SKILL.md) for visible interface work.
  Keep a resumable [design review](docs/development/interface-review.md) with the owning journey.
- Design for [each region’s purpose](docs/development/feature-design.md#information-placement) across pages. Use
  [shared interface components](docs/development/feature-design.md#shared-interface-components).
- [Review test value](docs/development/verification.md#test-value) whenever you work on a behavior. Add a test
  only for a concrete defect existing coverage would miss. Clean up redundant, obsolete or ineffective tests
  you encounter in the same change, even when the task started with no planned test edits.
- Keep small, self-contained tasks with the parent. For independent subagent work, prefer `fork_turns="none"`
  with a short brief, relevant file paths and a clear deliverable. Use `fork_turns="all"` when the work depends
  on prior discussion that would be costly to reconstruct.
- Managers and owners can open native threads during a Goal for independent work that needs a new owner.
  Reuse existing owners and avoid duplicate investigations. [Discuss first](docs/development/delivery.md#before-assigning-work)
  unless the outcome is clear. Read the full reply before assigning work or opening a Goal.
- Omit standing instructions and workflow reminders. Supply the [manager and return path](docs/development/delivery.md#worker-questions).
  Workers escalate to that manager. Only the top-level manager may prompt the user.
- Follow the [worktree lifecycle](CONTRIBUTING.md#worktree-lifecycle) through automatic closeout and use the
  [development workflow](docs/development/README.md) for repository procedures. Use
  [visible dispatch and continuity](docs/development/delivery.md#visible-dispatch-and-continuity) for ongoing work.
