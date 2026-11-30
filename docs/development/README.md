# Development workflow

Follow the [worktree lifecycle](../../CONTRIBUTING.md#worktree-lifecycle) and use the
[workflow skill](../../.agents/skills/rezics-workflow/SKILL.md) to find the procedure for your assignment.

- Assign scope and acceptance from [Goal definitions](../goals/README.md) and [direct ownership](ownership.md).
- [Design the feature](feature-design.md), [land independent increments on `dev`](delivery.md) and
  [verify affected outcomes](verification.md). [Qualify and publish a pinned candidate](release.md) alongside development.
- [Measure delivery, repair and release](efficiency.md) and [maintain shared tools](maintenance.md) at their owners.
- Follow [agent conduct](agent-conduct.md) and the [documentation rules](documentation.md) for research and instructions.
- Use [Goal tooling](../../tools/goal/README.md) for dispatch, routing, task state, integration, promotion and recovery.
  Use the [manager identity runbook](supermanager.md) for existing runtime registrations.
- For isolated recovery, proof-key rotation and erasure replay before traffic, follow the [database restore procedure](database-restore.md).

## Commands

Run `go-task --list` from the repository root to list commands in [Taskfile.yml](../../Taskfile.yml). Wrapped
scripts own setup, placement, cleanup and validation. Tasks put the pinned Bun first on `PATH` and read
`.temp/goal/goal.env` when present, the private environment file shared with Goal's systemd units. Keep workspace
settings in `.env` and Worker configuration. Install Goal services from the main checkout with
`go-task goal:service:install` under the [Goal runbook](../../tools/goal/README.md).

```sh
go-task dev
go-task storybook -- --port 6007
go-task storybook -- --ui --port 6008
STORYBOOK_OUTPUT_DIR="$PWD/.temp/storybook-static" go-task storybook:build
go-task screenshots -- --story 'pages-subjects-missing-subject--*' --locale en --theme dark --width 390 --out '/tmp/review shots'
go-task typecheck
go-task test -- tests/screenshots-widths.test.ts
go-task seed:cross-media -- --help
go-task goal:service:status
go-task goal:service:restart
go-task goal:service:logs
go-task goal:cp-sync -- --dry-run
```

Arguments after `--` pass through, including repeated screenshot selectors, locales, themes and widths.
Screenshots default to `.temp/screenshots`. Set `--out` to a path relative to the repository root or an absolute
path. Static builds include both Web and UI catalogues and default to `apps/web/storybook-static`. Storybook
binds to loopback.

Storybook and screenshot tasks use local `--operator` mode, which rejects worker identities, test runtime and
check-host execution. Operator tasks register no worker checks. Worker checks use package scripts without `--operator`
to retain placement and output.

`dev` starts Web, Auth pages, Kernel and its worker. Kernel tasks first prepare the persistent development database
and search. Use workspace runbooks for credentials. Components can run separately. Ctrl-C stops foreground commands
and leaves persistent containers available. Focused tests require explicit files relative to their workspace.
For `goal:cp-sync` and service tasks, follow scope and permissions in the [Goal runbook](../../tools/goal/README.md).

## Skill discovery

Keep one workflow skill in `.agents/skills/rezics-workflow/`. Codex CLI 0.164.0 discovers `.agents/skills` from
its working directory to the repository root. Claude Code reaches it through `.claude/skills -> ../.agents/skills`.
Invoke `$rezics-workflow` in Codex or `/rezics-workflow` in Claude Code.

Use precise triggers and concise instructions. Keep policy in owner documents and load only the relevant sections.
[OpenAI Codex guidance](https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra),
[Anthropic skill authoring](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices),
[Claude Code discovery](https://code.claude.com/docs/en/skills).

Check the single-copy discovery layout from the repository root:

```sh
test -s .agents/skills/rezics-workflow/SKILL.md
test "$(readlink .claude/skills)" = ../.agents/skills
cmp .agents/skills/rezics-workflow/SKILL.md .claude/skills/rezics-workflow/SKILL.md
```
