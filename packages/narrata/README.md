# Gamebook rules

REZICS uses an ordinary published Book with an entry chapter. Studio writes the decisions, Content
checks the publication, and the reader evaluates one decision per deliberate action. This package
contains the shared TypeScript contract and interpreter. It has no network, database, clock or UI
dependency. Authoring helpers allocate IDs once. Execution has no random input.

- [Author a decision](../../apps/web/src/studio/book-structure.md#interactive-chapter-choices)
- [Play and inspect an unpublished route](../../apps/web/src/studio/book-structure.md#draft-trials-and-route-inspection)
- [Publish the exact chapters](../../services/kernel/src/content/hosted-publication.md#gamebook-releases)
- [Play or read freely](../../apps/web/src/narrata/README.md)
- [Keep private progress](../../services/kernel/src/application-data/README.md#gamebook-progress)

## Chapters and decisions

A top-level Blocks extension holds an ordered [choice](src/choice.ts). The document owns the block
identity and free-reading fallback. The program owns the decision ID, option IDs and rules. A Book
occurrence selects a specific chapter placement, even if its source is reused. An occurrence and a
zero-based decision index locate a passage. The index counts decisions in this publication. It stays
stable when a translation splits a paragraph. Each translation supplies its own title, prose, labels,
disabled reasons, replies and fallback. Executable IDs, order, destinations, selection bounds,
conditions and effects must agree.

The [interpreter](src/runtime.ts) shows the prose up to the next marker. Missing counters read as zero.
Every visibility and availability condition reads the state before the decision. Hidden options are
omitted. Disabled options may supply an explanation. Repeated, hidden and disabled IDs cannot be chosen.
Multi-selection is limited to options that continue in the same chapter. All selected effects run in
document order once, independent of the order of clicks. Integer overflow fails the whole step.

| Outcome | Position after the choice |
| --- | --- |
| Continue | Next passage in this chapter |
| Go to | First passage of the destination, keeping existing return positions |
| Visit and return | Push the next passage here, then enter the destination |
| Return | Resume the last saved position, or finish when there is none |
| End | Finish immediately and discard outstanding return positions |

Finishing a chapter in a detour offers a return after the reader has seen its final prose. A normal
chapter end finishes the story. A decision without enough available choices lets the reader go back.
No transition runs automatically, including a loop to the same passage. Each chapter can contain 64
decisions, with up to 128 options per decision and 32 rules per condition or effect list. The
[save contract](src/save.ts) bounds nesting, nonzero counters and serialized visit size.

## Conditional passages

An author may mark an option for later use. Choosing it records the option under its exact
occurrence in the Book. The interpreter owns the `picked:` keys. Ordinary effects can change
shared flags and counters. For example, two placements of the same passenger register can
remember different signatures while increasing the same count.

Each top-level prose variant has a default and an ordered list of alternatives. The interpreter
uses the first row whose conditions all match the current state. It keeps the source block ID on
the rendered paragraph and preserves line breaks. The ordinary reader shows the default with an
optional list of alternatives. All these words belong to the same disclosed chapter.

Translations must place a group between the same two decisions and preserve its ID, alternative
IDs, order and predicates. The group can move among ordinary paragraphs in that passage.
The compiler accepts up to 64 groups per chapter with 16 alternatives each. The default and
each alternative can contain up to 8,192 characters.

## Branch identity

Visit zero is the opening. Every subsequent visit records the position, return positions, counters,
whether the choice explicitly ended the story, parent visit and selected option IDs. Reading an old
visit restores its state. The next decision appends a child. Earlier paths remain accessible. Server
storage checks ownership, bounds, parent and revision. This private client-computed state can guide
presentation only. It cannot prove an achievement or admit a request for a chapter or other resource.

A visit also records where the reader chose, the transition taken and the last fork with a real
alternative. Calls retain their exact origin step. Returning resumes the caller's next passage
with the state acquired during the visit. A jump to that same chapter starts it again.
The [draft trial](src/trial.ts) records the identities of the chosen inputs and the resulting
transitions. Replay stops at the first incompatible input and checks that the route still ends
at the same decision, return or ending. The Studio inspector can sample
additional paths within a fixed budget.

## The Storm Ledger

The [bilingual pilot](src/storm-ledger.ts) is available at `@rezics/narrata/storm-ledger`.
Its sixteen placements use fifteen source chapters in English and Simplified Chinese.
Follow `stormPaths.arrival` for the rescue, `stormPaths.shelter` for the railway evacuation
or `stormPaths.petition` for the two signatures. The
[publication rehearsal](../../apps/web/tests/native/gamebook-pilot.ts) creates the original
manuscripts, checks a deliberately mismatched translation and issues the correction.
The [reader preview](../../apps/web/src/narrata/storm-ledger-pilot.stories.tsx) also places
the signal desk on an illustrated harbour plan.
