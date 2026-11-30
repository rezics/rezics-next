Start this worktree's Storybook in the background with {{task.storybookStart}} and log to `.temp/`. If a port is taken, report its error without switching catalogues.

Use MCP servers {{task.storybookNames}} for components, docs, story previews and tests. Until MCP connects at Codex start or resume, call {{task.storybookMcp}} over HTTP. Use Chrome or Playwright when MCP does not cover the behaviour and prefer `apps/web/scripts/screenshots.ts` for captures. See `docs/development/storybook.md` for agent access.
