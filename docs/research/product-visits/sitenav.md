# Can a reader return to the second occurrence in a public notebook?

[Current contract](../../capabilities/knowledge/public-notebooks.md#read-and-cite-one-note)

**Use a public notebook when a short, fixed reading order matters and the reader
needs to cite one observation independently.** In the second of three notes, two
sections called *Calibration* both say “The recorder stopped at midnight.” The
first concerns an upper gauge. A classmate asks for the lower gauge. Sending
the notebook reveals the other assignments. Sending a link to the paper alone
leaves the classmate to guess which occurrence matters.

The [anthology](anthology.md) already let a guest move between documents.
[Replacing a note](republish.md) already gave a curator an explicit correction
path. In the earlier Web reader I could reach station 42 and copy a citation for
the paper. I had to leave the ordered reading to choose a passage. The unresolved
case was returning to that passage **within** the assignment.

## What the public pages showed

I followed these public links without signing in. Publisher controls come from
the linked instructions. I did not operate a publisher account.

| Visit | What I saw or read | Decision for a reader |
| --- | --- | --- |
| [Obsidian Help on customization](https://obsidian.md/help/publish/customize) | At phone width I followed *Publish your content* to the [publication guide](https://obsidian.md/help/publish/publish) and used Back to recover the customization address. The guide to customization describes reordering within folders and hiding an already published item in navigation. | Keep browser history. Hiding a navigation entry and withdrawing a publication have different effects. A REZICS curator can order notes across private parents, so there is no authorized folder breadcrumb to display. |
| [Notion Sites publishing](https://www.notion.com/help/public-pages-and-web-publishing) | I followed *Up next* to [site customization](https://www.notion.com/help/edit-and-customize-your-notion-sites). Its paid header options separate breadcrumbs, search and adding a page. The publishing guide describes heading anchors, automatic updates and subpages published by default with permission controls. | Keep chapter position and local search distinct. A link to one article gives no basis for finding a containing notebook or including other pages. The notebook order must arrive in the link. |
| [Quartz File Explorer](https://quartz.jzhao.xyz/features/explorer) | Selecting *Sorting* in the table of contents added [#sorting](https://quartz.jzhao.xyz/features/explorer#sorting) to the same page. The page also showed backlinks. Its footer identified Quartz v5.6.0. | Let a reader choose a heading without leaving the paper. Keep visible paragraphs reachable too. The recorder sentence has no heading of its own. Do not fetch backlinks or open a linked document to index its text. |

I also opened the [Blendle handbook example](https://www.notion.so/Blendle-s-Employee-Handbook-7692ffe24f07450785f093b94bbe1a09)
from Notion’s publishing guide. My visit ended at a sign-in form. I could verify
neither a chapter nor a way back inside the handbook. The public link in the
guide alone cannot establish anonymous access or explain why it was unavailable.

I separately inspected the [Quartz v4.5.2 transformer](https://github.com/jackyzha0/quartz/blob/v4.5.2/quartz/plugins/transformers/toc.ts#L33-L55)
([MIT](https://github.com/jackyzha0/quartz/blob/v4.5.2/package.json)).
It resets a slug generator per file, visits headings up to a configured depth
and records text, depth and slug. That gives a useful per-page outline. I infer
that a newly inserted, identically titled heading can change which occurrence
receives an earlier slug. I did not build Quartz or observe this change on its
hosted site. The curated reading can instead bind a block to one exact publication.

## Try both ways back

Use the [constructed Web examples](../../../apps/web/src/stories/content/knowledge/public-notebook.stories.tsx).
These records are independent of the public visits above.

1. Open **Repeated passages**. Use **Find a passage** in note two. Filter for
   `recorder` before paging. Positions 46 and 49 repeat the sentence. The nearby
   gauge lines distinguish them. **Headings only** with the search cleared
   offers two calibration stops. Neither filtered order supplies a new identity.
2. Choose 49. Read the preceding line, then open **Passage 49**. For the classmate,
   copy the passage link. It pins the whole public paper at the lower observation.
   The classmate can read the rest of that paper. The link omits the class order,
   the search and the upper observation's address.
3. For your own return, bookmark the notebook page. Advance to note three and
   use Back, or open **Lower gauge** directly. The reader should land on the same
   observation and still be able to return to position two in **Contents**.
4. A missing passage leaves the admitted paper readable. A withdrawn publication
   leaves a gap. A fragment from the original paper on a corrected selection
   opens Contents. Choosing the corrected paper deliberately reveals the 2%
   estimate. The original selection still asks for the report that said 12%.

In the signed-out desktop and phone examples, opening the exact passage link
from the notebook showed the standalone title. **Go to cited block** focused
the lower observation. Back restored the same block in note two with the
curator’s navigation. A recipient with just the copied link lacks that history.

**When the choice reverses.** A field station posts one address at both gauges.
The lower recorder is replaced, and tomorrow's crew must see the new operating
procedure at yesterday's address. Even an exact link to the right occurrence
would keep opening the retired instruction while it remained public. Use a
publisher-maintained page with a tested update path. A notebook can document
what the class read, subject to continued publication. It cannot discover a
replacement procedure from a standalone link.
