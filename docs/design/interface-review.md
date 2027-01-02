# Interface review

Keep [complete journeys](../development/delivery.md#parallel-ownership) with the product area owner across batches. Start with the
[frontend design skill](../../.agents/skills/rezics-frontend-design/SKILL.md). Use the
[product scope](../products/scope.md), owner document and current source. Follow a problem across the host,
shared controls, data contract and examples as far as its cause. Preserve current access boundaries.

## Goal of continuous review

Make REZICS easy to use across its products. A person arriving on a page should recognize the subject,
understand the next action and its consequences, see the result and be able to continue or return without
losing their place. Use the draw to discover overlooked problems, then follow each problem beyond the sample.

- Open the actual populated interface at phone and desktop widths. Read it before studying the component
  names. Notice what competes for attention, what looks actionable, what is missing and what happens to
  ordinary content when names repeat or lists grow.
- Walk the user's task. Put options such as audience at the moment they change an action. Keep a visible
  route to anything a shortcut can do. Supply missing capabilities where the task calls for them.
- [Discuss findings with open outcomes](../development/delivery.md#before-assigning-work) before assigning
  [independent journeys](../development/delivery.md#parallel-ownership). Keep shared causes with one owner across screens.
- Revisit the improved task in context, including a case that could overturn the design. Check the result
  in a second affected use when changing a shared behavior. Retain representative stories people can use.
  Carry unresolved problems forward and prioritize them alongside unsampled areas and maintainer feedback.

## Product owner brief

Give the owner the person's decision, an ordinary starting address and real constraints.
Use the [existing assignment context](../development/delivery.md#visible-dispatch-and-continuity).

As owner, begin with the populated page. Read desktop and phone images before studying the code.
What do you notice first? Can you identify the object and the next step? Compare the decision with a
strong example. Address the most consequential problem you find, even when the original action works.

Use the actual host, shared identity, cover or avatar and controls appropriate to the object. Give the content
and primary action priority. Separate reading from management. Carry the target through editing and return
to the result. Keep guest actions consistent with member actions and request sign-in on use. Follow shared
changes to another real caller. Open the changed page cold and look for anything that still needs explanation.

[Stop at the last decision](README.md#finish-after-the-last-decision) and observe what happens
without another click, reload or copied value. Does the requested result arrive and survive
return? Trace any pause through the owner and other callers, including keyboard and agent
paths. Try a delayed response, a changed target or an interrupted operation. Check for stale
results, lost edits, repeated writes and unnecessary reads. A fallback button alone tells
you little about whether anyone needs to press it.

Review the effect of a control in its caller. For a field, compare its initial label, the changed value and
what the form submits or the route restores. For a command, check its target and what changes immediately.
Dismiss it with the keyboard, follow focus and check that cancelling leaves the original state intact.
For a shared change, check whether the next agent following the [same task](../development/storybook/preview.md#agent-access)
would find the example you would use again.

## Find the next journey

### Draw a batch from deployed Storybook

Run `bun scripts/design-draw.ts 20` once per batch. Open the printed JSON for the deployed commit,
catalogue, story ID and canvas link. Keep the numbered draws together in the primary checkout's ignored
`.temp/design/draw/`. They are the shared local history across worktrees. Resume an unfinished
batch from its file. The links follow the live deployment, so check the revision again at review time.

Each pass gives one turn to each distinct product and sidebar title, regardless of how many
stories share that title. The first two sidebar levels group related titles. Rotate through products and
top-level Web areas with unseen titles in the current pass. Give each one turn before repeating any.
Within each area, pick a title from its least sampled group. Count turns in the current batch too.
A batch ends early only at the end of a pass. New titles join the earliest open pass.
The first visit favors a settled example over a loading screen. When a draw still lands on a transient
state or an isolated control, open its populated caller alongside it. On later visits, try another state
while any remain.
Shared UI participates in the rotation. Inspect a real caller with each component. Interaction-only checks stay
out of the draw.

To include callers and entry points in the same batch, pass the TSV from [the source inventory](#trace-routes-and-callers)
as the second argument after the draw size. The draw lists caller leads for each story and separately samples
a route without a detected example. When Storybook identifies a component, the caller list follows that
component. An empty list invites a check for an unused demonstration or indirect use through a wrapper.
Verify these leads against current source. A story helper or a dynamic path
can hide an existing example. A route stays with its product owner alongside their other findings.

Treat the grouping as a lead. A rename can create a fresh ticket, a broad section can hide multiple
decisions and two sections can share a destination. Follow each pick to the mounted entry, action and
return. Record overlaps and substitute a distinct path within the section when needed. Check the route
inventory below for paths without stories, including redirects and native returns. Assign those directly.

A **draw** records selection only. Mark a journey **reviewed** in its journal after observing the
mounted flow and recording evidence and findings. Mark a finding **resolved** after observing the
corrected behavior on an identified revision. Keep failed renders and open findings in the journal queue
even after the lottery moves on.

### Trace routes and callers

Run `task design-inventory` in the checkout to inspect. Optionally supply saved Storybook indexes by
catalogue ID (`web`, `account`, `ui`, `library`, `vault`, `browser`). Give parallel scans distinct names.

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

Open `*.decisions.generated.tsv` to trace [unnecessary steps](README.md#finish-after-the-last-decision).
Join its source column to the inventory for callers, examples and owners. Start with a polling notice,
a draft action, a manual restart, a second batch, a resume control or two nearby clicks on the same target.
Trace the visible result after the first action. A deliberate toggle, an interrupted read and an ordinary
wait can share the same words. Follow service state even when no label matches.

The detector looks at inline text, English message calls in their own workspace, native controls, guides
and witnesses. It misses computed labels and interactions spread across callbacks. The anchor summarizes
one normalized line. Matching anchors can repeat, and a changed anchor alone says nothing about a fix.
Compare only runs of the same detector. Keep local source references out of shared examples.

Keep decisions in journey journals. Optionally record assignments in `surface-map/assignments.tsv`, one
repository-relative file, journey owner and journal path per line separated by tabs, without a header.
Assigned files move out of the queue. Missing files stay visible. Reruns replace only the named
report, sources and decision leads (default prefix `inventory`). Refresh links from a live checkout after cleanup.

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

For example, with [Account Web running](../development/README.md#commands) on 6010, reuse the directory printed above.
Use the same Storybook ID, globals, viewport and records in each round. The command below assumes Bash
and a primary checkout with its Git directory at the root.

```sh
review="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/.temp/design/connected-apps"
task screenshots -- --origin http://127.0.0.1:6010 --story pages-account-account-security--owner \
  --locale zh-Hant --theme light --width 390 --width 1280 --receipt --out "$review/01-current"
task design-review -- connected-apps
```

Open `review.html` locally. Switch viewports and rounds, then open images at full size.
For a disputed decision, a reader can use `review.html#blind` to hide round names and vary their order.
The viewer keeps that order across widths. Reveal the names after recording the observation.

The viewer starts with the visible screen when all selected rounds have it. Uncheck **Visible screen**
to compare full pages. Earlier full-page captures can show unrelated rows below a fixed phone dialog.
Compare those with other full pages and inspect the real overlay separately. Capture notices include
failures, missing files and overflow leads. Inspect diagnostics and rerun the affected case once its
cause is understood. Use direct image viewing for interaction crops and prototypes, record them separately
in the journal and identify simulated behavior. Never count a failed render, a generated gallery or a story
count as visual review. Use [the catalogue](../development/storybook.md) for normal visits and adverse examples.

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
4. **Decide acceptance.** The journey owner records the revision, what they observed on the mounted
   interface, evidence links and remaining limits in one place. Include the state most likely to expose
   a mistake. When the outcome is supported, hand it off directly. No routine second reader or duplicate
   capture is needed. Keep Storybook, mounted native evidence and [release qualification](../operations/release.md) distinct.
5. **Integrate.** Reuse the owner's decision. Observe only a new interaction between changes that no
   owner could see, such as a shell intercepting focus after a dialog closes. If evidence conflicts with
   a requirement or misses a material state, return that specific gap to the owner. Request an independent
   reading only when a disputed choice would benefit from a fresh interpretation. Give the reader that
   question and the relevant images before the rationale. Resolve the discrepancy once at its source.

## Resume across journeys

Run `task design-review` without arguments to list the local dispatches and journals in
`.temp/design/reviews.generated.md`. Each journey starts without a finding. The owner can index a concrete
observation and the next action or limit against a real commit. Name any additional local edits in the journal.
Use `revisit` for a specific unresolved problem. Use `observed` for the part you saw after correction.
For example, in a checkout serving the named revision, run the appropriate command after each observation.

```sh
task design-review -- connected-apps revisit "$(git rev-parse HEAD)"   "Cancel moved focus to the top." "Return to the review button for the second app."
task design-review -- connected-apps observed "$(git rev-parse HEAD)"   "Escape returned to the second app at 390 and 1280." "Storybook only. Native account changes remain unverified."
```

Each entry appends to the local journey's `findings.jsonl`. The index puts explicit `revisit` findings
first until replaced by an observation. Editing a journal alone never requests a review. The index is
optional and an owner can hand off the journal directly. A finding covers only the named observation.
