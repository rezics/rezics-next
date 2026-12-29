# Should an old reading assignment follow a correction?

[Current contract](../../capabilities/knowledge/public-notebooks.md)

**Use a new notebook link for the next class. Keep a maintained site for instructions
that must change at the address already in circulation.** A curator selected four
public notes. The second paper reported a 12% reduction in peak flow. The authors
removed duplicate observations and now report 2% with an interval that includes zero.
Both versions start with the same abstract. Last term's students need to explain
the earlier claim. Next term's students need the correction, in second place.

The [Windows publishing study](../reading-and-writing/windows-publishing.md) asks
what survives a withdrawal and a new publication of identical words. The
[reading visit](anthology.md) preserves a gap. Here the curator has to decide
whether to fill it, and a guest has to get the intended version on a fresh visit.

## What an old address can do

I reopened these public addresses in BrowserOS Neo without signing in. The author
actions below come from vendor documentation. I did not change a hosted page.

- **Craft.** Opening the [older Basics address](https://documents.craft.me/gy4OMeABSTIlUw/b/1B988B2E-B691-499B-82E2-2855983BDA44/The-Basics)
  landed at the [guide root](https://documents.craft.me/gy4OMeABSTIlUw).
  Choosing The Basics there opened a [different block address](https://documents.craft.me/gy4OMeABSTIlUw/b/72A6EAB1-5C42-41E5-A99A-37A6F2945777/The-Basics)
  with a Creating Pages link. Both visits had the same browser title. It would
  be easy to record this as a successful return without checking the destination.
  I could not establish why the original address changed.
- **Obsidian Publish.** I followed [Publish your content](https://obsidian.md/help/publish/publish)
  to [Permalinks](https://obsidian.md/help/publish/permalinks) and used Back to
  recover the publishing guide. At 390 × 844, the [encoded plus signs in this address](https://publish.obsidian.md/hub/00%2B-%2BStart%2Bhere)
  led to a missing page at `/hub/404`. Choosing the site name restored the
  [landing note](https://publish.obsidian.md/hub/00+-+Start+here) and its heading.
  This is an address spelling example. It supplies no evidence of withdrawal.

| Author's operation | What to take from it |
| --- | --- |
| [Craft publication settings](https://support.craft.do/en/share-and-publish/publish) give one document a link, a configurable path and a removal action. Removing the link leaves the workspace document intact. | Keep withdrawal with the publisher. A curator can change a reading order without having permission to change a single source. The guide does not promise a bookmark for the earlier 12% result. |
| [Obsidian's publication dialog](https://obsidian.md/help/publish/publish) separates changed files from unchanged ones. Publishing a removal leaves a local file. Including linked notes can expand the selection. | Review the changed choice and then its place in the complete order. Omit automatic expansion. A reference inside a paper cannot put another document on the syllabus. |
| [Obsidian aliases](https://obsidian.md/help/publish/permalinks) can redirect an old path after a move. | Useful for a living manual. Redirecting to today's 2% result would make the old assignment's question about 12% unintelligible. |

**Open source comparison.** I read the [Quartz v4.5.2 package](https://github.com/jackyzha0/quartz/blob/v4.5.2/package.json)
(MIT), the optional [ExplicitPublish filter](https://github.com/jackyzha0/quartz/blob/v4.5.2/quartz/plugins/filters/explicit.ts)
and the [alias emitter](https://github.com/jackyzha0/quartz/blob/v4.5.2/quartz/plugins/emitters/aliases.ts).
The filter tests the file's publish value. The emitter writes a separate HTML file
for each declared alias with a canonical link and immediate refresh to its destination.
A publisher could therefore admit a new paper and deliberately reuse an old path.
The alias points at the destination page. It contains no copy of the earlier paper.
This is a source inference, without a build, hosting or cache experiment.

## Three ways back to the second note

| Recipient saved | After the publisher corrects the paper | After withdrawal and publication of the same revision again |
| --- | --- | --- |
| Live document address | Opens the current public result. | Can open the new publication. |
| Exact citation or notebook position | Can still show 12% while that publication is admitted. The [guest reader](../../../apps/web/src/knowledge/series/reading.tsx) checks the selected identity. | The earlier citation stays closed. The [selection query](../../../services/kernel/src/content/knowledge-public-exact-selection.sql) requires the active generation and the [public reader](../../../apps/web/src/knowledge/public-read.ts) checks the publication ID. |
| Managed revision reference in another note | Targets the original revision, independently of the notebook order. | Can resolve again if the revision, digest, optional block and current disclosure all match. See [reference meaning](../../capabilities/knowledge/references.md#reference-and-mathematical-meaning). |

The third row follows from the contract. The public notebook never uses a reference
as proof of admission. A sentence the author wrote in another public note may still
mention the old result. Withdrawing a source cannot recall previously delivered text.

In the [signed-out examples](../../../apps/web/src/stories/content/knowledge/public-notebook.stories.tsx),
open **Check correction** and make a new version. Check note two. The first
difference is a removed model statement after 42 stations. Advance to the second
to see both conclusions. Keeping the selection leaves the paper in place.
Replacing it requires another [public comparison](../../../apps/web/src/knowledge/series/publications.ts).
Review the four positions, then open the resulting selection in **Corrected guest**.
Compare the second result with the one in the original visit. These are local
fixtures, independent of the vendor observations above.

I also opened **Republished revision** as a guest. The first note's second
reference named a revision, its digest and the errata block. Next reached a closed
position two, then a readable third note. In the editor I used that reference
address as a proposed replacement for the gap. The passage resolved under a
different publication. The comparison showed the new publication alone and the
old side remained unavailable. After confirmation, the reviewed link named the
whole new publication at position two. This exercises the Web distinction using
a constructed public manifest. It cannot establish how soon a live index changes.

**Counterexample.** Print a QR code on every lab door with today's evacuation
instructions. Correct the assembly point tomorrow. If every printed code has to
lead to the correction, distributing another exact link fails the job. Keep an
address the publisher controls, verify the redirect from the printed code and
check the destination as a guest. A notebook is suitable for documenting what
the lab reviewed on a given date, subject to continued public access.
