# Interface review

Assign one [complete journey](delivery.md#parallel-ownership) at a time. Start with the
[frontend design skill](../../.agents/skills/rezics-frontend-design/SKILL.md). Use the
[product scope](../scope.md), owner document and current source. Follow a problem across the host,
shared controls, data contract and examples as far as its cause. Preserve current access boundaries.

## Find the next journey

Run `task design-inventory` in the checkout to inspect. Optionally supply saved Storybook indexes by
catalogue ID (`web`, `account`, `ui`, `launcher`, `vault`, `browser`). Give parallel scans distinct names.

```sh
DESIGN_INVENTORY=triage task design-inventory -- web=/path/to/web/index.json account=/path/to/auth/index.json
```

Open the printed Markdown in the primary checkout’s ignored `.temp/design/surface-map/`. Start from the
[Web scenarios](../../ref/web/route-inventory.md) or an app’s host, route or overlay leads. Follow parent
renderers, redirects, gates and native returns. Inspect helpers and composed examples before adding a
missing story. Compare the same decision at another caller. In the TSV, search a case ID, read the story’s
other caller samples, then look up a caller by its first column. Trace imports and reverse callers through
shared packages. Filter by area or architecture owner for services, tools and docs. Blank owners need routing.

The scan lists tracked and unignored sources. TS/TSX imports include types and re-exports. Literal paths,
shared TSX imports and markup are hints that can miss dynamic paths or match unrelated controls. Indexes
may describe another revision. Counts establish neither distinct screens nor review status.

Keep decisions in journey journals. Optionally record assignments in `surface-map/assignments.tsv`, one
repository-relative file, journey owner and journal path per line separated by tabs, without a header.
Assigned files move out of the queue. Missing files stay visible. Reruns replace only the named
`*.generated.md` and `*.generated.tsv` pair (default `inventory`). Refresh links from a live checkout after cleanup.

## Review workspace

Run from a linked checkout. Use a distinct name per journey. The command prints the journal and a
local HTML comparison in the primary checkout's ignored `.temp/design/<name>/`. Every owner can resume it
after a worktree closes. Keep private data out of fixtures, logs and commits.

```sh
task design-review -- connected-apps
```

Edit the resulting `task.md`. Record who owns the change, where it starts, the decision, effect, return,
why the current view fails and what to observe next. Use that note to resume work after an interruption.
Write down the actual revision and any local edits served by the preview. A checkout name alone cannot tell
which source a running server serves. Use distinct folders like `01-current`, `02-summary`, `03-detail` and
`04-revised` for comparable rounds. The tool reads each direct child's `capture.json` and leaves notes intact.

For example, with [Account Web running](README.md#commands) on 6010, reuse the directory printed above.
Use the same Storybook ID, globals, viewport and records in each round. The command below assumes Bash
and a primary checkout with its Git directory at the root.

```sh
review="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/.temp/design/connected-apps"
task screenshots -- --origin http://127.0.0.1:6010 --story pages-account-account-security--owner \
  --locale zh-Hant --theme light --width 390 --width 1280 --receipt --out "$review/01-current"
task design-review -- connected-apps
```

Open `review.html` locally. Switch viewports and rounds, then open images at full size. Capture notices
include failures, missing files and overflow leads. Inspect diagnostics and rerun the affected case once its
cause is understood. Use direct image viewing for interaction crops and prototypes, record them separately
in the journal and identify simulated behavior. Never count a failed render, a generated gallery or a story
count as visual review. Use [the catalogue](storybook.md) for normal visits and adverse examples.

## Ownership and independent critique

Before starting another writer, check for a distinct decision and bounded write surface, a working preview,
and someone who can examine the output. Share servers for the same source and read-only references.
Coordinate a limited set of preview processes for different source revisions. Hold additional writers when
rendering, review or integration is behind. Resolve shared issues once at their owner.

1. **Inspect.** Look at both first screens, the full composition and difficult regions at normal size.
   Describe what you see before reading the implementation. Follow the destination and return.
2. **Decide.** For structural changes render real alternatives on the same input. Record the cost of each
   and the strongest counterexample to the chosen one. Inspect labels, density, rhythm and interaction in
   context. Check overlay focus and return, consequential states and long or unavailable data where relevant.
3. **Refine.** Reopen the revised screen and walk the decision. Keep a short history of findings, rejected
   attempts and the observation that resolved each one. Update the next action after every discovery.
4. **Challenge.** For substantial work, give another reader the task, starting state and images before the
   rationale. Hide round labels when comparing. Can they identify the target, predict the effect and recover?
   Send specific discrepancies to the same owner. Review the correction and the integrated journey.
5. **Hand off.** Record the revision, story IDs, context, images, interactions actually performed, open limits
   and next owner. Keep Storybook, mounted native evidence and [release qualification](release.md) distinct.
   Put lasting decisions and representative states at their product owners. Leave temporary evidence local.
