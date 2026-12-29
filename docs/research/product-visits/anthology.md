# Can a public notebook replace a published reading list?

[Current contract](../../capabilities/knowledge/public-notebooks.md)

**Use a public notebook for a short, ordered reading assignment. Keep a publishing
site for a living handbook.** A curator wants a class to read an attribution,
then its correction. Both sources are called “Translation notes”. A student needs
to cite the correction alone. The deciding question is what a link from last
term should open after the editor changes the text.

## What a guest can actually follow

I visited these public pages without an account. The links below lead to the
pages I followed. Author controls and access changes come from documentation.

| Public visit | What I could do | Decision for REZICS |
| --- | --- | --- |
| [Craft Winter Challenge](https://jbg.craft.me/mziOHkHgWAJb4A) | Open the [second submission](https://jbg.craft.me/mziOHkHgWAJb4A/b/B78CB76F-C582-4992-BDEF-F78667C375A7/Winter-Challenge-Submission-2-Art). The page showed the parent and submission names together. Back restored the collection address. | Keep the order one action away. A public set has no approved parent name, so use Contents and the position in the set. |
| [Obsidian Help on Publish](https://obsidian.md/help/publish/publish) | Follow Permalinks in the site navigation. The [new article](https://obsidian.md/help/publish/permalinks) had its own URL and heading. Back restored the publishing article. | Preserve browser history for readers. Separate a position within the set from a citation to just the displayed version. |
| [Creating a book](https://rust-lang.github.io/mdBook/guide/creating.html) | Next chapter opened [Command-line tool](https://rust-lang.github.io/mdBook/cli/index.html). Its Previous chapter link pointed back to the first page. | Put the next decision at the end of the text. Previous follows the chosen order even when someone arrived at the second item directly. |

The [mdBook v0.4.52 template](https://github.com/rust-lang/mdBook/blob/v0.4.52/src/front-end/templates/index.hbs#L220-L258)
([MPL-2.0](https://github.com/rust-lang/mdBook/blob/v0.4.52/Cargo.toml))
conditionally emits previous and next links for both mobile and wide navigation.
The forward link also requests prefetch. I inspected this version separately
from the hosted documentation. Its [navigation helper](https://github.com/rust-lang/mdBook/blob/v0.4.52/src/renderer/html_handlebars/helpers/navigation.rs#L90-L112)
walks entries with nonempty paths when matching ordinary chapters.

Consider three selections A, B and C. B is withdrawn between opening A and
pressing Next. Treating B like a pathless divider would put C second and hide
the gap. REZICS keeps B in position two because the curator explicitly
included it. Next attempts B, explains why the text is missing and offers
onward navigation to C. An earlier preview cannot supply B's body.

## What publication means

[Craft's publishing settings](https://support.craft.do/en/share-and-publish/publish)
allow the publisher to control page navigation, contents, search and link expiry.
Removing the link leaves the workspace document intact. In REZICS the
[publisher](../../../apps/web/src/knowledge/publication-panel.tsx) controls each
note independently. A guest who removes an item from a new version changes only
that order. There is no separately hosted set for the guest to revoke.

[Obsidian's publication workflow](https://obsidian.md/help/publish/publish)
includes selecting modified notes and expanding linked content. Its
[permalink guidance](https://obsidian.md/help/publish/permalinks) describes redirects.
Both make sense for an evolving site. Here a curator explicitly selects two to
four documents, reviews the exact versions and copies an ordered link.
Following a citation in the body never adds its destination to the set. A
redirect to the latest version would change the student's evidence.

## Walk through the correction

In the [local examples](../../../apps/web/src/stories/content/knowledge/public-notebook.stories.tsx)
the first report credits Elin Park for both printings. The second names Ana Bell
as translator of the second printing. These are constructed records.

1. Open the shared [series](../../../apps/web/src/routes/knowledge/series.tsx)
   as a guest. Distinguish the same titles by excerpt and short revision.
   Read the first note and advance to the correction on the same page.
2. Copy the exact citation. Its destination must identify the second report,
   its publication, revision and source digest. Someone receiving only that
   address learns nothing about the class selection from the URL.
3. Return to Contents. Reverse the order and review it as a curator. Read the
   correction first, then return and copy the new set. The original address
   must still start with the earlier claim.
4. Suppose the publisher withdraws the correction before the student reaches
   it. Keep the position and remove the text and citation. Retry distinguishes
   a short interruption from continued unavailability. A new publication of
   the same revision still fails the original citation. Only a fresh selection
   and review can replace it.

**When the decision reverses.** A lab uses one printed QR code for five safety
procedures and expects a replacement procedure to appear immediately at the
same address. The fifth entry exceeds the set limit. Even splitting the list
leaves the old code pointing at the old citations. Choose a maintained site
with a stable entry point and an update process. This comparison does not
establish that any public site meets the lab's access requirements.
