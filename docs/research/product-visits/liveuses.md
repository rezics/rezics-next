# Which survey follows the ferry timetable?

[Current contract](../../capabilities/knowledge/references.md#live-links-to-this-page)

**Use live links to check who follows a changing page.** On Sunday, the writer
copies the timetable section from *River survey* into its own page.
They add the new reference to the parent draft and save it. On Monday the
timetable changes. The survey still relies on the timetable, even though
nobody edited the survey on Monday.

The [copy visit](extractpage.md) ends with a new page and an optional link.
The [saved passage visit](notepath.md) starts with a version. Searching every
version misses this link. It contains a document ID and no version at all.

## What makes an incoming link useful

I read the following public guides and inspected the named source revision.
These observations concern documented interactions and source code. I did
not sign into a competitor workspace.

- [Craft linking](https://support.craft.do/en/organize-and-find/linking) describes
  linking a document or a particular block. A page with incoming links shows
  the sources at the bottom. That placement lets the writer finish reading
  before following a lead. Hiding the control until there are results would
  require Notes to check other documents before the owner chooses a notebook.
- [Notion backlinks](https://www.notion.com/help/create-links-and-backlinks#backlinks)
  connect a page mention to the referring page. The reader can inspect them
  near the title, subject to access. The useful distinction is whose incoming
  links the reader can see. A public timetable gives a passenger no reason
  to know the private survey exists.
- [Obsidian Backlinks](https://obsidian.md/help/plugins/backlinks) separates
  linked mentions from text containing the name. The writer can filter the
  pane and pin its subject. Two ports might have different pages called
  *Ferry timetable*. The name helps narrow a list of known sources but cannot
  establish which timetable a survey used.
- In SilverBullet’s [link projection](https://github.com/silverbulletmd/silverbullet/blob/005e079cd98f218f3c32fad41ce4f58a2d1668c5/plugs/index/link.ts)
  at `005e079c`, the source range supplies a position, the relation carries
  a snippet and derived co-mentions are excluded
  ([MIT](https://github.com/silverbulletmd/silverbullet/blob/005e079cd98f218f3c32fad41ce4f58a2d1668c5/LICENSE.md)).
  That makes each occurrence useful independently. In Notes, a saved
  reference has a source-local ID and may have an attached block. An
  attachment can identify a heading. Quoting the next paragraph as if it
  were the attachment would invent evidence.

## Read one use and resume the draft

In Notes, open *Ferry timetable* and choose **Saved revisions** → **Live links
to this page**. Choose the notebook containing the surveys, then **Find live
links**. The list uses the saved document ID from a live reference. A saved
**Link a note** choice and an imported link resolved to a document use the
same identity. Plain names, unresolved references and parent placement alone
supply no evidence.

If three results are called *Crossing at dusk*, narrow this page by source
title or ID and use **View context**. Step through two uses in the first
source, then check the next source ID. The reader verifies the saved source
revision, digest and occurrence before showing the passage. **Check current
page** reads the private target again. Compare its saved opening with the
claim. A new save since the search is visible. **Return to draft** restores
the editor, including text absent from the saved opening.

The owner pays for one bounded notebook window per request. The
[Kernel read](../../../services/kernel/src/content/knowledge-contract.md#private-document-backlinks)
examines 128 keys at most plus one lookahead. Web requests twenty matching
sources at a time. Listing them fetches no bodies into the browser. An empty
window can still offer **More**. A retry uses the failed cursor. A changed
source requires another selection. Restart after the target advances during
pagination or to catch edits behind the cursor. A sequence of reads cannot
certify every dependency at one instant.

## When the recommendation changes

A safety report quotes Sunday’s last departure as six. The schedule now
says seven. To establish what the report cited, choose Sunday’s **Backlinks**.
A live reference proves only that the report follows the page. It cannot
establish what was visible on Sunday. Keep the version and verified copy
path separate even when both selectors happen to open the same text today.

In local Web examples I saved the parent reference, opened the child from
the notebook outline and checked its saved opening while another line was
still unsaved. A second example exercised a sparse window, a retry, repeated
uses, a changed source and a later target save on desktop and phone. These
were in-memory examples. They establish the reading and return behavior,
without measuring database performance or real account access.
