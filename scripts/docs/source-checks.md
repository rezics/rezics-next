# Check source boundaries and documentation

Choose the tool by the violation. A workspace may declare a dependency and still
import an internal module through the wrong entry point. A page may consume a
valid UI export and override its standard control height. Each check reports a
different problem.

## Architecture module maps

For one path and its nearby guides, use [`bun run guide --path <file>`](../../docs/development/delivery.md#reuse-a-decision).
For a map including dependencies, use [architecture.ts](../architecture.ts) from the repository root.

```sh
bun scripts/architecture.ts --map apps/web/src/search
bun scripts/architecture.ts --map
bun scripts/architecture.ts --changed "$(git rev-parse dev)"
```

A file or directory argument selects its owning modules, public entries and
allowed dependencies. The map keeps every owner row and includes neighboring
dependencies as space permits. Follow the pointer to the
[full manifest](../../docs/architecture/modules.json) for the complete graph.
The unscoped map is capped at 6,800 characters.

A map is a reading aid. Run `bun scripts/architecture.ts` to audit the full
production graph. Use `--changed` separately for a comparison. Supply a commit
hash or all changed source paths. Resolve a branch name to a hash first.
[Commands and exit codes](../../docs/architecture/README.md#commands-and-exit-codes)
covers the cache, baseline and failure modes.

## Developer links

Use [the shared origins](../development-sites.ts) in code and link to the
[Developer Hub](https://rezics.dev/) when readers need to choose a tool.
Run `bun scripts/check-development-sites.ts` to find tracked files that still
send readers to a retired host. The [check](../check-development-sites.ts)
allows the routing configuration, redirects and operations table to name old hosts.

## Workspace imports

Run `bun scripts/workspace-imports.ts` to report each undeclared package once
per importing file. The same walk flags workspace `src/` code absent from the
[architecture roots](../../docs/architecture/README.md#changing-a-boundary). Register the
production directory or its entry points with the owner. Exit 1 indicates findings. Check the manifest
of the importing workspace, including for generated declaration files. Root
`scripts/`, `specs/` and `tools/` use the root manifest. Dependencies, dev
dependencies, peers and optional dependencies all count. Astro supplies
`astro:content` through the `astro` package. The k6 runtime supplies its own
modules to JavaScript load scripts under `scripts/performance/`.
[The scanner](../workspace-imports.ts) skips build outputs, scratch files,
built-ins, relative imports, path aliases and self-imports.

The pinned `oxc-parser` reads JavaScript and TypeScript, including JSX. It
covers static imports, re-exports, literal dynamic imports, import types,
import-equals and literal calls to `require` and `import.meta.resolve`.
JSX expressions and template substitutions count. Titles, comments, strings,
regular expressions and JSX text do not.
A parse error names the file and stops an incomplete scan.
[Workspace import fixtures](../workspace-imports.test.ts) give the full scan
60 seconds and keep the normal deadline for small syntax and dependency cases.

## Message order

Run `bun run format:messages apps/web/messages/*.json` or select individual Web and Auth locale files.
Add `--check` to report unordered keys without writing. Unfiltered `bun run format` and `bun run format:check`
include all configured locales. With paths or other options, those two commands use oxfmt's selection alone.

## UI control lint

Run `bun run lint:ui` at the repository root. The same review runs in `bun run lint`. It reports the file, line,
control and reason and exits with status 1 for a new finding. Use `bun run guide select` to compare
[fixed choices, commands and lookups](../../packages/ui/README.md#fixed-choices). For a style override, follow
the [shared control sizes](../../packages/ui/README.md#control-sizes).

- By default, compare the working tree, including untracked sources, with the merge base of HEAD and local
  `dev`. If local `dev` is missing, use `origin/dev` or, if neither exists, HEAD.
- Use `bun run lint:ui --base <ref>` for an exact Git revision, such as a PR base commit. The comparison counts
  each control and token per file, including Git-detected renames. Moving a line keeps its allowance. An extra
  occurrence of the same override is a finding.
- Use `bun run lint:ui --all` to include existing findings. This mode takes no base.

The review covers TypeScript in app and package source trees and the Overlay UI, excluding tests and
declarations. It detects HTML `<select>` elements outside the named browser form owners and imports of
the removed native control, including in stories. The caller's intended effect determines the replacement.

Style checks skip generated shadcn primitives and stories. They follow named shadcn imports and aliases for Button,
buttonVariants, Input, SelectTrigger, ToggleGroup, ToggleGroupItem and Toggle. They look for local height, radius
and pressed-state utilities in class strings, including common class merges, conditional branches, template
fragments and module constants. They also check literal inline heights and corner radii on JSX controls.

Layout, interaction feedback, wrapping at standard sizes, icon and overlay sizing, and explicit 44 px targets
remain available. Review dynamic values, imported styles, prop spreads and CSS selectors manually.

## Documentation checks

[Documentation policy](../../docs/development/documentation.md) owns file budgets,
registration and placement. Use [docs-check.ts](../docs-check.ts) to inspect a
change. A typing receipt cannot establish Markdown validity.

| Command | Purpose |
| --- | --- |
| `bun scripts/docs-check.ts` | Check byte budgets, baseline limits, research registration, owner documents, Markdown links and tracked temporary files. |
| `bun scripts/docs-check.ts --changed <base>` | Inspect changed documents and inbound links affected by deletions or renames. |
| `bun scripts/docs-check.ts --update-baseline` | Lower existing baseline entries after shrinking documents. This writes the baseline and cannot raise it. |

The full and changed modes skip Markdown link parsing under `.temp/`.
`--changed` skips incoming links to those notes in unchanged documents.
It still checks edited documents and links to directories that lost their last tracked file.
Newly tracked temporary files still violate the tracked-file rule. Missing
optional Markdown (`ENOENT` or `ENOTDIR`) contributes no links. Other stat
errors, including `EACCES` and `EIO`, preserve the document path and cause and
fail the check.
