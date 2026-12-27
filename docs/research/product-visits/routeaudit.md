# Can a writer check a branching draft before inviting readers?

[Current contract](../../../apps/web/src/studio/book-structure.md#draft-trials-and-route-inspection)

**Use Studio for preflight on a Narrata draft. Keep Twine for stories that depend on
story-format code.** A writer should be able to go from “the bell goes nowhere” to the
destination field and play back to the bell with the same earlier answers. Seeing every
passage on a map helps with structure. It cannot establish that a particular reader can
see the bell.

## What the authoring tools expose

These are observations from public manuals and source, without running a third-party
editor or uploading a manuscript.

- Twine’s [link editor](https://twinery.org/reference/en/editing-stories/linking-passages.html)
  offers passage names and creates missing passages after a delay. The map draws a circular
  arrow for a self-link. Renaming updates ordinary links, with exceptions for format code.
  [Large Stories](https://twinery.org/reference/en/limitations/large-stories.html) describes
  the cost of rendering a larger portion of the map.
- In Twine [2.12.0](https://github.com/klembot/twinejs/blob/2.12.0/package.json)
  ([GPL-3.0](https://github.com/klembot/twinejs/blob/2.12.0/LICENSE)),
  [story details](https://github.com/klembot/twinejs/blob/2.12.0/src/dialogs/story-details/story-stats.tsx)
  reports passage, link and broken-link counts. The
  [link parser](https://github.com/klembot/twinejs/blob/2.12.0/src/util/parse-links.ts)
  extracts distinct targets and can exclude external links. The
  [empty passage helper](https://github.com/klembot/twinejs/blob/2.12.0/src/util/passage-is-empty.ts)
  considers tags and card dimensions alongside text. These operations answer different questions.
  Two options pointing at the same missing target still require two repair addresses here.
- Twine’s [Test From Here](https://twinery.org/reference/en/publishing/testing.html)
  makes the selected passage the effective opening. The manual warns about skipped setup.
  [Proof](https://twinery.org/reference/en/publishing/proofing.html) renders a chosen format
  for copyediting. We keep simulation separate from replay, and leave proofing prose to the editor.
- In ink v1.2.1 ([MIT](https://github.com/inkle/ink/blob/v1.2.1/LICENSE.txt)),
  [Divert](https://github.com/inkle/ink/blob/v1.2.1/compiler/ParsedHierarchy/Divert.cs)
  reports unresolved targets. [Weave](https://github.com/inkle/ink/blob/v1.2.1/compiler/ParsedHierarchy/Weave.cs)
  follows loose ends through nested flows and checks termination. This distinction informed the
  separate destination and ending reviews. Narrata permits implicit endings and returns, so
  an empty continuation calls for the writer’s judgment.

## Follow one repair

In [Play draft](../../../apps/web/src/studio/narrata-trial-entry.tsx), choose **Check draft routes**.
The opening comes from the trial, including a writer’s temporary override. One private outline
revision and the working copy at this placement determine the result. Reveal details deliberately.
A reader’s map and progress never acquire the report.

Take the [signal desk fixture](../../../apps/web/src/stories/content/studio/narrata-trial-fixture.ts).
Lending the lamp raises trust and exposes the bell. A missing destination appears in the structural
check regardless of visibility. **Edit choice** keeps the sampled inputs through the preceding
decision. Point the bell at the waiting room and apply the change. **Replay after edits** repeats
the loan, then waits for the writer to try the repaired bell. Replay stops early if prior choices
have changed. Run the check again to include the edit. For another chapter, inspect its source
and follow the placement and language link where editable. Its replacement must reach the
outline revision being checked. The first editor cannot see another tab’s unsaved text.

A second trace matters. A lamp on each bank points to the opposite bank. Both have incoming
links, yet neither is connected to the opening. A scan stopping after the first twenty chapters
misses both. The [graph](../../../apps/web/src/studio/narrata-audit-graph.ts) also distinguishes
a later decision in the same chapter that all earlier options bypass. A call reaches its
continuation only if its destination has a structural way back.

## When the recommendation changes

Suppose a whistle increments a counter on every return. After two whistles a switch unlocks.
Treating the first repeated chapter as a dead end would wrongly block the writer. With a zero
increment, the same state can recur and the switch can stay locked. The
[interpreter](../../../packages/narrata/src/trial.ts) can then report a loop with no observed
exit. Change the threshold to forty and a 32-step sample cannot settle the question. Play
manually and keep that route in the inspector. A requirement to prove every combination terminates
would rule out this workflow. So would a Twine macro that chooses a passage by constructing
its name at runtime. Review that story in its actual format.
