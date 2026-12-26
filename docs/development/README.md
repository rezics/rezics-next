# Development workflow

Follow the [worktree lifecycle](../../CONTRIBUTING.md#worktree-lifecycle) and use the
[workflow skill](../../.agents/skills/rezics-workflow/SKILL.md) to find the procedure for your assignment.

- [Discuss open outcomes](delivery.md#before-assigning-work) at assignment and as new questions emerge during a Goal.
  [Goal definitions](../goals/README.md) · [Direct ownership](ownership.md)
- [Design the feature](feature-design.md) and [merge on `dev` in maximum efficiency mode](delivery.md#maximum-efficiency-mode).
  [Qualify and publish a pinned candidate](release.md) separately.
- [Assess costly work](efficiency.md#make-each-hour-useful), [investigate delays](efficiency.md#incident-method)
  and [maintain shared tools](maintenance.md).
- Choose [new tasks](tasks/README.md) and check [prior acceptance](continuous-improvement.md) before assignment.
- Follow [agent conduct](agent-conduct.md) and the [documentation rules](documentation.md) for research and instructions.
- Use [Goal tooling](../../tools/goal/README.md) for dispatch, routing, task state, integration and promotion.
  Follow [Goal coordination](supermanager.md) for fresh native registrations.
- For isolated recovery, proof-key rotation and erasure replay before traffic, follow the [database restore procedure](database-restore.md).

## Static Worker releases

Pin the Cloudflare CLI (`cf`) once in the [root devDependencies](../../package.json). Run
`bun install --frozen-lockfile` at the repository root. Filtered installs for deployment must include
`--filter rezics`. Both sites run the root CLI with Node.js from their own project directories.
Use [Cloudflare profiles](https://developers.cloudflare.com/cf/get-started/) for interactive work.
Keep development credentials in the primary checkout's private vault. Store production credentials
outside Git on the operator host. Select the token issuer only for provisioning. Check the active
identity with `cf auth whoami` and verify the token's grant on the selected Worker.

| GitHub environment | Worker | Project directory | Built assets relative to project | Publication |
| --- | --- | --- | --- | --- |
| `handbook` | `rezics-docs` | [apps/handbook](../../apps/handbook/cloudflare.config.ts) | `dist` | [Manual](../../apps/handbook/README.md#publish-manually) |
| `storybook` | `rezics-storybook` | [apps/web/.storybook](../../apps/web/.storybook/cloudflare.config.ts) | `../storybook-static` | [Push to dev or manual](storybook.md#publication-transport) |

Create each Worker once with an operator credential. Review the domain and the account first. Run
`cf deploy <assets> --dry-run` and then `cf deploy <assets>` in the project directory for initial setup or
an intentional routing change. Creating a Worker requires Workers Admin. Changing a custom domain also
requires Workers Routes Write for its zone. Check for conflicting records and retain the existing target
until the new deployment serves the intended site.

Restrict each GitHub environment to the `dev` branch. Store `CLOUDFLARE_ACCOUNT_ID` and a separate
`CLOUDFLARE_WORKER_TOKEN` in that environment. Grant [Individual Workers Editor](https://developers.cloudflare.com/workers/authorization/workers/)
on exactly the selected Worker. If the issuer's permission catalogue marks that role unavailable, use
**Account API tokens → Start from scratch → Specified Workers** in the dashboard. Verify the Worker
and Editor role before saving. Keep DNS, route management and token issuance outside CI.

The [publisher](../../scripts/publish-static-worker.ts) uploads the built directory with
`cf workers versions create` and activates the returned ID with `cf workers deployments create`.
It leaves triggers and domains in place. For rollback, use `cf workers deployments list --worker <name>`
to find the last known good version. Set `WORKER` to the Worker name and replace `<version-id>`. Review the following request with `--dry-run` before applying it.
Verify the live site using its publication procedure afterwards.

```sh
cf workers deployments create --worker "$WORKER" --strategy percentage --versions '[{"version_id":"<version-id>","percentage":100}]' --dry-run
```

## Commands

Find the [owning decision](delivery.md#reuse-a-decision) from the repository root before starting a local
stack. `bun run guide --path <file>` works across packages. Add `--all` for large modules.
Use `bun run guide` for UI tasks or
`bun run guide select --path apps/web/src/feeds/editor.tsx` to compare choices at a particular caller.

Follow [local stack setup](local-stack.md), then run `task --list` at the repository root with `node_modules/.bin`
on `PATH`. [Taskfile.yml](../../Taskfile.yml) wraps scripts that own setup, placement, cleanup and validation.
Tasks use the pinned Bun and read Goal's private systemd environment file when present.
Keep workspace settings in `.env` and Worker configuration. Install Goal services from the main checkout with
`task goal:service:install` under the [Goal runbook](../../tools/goal/README.md).

```sh
export PATH="$PWD/node_modules/.bin:$PATH"
task dev
task storybook
task storybook:ui
task storybook:launcher
task storybook:vault
task storybook:account
task storybook:browser
STORYBOOK_OUTPUT_DIR="$PWD/.temp/storybook-static" task storybook:build
task screenshots -- --story 'pages-subjects-missing-subject--*' --locale en --theme dark --width 390 --out '/tmp/review shots'
task typecheck
task test -- tests/check-lanes.test.ts
task test:kernel -- test/application-data/contract.test.ts test/application-data/native.test.ts
task test:auth -- test/account-deletion-page.test.ts
task seed:cross-media -- --help
task goal:service:status
task goal:service:restart
task goal:service:logs
task goal:cp-sync -- --dry-run
```

Arguments after `--` pass through, including repeated screenshot selectors, locales, themes and widths.
Screenshots default to `.temp/screenshots`. Set `--out` to a path relative to the repository root or an absolute
path. Static builds include Web, UI, Launcher, Vault, Account Web and REZICS Browser catalogues and default to `apps/web/storybook-static`. Storybook
binds to loopback.

Storybook and screenshot tasks use local `--operator` mode, which rejects worker identities, test runtime and
check-host execution. Operator tasks register no worker checks. Worker checks use package scripts without `--operator`
to retain placement and output.

`dev` starts Web, Auth pages, Kernel and its worker. Kernel tasks first prepare the persistent development database
and search. Use workspace runbooks for credentials. Components can run separately. Ctrl-C stops foreground commands
and leaves persistent containers available. Focused tests require explicit files relative to their workspace.
Group related files in one invocation to share setup. For groups of test files, `test:kernel` and `test:auth` select
`--tests-only` and keep native setup and required database checks. They leave compiler, lint and format results
unverified. Mixed paths and explicit modes pass through. Use the workspace `check` script for full checks.

For `goal:cp-sync` and service tasks, follow scope and permissions in the [Goal runbook](../../tools/goal/README.md).

## Interactive browser

For local debugging, previews and Storybook, start with the reported error and existing logs. When interaction
is necessary, use an isolated local Chromium or Playwright session. Keep local work out of the shared BrowserOS
profile. Follow [maximum efficiency mode](delivery.md#maximum-efficiency-mode) when deciding whether to run checks.

Use the agent’s [BrowserOS Neo](https://www.browseros.com/download/) tools for external sites when provided.
Otherwise connect directly to the local MCP endpoint (default `http://127.0.0.1:9200/mcp`).
If the connection fails, start BrowserOS and reconnect.

Use a task-owned tab, keep one challenge tab if human help is needed and close your own tabs when finished. [MCP setup](https://docs.browseros.com/neo/mcp/manual)

## Skill discovery

Keep one [workflow skill](../../.agents/skills/rezics-workflow/SKILL.md) that points to the relevant owner sections.
Invoke `$rezics-workflow` in Codex or `/rezics-workflow` in Claude Code. Both use the same file through
`.agents/skills` and the `.claude/skills` symlink.

See [instruction layers](documentation.md#instruction-layers), [Codex skills](https://learn.chatgpt.com/docs/build-skills),
[GPT-6.3 Astra Persistent mode](https://learn.chatgpt.com/docs/whats-new/gpt-63-astra#persistent-mode)
and [Claude Code discovery](https://code.claude.com/docs/en/skills).

Check the single-copy discovery layout from the repository root:

```sh
test -s .agents/skills/rezics-workflow/SKILL.md
test "$(readlink .claude/skills)" = ../.agents/skills
cmp .agents/skills/rezics-workflow/SKILL.md .claude/skills/rezics-workflow/SKILL.md
```
