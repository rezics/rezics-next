# Which crossing did the writer mean?

[Current contract](../../capabilities/knowledge/references.md#backlinks-to-a-saved-revision)

**Use Notes when a writer needs to check a particular saved claim without leaving
the draft.** Three pages called *Crossing at dusk* can contain four references to
one project page. The writer needs the sentence about the pilot, then the earlier
claim about the lamp, then the unfinished line in the editor. A list of titles
alone cannot answer that question.

## What the other tools make easy

I read the public manuals and the SilverBullet implementation linked below. These
are documented and source-level observations. I did not open private workspaces.

- In [Obsidian Backlinks](https://obsidian.md/help/plugins/backlinks), keep the pane
  attached to one note, filter the mentions and expand a paragraph. The plugin
  separates actual links from occurrences of the name. The useful part here is
  keeping the subject fixed while changing which use is visible. A title match
  cannot establish dependence on the old lamp signal.
- In [Notion](https://www.notion.com/help/create-links-and-backlinks), mentioning
  a page creates the reverse path. Open backlinks by the title to see sources
  available to you. A block link addresses a finer location. Their
  [linking guide](https://www.notion.com/help/guides/creating-links-and-backlinks)
  describes returning to the mention. A writer seeing a private source tells us
  nothing about what a reader can open. In Notes, check the target as public
  explicitly, even when the author can read the private version.
- SilverBullet's [Linked Mention](https://github.com/silverbulletmd/silverbullet/blob/005e079cd98f218f3c32fad41ce4f58a2d1668c5/docs/Reference/Concepts/Linked%20Mention.md)
  describes a line summary under the page. At that same revision,
  [relations](https://github.com/silverbulletmd/silverbullet/blob/005e079cd98f218f3c32fad41ce4f58a2d1668c5/plugs/index/relation.ts)
  carry source ranges and snippets. The [link projection](https://github.com/silverbulletmd/silverbullet/blob/005e079cd98f218f3c32fad41ce4f58a2d1668c5/plugs/index/link.ts)
  takes the start position and leaves out derived co-mentions
  ([MIT license](https://github.com/silverbulletmd/silverbullet/blob/005e079cd98f218f3c32fad41ce4f58a2d1668c5/LICENSE.md)).
  This suggests keeping each occurrence distinct. Notes has a source-local
  reference ID and an optional attachment. Its reverse list has no snippets.
  Opening every source to imitate that summary would disclose unnecessary text.

## Try the return trip

The [Web example](../../../apps/web/src/stories/content/knowledge/backlinks-example.ts)
uses fictional notes and simulated reads. It extends the
[repair visit](linkdesk.md) to answer a reading question before deciding whether
to edit anything.

1. In *The promise and its cost*, leave an unfinished sentence. Open **Saved
   revisions** and the history. Choose **Backlinks** by *A promise at the
   lighthouse*. Find backlinks in this notebook. A different saved version
   can legitimately give no results.
2. Continue past twenty sources. Retry the interrupted page. Filter for
   `dusk`. Three sources remain. One explains the signal and cites the departure,
   another explains what the pilot saw and the last refers to the whole work.
   Narrow to **Explains**. There are three uses. Short document IDs still
   distinguish the titles. The same local reference ID can occur in all three.
3. **View context** opens Mara's interpretation. **Next reference** reaches the
   harbour master's warning. The source mentions a second lamp. **Check saved
   version** shows the earlier one-lamp signal. A live link and an unavailable
   reference in the same source add no occurrences. Another step reaches the
   whole-document attachment. There is no paragraph to infer.
4. Go back one reference. **Check public version** can fail independently.
   Retry to see the disclosed wording. This says nothing about public access
   to the harbour master's note. Closing returns to the inspected occurrence.
   Clear the role filter to check the departure in the first note. **Return
   to draft** lets the writer continue the unfinished sentence.

A source can change while the writer is reading the list. In this example
*Winter lights* changes just before opening. Close the warning to reread the
same page and choose the changed title explicitly. Matching a surviving
reference ID alone would silently skip that decision.

The two checks diverge after an explicit repair. Move just the departure citation
to the latest saved paragraph. The old signal still appears under the old version.
Find the departure from the new version. Its private text now says that Mara could
stay. The public check cannot display it, even though a different revision of that
document is published. The editor still contains the unfinished sentence.

## Where this stops working

Suppose another writer uses the name “Crossing at dusk” as plain text in twelve
notes and inserts a live link in a thirteenth. The project page has been
renamed twice. Even walking every page of exact results misses all thirteen.
For a rename inventory, keep Obsidian's unlinked mentions and check the earlier
names separately. For a writer who remembers only “pilot” in the body, use
[notebook search](../../capabilities/knowledge/README.md) to locate candidate notes.
A body match alone establishes no citation.

The [native operation](../../../services/kernel/src/content/knowledge-backlinks.ts)
owns membership and continuation. The Web filters only this page's metadata.
Stepping through twenty sources costs twenty separate source reads if each has
one occurrence. Reading a second occurrence in one source rechecks that head.
This costs more than a cached snippet but catches changes between inspections.
A frequently repeated need to search hundreds of saved contexts by their prose
would change the recommendation. It would justify evaluating an access-checked
snippet index with its own retention and invalidation rules.
