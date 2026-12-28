# Two corrections to a ferry instruction

[Current contract](../../../apps/web/src/knowledge/history-recovery.md#when-another-writer-saves-first)

**Show the sentence that would survive.** One tab changed “North pier” to
“West pier”. The other changed six to eight. In the [earlier review](parallelnotes.md)
a whole paragraph choice lost either the place or the time. A formatted
paragraph could prevent selective review of the entire draft.

## How much to take from another version

I consulted public documentation and tagged source. No competitor accounts
or private documents were involved.

- [Notion version history](https://www.notion.com/help/duplicate-delete-and-restore-content#version-history)
  lets a writer copy blocks from an earlier version, including on mobile.
  Keep both sources legible at phone width. Taking one complete block still
  leaves the writer to remember the other correction.
- [Craft pages](https://support.craft.do/en/introduction/documents)
  directs the owner of a deleted page to the parent document's history.
  That is useful for recovering structure. Here the structure is intact and
  one change has never reached a saved version.
- [Obsidian Sync](https://obsidian.md/help/sync/troubleshoot#Conflict%20resolution)
  merges Markdown changes when devices diverge. A REZICS page also has block
  identities, rich text and references. A writer should see the proposed
  sentence before deciding whether two plausible edits belong together.
- [VS Code 1.100.0](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/workbench/contrib/mergeEditor/browser/model/modifiedBaseRange.ts#L142-L175)
  orders both inputs' range edits against a shared base
  ([MIT](https://github.com/microsoft/vscode/blob/1.100.0/LICENSE.txt)).
  Notes has snapshots. For a single disputed passage, [compare the ends](../../../apps/web/src/knowledge/reconcile-wording.ts)
  of each edit with the original. Include ambiguous placements of repeated
  text and only offer a combined reading when the two ranges stay apart.

## What the writer can check

In the [Owner Tabs example](../../../apps/web/src/stories/content/knowledge/parallel-writing-fixture.ts)
I edited two independently mounted private drafts with a shared simulated
revision store. At desktop width I used the keyboard to select **Keep both
changes** for the west pier. At phone width I selected it for a second
instruction. The bold **South pier** stayed in place. The sentence now said
nine by the ramp. Only the second of two identical calls gained “Ask for Lia.”

Both visits had replaced “keys”. There were two choices, with the saved
“gate key” selected. I used the result in a draft, undid it, then saved
a tide check from the other tab. The old review stopped without replacing
my draft. After a fresh review I edited “gate key” to “blue gate key” and
saved deliberately. The result kept the new title, tide check and single
live reference. This visit covered Web with synthetic data and the ordinary
owner controls. It did not exercise live synchronization or pilot grants.
