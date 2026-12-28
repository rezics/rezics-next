# What else will the correction publish?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#compare-before-republishing)

**Compare the saved preview with the current public note before correcting it.**
I meant to change 12% to 2%. My saved copy also names the person who checked
the logs. The name belongs in a working note. Updating the public report
would give that name to every reader who opens the live address. My decision
is to cancel, remove the name, save and review the new preview.

In the [reading assignment](republish.md) the curator can choose a newer
publication for a class. That comparison comes too late for this author.
Even a curator who keeps the original selection cannot undo a disclosure
on the author's live page.

## Choosing a file and inspecting its consequences

I read the following public manuals without signing in or publishing anything.
They describe different decisions an author makes during an update.

- [Obsidian Publish](https://obsidian.md/help/publish/publish) groups changed
  files for selection. Linked notes can join the selection and linked media
  can be selected automatically. That saves work for a guide with several
  illustrations. For the flight report I want to know which Subject pages
  can carry this note. Following a link should never enlist another note.
- [Quartz private pages](https://quartz.jzhao.xyz/features/private-pages)
  explains draft exclusion and the option to require explicit publication.
  I also read the [filter in Quartz 4.5.1](https://github.com/jackyzha0/quartz/blob/v4.5.1/quartz/plugins/filters/explicit.ts#L3-L8)
  ([MIT](https://github.com/jackyzha0/quartz/blob/v4.5.1/LICENSE.txt)). It
  accepts a publish value of boolean true or the string “true”. A file that
  keeps the flag can pass both before and after the name is added. That is
  an inference from the source. I did not run a build or identify the version
  behind the documentation site.
- [WordPress revision review](https://wordpress.org/documentation/article/revisions/)
  describes choosing versions, finding changes by markers and inspecting
  highlighted edits before a separate restore. The important saving here is
  skipping a long stretch of unchanged prose. The author already knows which
  two versions matter, so a timeline would add a choice. Restoring an earlier
  private draft could also bring back the incorrect figure.

## One public baseline

The earlier Web preview showed the proposed text and links after the owner
selected **Publication**. Even with the published revision identified above
the preview, the writer had to open another page and line up the passages.
A private history comparison could pick the wrong baseline when several
intermediate saves stayed private.

The [live read](../../../apps/web/src/knowledge/public-read.ts) supplies only
what a reader can see now. The [owner proof](../../../services/kernel/src/content/knowledge-publication-preview.ts)
covers the projected document, owner, notebook, saved head and publication
selection. Compare those two views. Identical titles or revision IDs cannot
justify substituting a reissued publication. The optional comparison can
fail closed without changing who has permission to publish.

## Four stops in a flight log

In the [signed-in Web examples](../../../apps/web/src/stories/content/knowledge/knowledge-publication.stories.tsx)
I opened **Compare correction** at desktop and phone widths. These visits
used constructed responses. I made no live changes.

1. In **Preview publication** I chose **Compare with the current publication**.
   The proposed title adds the month. The language changes from en to en-GB
   and the licence from CC BY-SA to CC BY. The primary Subject stays the
   same. The Night Flight link leaves and a different Subject joins. Its
   short code still identifies the link when a public label is missing.
2. The first difference highlights both percentages. **Next difference**
   passes 24 daily entries and a spoiler to reach block 27. The old wording
   credits the duty officer. The proposed wording names Mira Bell. **Show
   more** let me reach the end of that long paragraph with the keyboard.
3. The last two stops show a removed claim about test flights and an added
   exclusion for cancellations. Both appear at position 28. They have
   different block IDs. A positional comparison would treat them as a
   single edit.
4. **Close comparison** brought back the preview with its spoiler covered.
   **Cancel** returned to the publication controls. There was no publish
   action inside the comparison.

I repeated the visit with a denied public read, a different publication of
the same revision and a changed proof for the saved preview. In each case
the review and confirmation disappeared. The earlier published revision
label alone could not establish that these two views still belonged together.
After the temporary denial I used **Check for updates** and opened a new
preview. The comparison again showed both percentages. With identical
visible text I still had to review a changed licence and Subject links.

## When a site review is better

Suppose the same report accompanies a map and seven linked station pages.
The correction changes a link target and replaces a map with one showing
a precise address. Every visible word can match. I would use a site-wide
selection and inspect each rendered destination and the images before
release. This text comparison cannot clear that update. Even on a single
note the author still needs the full preview and a separate confirmation.
