# What should survive a switch between products?

[Current contract](../../product-entries.md#choose-the-right-owner)

A reader can enter through an edition, leave to discuss a disputed translation, then
open a private bookmark. These visits share an identity for the edition. They have
different readers, return points and consequences. A competent replacement needs to
preserve all three. The examples below use product manuals and published designs.
The last column describes a question to try in REZICS. It does not certify a release.

## Find the right destination

[Nextcloud's interface](https://docs.nextcloud.com/server/stable/user_manual/en/webinterface.html)
places shortcuts beside the logo, separates them from a personal dashboard and groups
search results by app. [Notion's guides](https://www.notion.com/help/guides) give people
another way to navigate by the work they want to do. The
[GOV.UK task list](https://design-system.service.gov.uk/components/task-list/) uses short
links and explicit statuses for work that can span several visits.

Borrow the distinction between choosing a tool and fetching personal work. Someone
looking for a loan should see a route to Loans before the first read of their copies.
There is no universal completion order here. Progress belongs to a reading session,
publication or other actual task. A guest opening a direct link must see which actions
need an account. The link itself cannot carry the sender's private selection.

In **Products → Imports**, type CSV and [choose the source](../product-visits/openfile.md).
A Goodreads import adds shelf statuses and leaves history and copies behind.
A Letterboxd diary needs a viewing date.
For a [Notion spreadsheet](../product-visits/tablemove.md), open **Research table**
and choose **Import CSV**. In Notes you can start there directly. Repeating the
import adds rows. **Open table file** replaces the table from a JSON backup.

Try finding the same field observation in three places. A [memo tag](../product-visits/tagdesk.md)
can identify the survey even if the label never appears in the text. In your
[own notebook](../product-visits/pagebody.md), find the saved instruction and
[move the checked task](../product-visits/blockwrite.md) with its steps.
In a [public notebook](../product-visits/sitenav.md), bookmark the passage to keep
the reading order. Send the passage link to share the whole note without that order.

| Existing product | Evidence to inspect | What could go wrong on the next visit? |
| --- | --- | --- |
| [Search](../../products/knowledge/search.md) and [Catalogue](../../products/knowledge/catalogue.md) | Solr documents [facet counts](https://solr.apache.org/guide/solr/9_8/query-guide/faceting.html) separately from [grouped hits](https://solr.apache.org/guide/solr/9_6/query-guide/result-grouping.html) | A title has two editions. Filter by translator. Can a reader tell which edition matched, what the count describes and why clearing the filter restores the other? |
| [Geo](../../products/knowledge/geo.md) | OpenStreetMap's [data layer](https://wiki.openstreetmap.org/wiki/Data_layer) leads from geometry to objects. [Changeset comments](https://wiki.openstreetmap.org/wiki/Good_changeset_comments) describe the edit | A pin moves while the visitor is reading. Can they return to the same place, inspect the evidence and share the destination without disclosing their own location? |
| [Wiki](../../products/knowledge/wiki.md) and [Sources](../../products/knowledge/sources.md) | [Wikidata references](https://www.wikidata.org/wiki/Help:Sources) attach evidence to statements. [MediaWiki history](https://www.mediawiki.org/wiki/Help:History/en) and [diffs](https://www.mediawiki.org/wiki/Help:Diff/en) identify changes | A correction cites an accepted answer that later changes. Which revision supported the proposal? Which statement did the editor actually change? |
| [Saved items](../../products/personal/saved.md) and [Follows](../../products/community/follows.md) | [Mastodon post actions](https://docs.joinmastodon.org/user/network/) distinguish saving a post, favouriting it and amplifying it | Save one reply. Can its owner tell? Does removing it change any follow, rating, reading position or copy? |
| [Footprints](../../products/personal/footprints.md) and [Achievements](../../products/personal/achievements.md) | [Nextcloud Activity](https://docs.nextcloud.com/server/stable/user_manual/en/activity.html) filters events by source. [Moodle badges](https://docs.moodle.org/405/en/Using_badges) carry award criteria | Two devices log the same session. Which event can be corrected, and what criteria govern recognition in a particular community? |

## Tell participation from authority

- [Questions](../communities/accepted-answers.md) and [Forums](../communities/forum-replacement.md)
  have implementation comparisons with Apache Answer and Discourse. Keep an accepted
  revision distinguishable from the current answer and a topic label separate from the
  right to read it. Try a visible reply that nobody has accepted.
- [Zulip topic following](https://zulip.com/help/follow-a-topic) and
  [read state](https://zulip.com/help/marking-messages-as-read) describe separate
  decisions. A member who reads a [message](../../products/community/messaging.md) on a
  second device should still know which future [notifications](../../products/community/notifications.md)
  they requested. A mention can remain important in a muted conversation.
- [Mastodon moderation controls](https://docs.joinmastodon.org/user/moderating/) let
  someone act for themselves and report a problem to others. Follow a disputed
  [review](../../products/community/reviews.md) into [moderation](../../products/community/moderation.md).
  Check the exact content reported, who can still see it and whether a personal mute
  survives the moderator's decision.
- [GitHub organization transfer](https://docs.github.com/en/organizations/managing-organization-settings/transferring-organization-ownership)
  and [app authorization review](https://docs.github.com/en/apps/using-github-apps/reviewing-and-revoking-authorization-of-github-apps)
  separate administrative continuity from personal access. After a publisher changes
  owners, check the [organization](../../products/platform/organizations.md), the
  [developer integration](../../products/platform/developers.md), the former member's
  [account](../../products/platform/accounts.md) and its [named addresses](../../products/platform/paths.md)
  individually. A public byline alone proves none of these grants.
- The [Mastodon profile](https://docs.joinmastodon.org/user/profile/) can label an
  automated account. The [Model Context Protocol](https://modelcontextprotocol.io/specification/2026-07-28)
  describes the tools a client can invoke. An [automated author](../../products/platform/automated-accounts.md)
  needs a visible operator. A private [agent](../../products/platform/agents.md) needs
  a bounded choice of material. Check both when a human publishes selected output.

## Keep local work intact

Start with the [task comparisons](../product-visits/replacement.md) to decide
what needs to survive. A student switching browsers may want three different
things from the same reading session. A [Study file](../product-visits/deckmove.md)
can move questions and due dates to the same account.
A [translation note](../product-visits/readingnotes.md) stays in the original
browser. A reader can resume [an author’s letters](../product-visits/issuequeue.md)
at the saved place while individual issues appear unread again.

Inspect a gap in a serial on a second device. [Chapter marks](../product-visits/chapterqueue.md)
stay with the browser. An [episode checklist](../product-visits/episodeplan.md)
belongs to a particular viewing session. A count of three can mean 1, 3 and a special.
Neither opening a chapter nor visiting an episode records completion.

Before sending a file, check what the recipient can keep. An [EPUB proof](../product-visits/proofbook.md)
can contain unpublished prose. A [profile draft](../product-visits/showdraft.md) includes
both saved and proposed links. Withdrawing a publication or changing the profile
cannot recall either file.

| Client | Reference operation | Boundary to exercise |
| --- | --- | --- |
| [Local Editor](../../products/applications/local-editor.md#replace-a-name-across-chapters) | [VS Code and Zettlr](../product-visits/replacepass.md) offer different ways to replace a match. [Disk comparison](../product-visits/markupmove.md) covers changes by another program. | Change Mira in the narration on two pages. Keep the quotation and the star. Can the writer undo the group and review an outside edit before saving? |
| [Connect](../../products/applications/connect.md#move-saved-clips) | [Raindrop and wallabag](../product-visits/clipmove.md) use addresses to recognize duplicates during import. | Restore two annotated copies of one article. Can the reader find the second highlight and share just the passage without sending the private library? |
| [Mobile](../../products/applications/mobile.md) and [Reader](../../products/applications/reader.md) | [calibre's viewer](https://manual.calibre-ebook.com/en/viewer.html) distinguishes bookmarks, highlights and navigation | Open a cited passage offline, return online with a changed release and check whether the reader's previous position remains intact. |
| [Vault](../../products/applications/vault.md) | [KeePassXC's database guide](https://keepassxc.org/docs/KeePassXC_UserGuide) and [Bitwarden's export guide](https://bitwarden.com/help/export-your-data/) describe a working vault and a portable copy | Before leaving a device, can someone identify the selected profile and the scope and recovery requirements of a copy? Use dummy records. |
| [Scripts](../../products/applications/scripts.md) | [Chrome user scripts](https://developer.chrome.com/docs/extensions/reference/api/userScripts) describes browser enablement. [Violentmonkey matching](https://violentmonkey.github.io/api/matching/) distinguishes inclusion and exclusion | Inspect an update that adds another site. Show what will change before the user decides, and keep declining separate from removal. |

## Check a calendar after the plan changes

Compare a [personal loan](../product-visits/loanreturn.md) and a
[club reading](../product-visits/clubcalendar.md). On Monday, import both
files for the same book due on Wednesday. Return the copy and move the reading to Friday.
The loan receipt identifies the reminder to remove. A saved reading plan
can identify the deadline to move. Neither can tell the reader what a
second calendar did with Monday’s files.

Check [the book’s ISBN](../product-visits/shelfscan.md) again. Which copy came back?
If the curator [recreates the assignment](../product-visits/guideupdate.md) on Friday
with the same question, should the student’s private note follow it? Neither the
printing nor the prompt identifies the earlier record.

## Revisit a comparison

Compare two releases again after a change. [Track lists](../product-visits/trackorder.md)
can show another occurrence of one recording beyond the first page. A
[play plan](../product-visits/backlog.md) needs a fresh answer about access when the
device changes. A [model comparison](../product-visits/modelbrief.md) can keep the
same public scores while a new private requirement changes the decision. Can the
next reader see which facts came from the source and which choices were personal?

## Follow one item through delivery

The [Godot asset submission guide](https://docs.godotengine.org/en/stable/community/asset_library/submitting_to_assetlib.html)
checks the licence against the repository. [pretix products](https://docs.pretix.eu/guides/products/)
distinguishes products and variations. Inspect an [asset](../../products/creation/assets.md),
a [template](../../products/creation/templates.md) based on it and a later
[package](../../products/creation/distribution.md). Can a creator distinguish the release
offered for sale from the revision they are editing?

[Medusa fulfillment](https://docs.medusajs.com/user-guide/orders/fulfillments) separates
the order from delivery. A reader buys two items in the [shop](../../products/economy/shop.md).
Only one arrives. Follow each [order line](../../products/economy/orders.md) to the
corresponding access or [copy](../../products/economy/inventory.md). Listing that copy on
the [market](../../products/economy/market.md) must identify which item could change hands.
An [exchange](../../products/economy/exchange.md) fill and a [test market](../../products/economy/predictions.md)
resolution have their own records. Neither a listing nor a bid establishes completion.

Stripe documents [cancellation timing](https://docs.stripe.com/billing/subscriptions/cancel)
and [balance reporting](https://docs.stripe.com/reports/balance) separately. Ask when a
[subscriber](../../products/economy/subscriptions.md) will lose access. Ask which
[sale](../../products/economy/creator-sales.md) accounts for a [wallet](../../products/economy/wallet.md)
entry. Answers need different records. This comparison concerns interface design only.
[Release scope](../../scope.md) still controls availability.
