# What can a returning reader still open after publication changes?

[Current contract](../../capabilities/knowledge/public-notebooks.md)

An author publishes **Field guide** (A) and **Tide table** (B) and keeps **Field notes** (C)
private. A links to B. A reader saves the index, bookmarks B and leaves A open. The author
corrects the high tide from 08:10 to 08:40, then withdraws B. Which routes still show 08:10?

Keep the address a reader saved in the evidence. A missing entry can mean the author hid a
navigation item. A broken bookmark can mean the author changed domains. Even a successful
return can lead to the wrong edition of a correction.

## Evidence and limits

Public web inspection on 27 December 2026 UTC. Both [Craft](https://www.craft.do/download)
and [Obsidian](https://obsidian.md/download) offer Windows clients. This study follows the
author's publishing commands and a visitor's web addresses. BrowserOS Neo observations
cover public pages on desktop and selected returns at a 390 × 844 viewport. They cover
neither native client controls nor physical phone use. No sign-in, uploads, purchases
or publication changes. The tide example is synthetic. Vendor documentation supplies
the author actions. The hosted implementations and their cache behaviour were unavailable
for source inspection.

## Craft gives the document a web address

**Observed in BrowserOS Neo.** Two addresses ended in `/The-Basics` under the same
[Getting Started Guide][guide]. Plain web retrieval required JavaScript. After the
browser finished loading, the results differed.

| Entry | Result and way back |
| --- | --- |
| Choose [The Basics][current] under *Get to Know Craft* | The URL contains `72A6EAB1…`. The Basics heading and body appeared. Its [Creating Pages][pages] card opened another level. Browser Back restored The Basics address and heading. |
| Open the [search-indexed address][basics] in a separate tab | The search excerpt described blocks. The browser dropped the entire `/b/1B988B2E…/The-Basics` suffix and showed the guide root and its heading. The guide offered the `72A6EAB1…` link. |
| Open the current link directly at 390 × 844 | The Basics heading and text appeared at the deep address. The browser title still named the guide. |

The old result left readers with a way to find the article, but a check of the browser
title alone would have missed the lost destination. The cause of the different IDs is
unknown. This observation cannot establish deletion, a rename or a general fallback rule.

**Documented path.** The guide’s [Sharing Options][sharing] separates collaboration from publishing.
In [Publishing Documents][craft], the author opens A, chooses
**Share → Publish → Create Link**, then configures its contents list, page navigation and
in-page search. Search engine indexing has a separate control. A [nested page][blocks]
is a block in A. For independent withdrawal in this example, publish B as a separate
document and put its public URL in A. Keep C separate. The [domain guide][domains]
describes making A the home page by clearing its path. A verified host can otherwise
show a missing document at its root. This gives the author a concrete way to build an
index by hand.

| Change | Reader returning to the index | Reader returning to B |
| --- | --- | --- |
| Remove B's ordinary URL from A | Once the edited A is visible, that route is gone. | B still has its own published link. This follows from managing links per document. |
| Change or disconnect the team's custom domain | The old branded home address fails too. Open A's original Craft link. | The domain guide says the old branded address stops working and the original Craft link survives. A literal branded URL still printed in A needs repair. |
| Use **Remove Link** on B | A can still contain the author's label and URL. | Craft documents immediate loss of access through the removed link. The workspace document remains. |

The last row applies equally to a bookmark and a click on the same stale URL. The exact
error screen, automatic repair of internal references and the fate of an already open
tab are unknown. The publishing guide does not establish when a saved 08:40 edit replaces
08:10 for visitors or provide a way to cite the earlier text. Collaboration sync alone
cannot answer that question.

## Obsidian Publish separates selection, navigation and address repair

**Observed in BrowserOS Neo.** The [Obsidian Hub landing note][hub] showed a file
tree, search box and an embedded index under *MOC*. Its *how to contribute* link
opened [CONTRIBUTING][contributing] with a matching heading and instructions.
Selecting *00 - Start here* in navigation restored the [landing address][home]
and index. Direct web retrieval of CONTRIBUTING also returned the instructions.

At 390 × 844, opening the [same-looking path with encoded plus signs][missing]
settled at `/hub/404` with a missing-page message. The search field and site name
remained. Selecting *Obsidian Hub* restored `/hub/00+-+Start+here` and its heading.
This controls for address spelling. Neither prior deletion nor the HTTP response
code follows from the rendered error.

**Documented path.** With a configured site, open [Publish changes][changes], select A and
B under **New** and review the included media. **Add linked** expands the note selection.
A note with `publish: true` can override a folder exclusion, so check C explicitly before
publishing. Set A as the [homepage][site]. Visitors can use the file tree, search,
backlinks and hover previews when enabled. [Navigation settings][nav] let the author
reorder siblings and hide B while keeping it published.

| Author action | Return through the index | Old bookmark or link in A |
| --- | --- | --- |
| Save 08:40 locally | The hosted selection still contains 08:10. | Publishing B under **Changed** updates the hosted copy. The ordinary URL offers no documented choice of the previous text. |
| Hide B in navigation and confirm | The navigation preview loses B. The author's list in A is separate. | Expect B to remain reachable by address. Hiding is a display action. Search visibility was not tested. |
| Move B from `Guides/Tides` to `Tables/Tides` | Publish the moved file and updated A. Explicitly select deletion of the old hosted file. | After removal, the [permalink guide][permalinks] documents a 404 for the old path without redirection. Add the full old path as an alias on the destination to recover that visit. |
| Select published B under **Unchanged** and publish the removal | Unpublished notes drop out of the file tree. A can still mention B. | The [hosted copy is removed][privacy] and the local file remains. A stale cross-link can break. The guide gives no guarantee of immediate eviction from an open preview. |

Two distinct returns matter here. Assigning a permalink redirects the current original
path to it. Moving a file and removing its old hosted path needs explicit attention to
incoming addresses. A locally repaired wiki link cannot update a stranger's bookmark.
Leaving the deletion checkbox clear also prevents the move from proving withdrawal.

## Quartz shows how an index and a surviving link can disagree

Source inspection of [Quartz v4.5.2][release] at [4923aff][commit], for a full build
with ordinary nonempty Markdown pages. No build or deployment was run.

1. The [shipped configuration][config] uses `RemoveDrafts`. For an opt-in comparison,
   select [ExplicitPublish][filter], which accepts boolean true or the string `true`.
   Mark A and B for publication, then clear B's flag while leaving A's link in place.
2. The [build][build] clears its output, collects slugs and parses before filtering.
   The [link transformer][links] records outgoing destinations during that earlier work.
   The [page emitter][page] receives filtered content. The [content index][index]
   takes outgoing links from each remaining file, and [Explorer][explorer] builds its
   tree from index entries.
3. Consequently B can disappear as a page and a tree entry while A still points at B's
   slug. A deliberate [alias redirect][alias] emits HTML with a refresh instruction for
   a surviving destination. Removing B alone supplies no replacement. Whether an old
   hosted file still answers depends on deployment and caching.

This explains a reproducible failure of using index membership as proof of link
integrity. It provides no evidence about either hosted vendor's implementation.

## Which REZICS visit did the reader save?

Source trace at `2fc3ea3b74`. In the [publication panel][panel], **Start a public notebook**
sends the published document, revision and publication IDs to the [series route][route].
The [workspace][workspace] checks that selection, accepts another published note by link
or Subject and reviews the order anonymously. Its [share address][address] carries two
to four distinct whole-document citations in order. Each title opens a separate tab.
A reordered set gets a new address. Removing an entry changes the new set only.
Neither action publishes C or creates a hosted index that the curator can revoke.

Call B's original revision R1 and its publication P1. Record a live document bookmark,
the copied exact link, the ordered set A then B, a Subject result and a managed revision
reference in A. Assume both notes and their Subjects otherwise remain readable.
These are expected results on fresh reads from the [publication rules][owner] and
callers, without a runtime exercise.

| Change | Live bookmark and fresh Subject listing | Copied P1 link and original set | Managed R1 reference in A |
| --- | --- | --- | --- |
| Save R2 privately | Both still select R1. | 08:10 | 08:10 |
| Publish R2 | Live shows 08:40. A stale R1 result is suppressed. R2 may appear later. | Still 08:10 in the same publication generation. A saved P1 result link behaves like the exact link. | Still 08:10. A live reference instead follows R2. |
| Withdraw B | No public body or valid listing for B. | P1 fails. Slot 2 keeps its number and loses title, excerpt and link. A remains readable. | The marker remains without resolved target details. Text the author wrote in A can remain. |
| Publish the very same R1 again under a new publication ID | Live shows 08:10 again. Discovery can catch up. | P1 still fails, even with identical bytes. Repair needs a new selection and review. | R1 can resolve again if its digest and any referenced block match. This is the case to verify. |

The last row turns on what each caller retains.

- [Withdrawal][command] advances the generation. [Exact selection][selection] requires
  a current publication and a selection in that generation. The [reader][read] checks
  a supplied publication ID. [Subject links][result] include it, while [fresh discovery][discovery]
  also requires the candidate to match the current pointer.
- [Pasting a reference][paste] separates publication identity from the stored revision
  target. The [cross-note link][reference] uses that target. [Disclosure][disclosure]
  checks the revision, source digest, optional block and current visibility. A different
  revision containing the same text cannot satisfy R1. See [reference meaning][meaning].
- On tab visibility return, the workspace clears summaries and checks the set in order,
  one document at a time. [Source checking][check] distinguishes a missing selection
  from an interrupted request. Either prevents a new share link during review. This
  bounds a pass to four reads. It cannot recall text already delivered to a reader.

## A check that could change the recommendation

Keep separate labels for a live document, a cited revision and a shared order. Avoid
silently repairing a failed set with the latest publication. That would change a
reader's evidence even if the title stayed the same.

The [existing examples][stories] cover matching titles, withdrawal and interruption.
The remaining question is whether a reader understands why the same R1 works in A
while slot 2 still fails. In a signed-out reader fixture, save all five routes above.
Run the correction and withdrawal, return to the backgrounded index, then reopen each
address in a fresh tab. Compare a new revision with identical text against explicit
republication of R1. Record the displayed time, ordinal, available actions and whether
Retry or a newly reviewed link restores access. Delay the old discovery event until
after withdrawal. It must never restore the old listing. If the old set silently accepts
the new publication, investigate the publication ID check before changing the labels.

For an external follow-up, use an authorized disposable publication. Keep A open while
another session edits B, then compare hover, click, reload and a fresh bookmark before
and after removal. Record whether Craft needs a separate update action and whether
Obsidian retains a stale preview. These observations would determine what warning a
writer needs before sharing a correction.

[guide]: https://documents.craft.me/gy4OMeABSTIlUw
[basics]: https://documents.craft.me/gy4OMeABSTIlUw/b/1B988B2E-B691-499B-82E2-2855983BDA44/The-Basics
[current]: https://documents.craft.me/gy4OMeABSTIlUw/b/72A6EAB1-5C42-41E5-A99A-37A6F2945777/The-Basics
[pages]: https://documents.craft.me/gy4OMeABSTIlUw/b/3690CF61-879C-4312-AB57-8E1EEECC955A/Creating-Pages
[home]: https://publish.obsidian.md/hub/00+-+Start+here
[sharing]: https://documents.craft.me/gy4OMeABSTIlUw/b/899839C6-4C61-461F-936D-638D7EC92284/Sharing-Options
[craft]: https://support.craft.do/en/share-and-publish/publish
[blocks]: https://support.craft.do/en/introduction/documents
[domains]: https://support.craft.do/en/share-and-publish/publish/domains
[hub]: https://publish.obsidian.md/hub/
[contributing]: https://publish.obsidian.md/hub/CONTRIBUTING
[missing]: https://publish.obsidian.md/hub/00%2B-%2BStart%2Bhere
[changes]: https://obsidian.md/help/publish/publish
[site]: https://obsidian.md/help/publish/sites
[nav]: https://obsidian.md/help/publish/customize
[permalinks]: https://obsidian.md/help/publish/permalinks
[privacy]: https://obsidian.md/help/publish/security
[release]: https://github.com/jackyzha0/quartz/releases/tag/v4.5.2
[commit]: https://github.com/jackyzha0/quartz/commit/4923affa7722dfc751f1074348e6dad214fe0c08
[config]: https://github.com/jackyzha0/quartz/blob/4923affa7722dfc751f1074348e6dad214fe0c08/quartz.config.ts#L75-L82
[filter]: https://github.com/jackyzha0/quartz/blob/4923affa7722dfc751f1074348e6dad214fe0c08/quartz/plugins/filters/explicit.ts#L3-L8
[build]: https://github.com/jackyzha0/quartz/blob/4923affa7722dfc751f1074348e6dad214fe0c08/quartz/build.ts#L66-L81
[links]: https://github.com/jackyzha0/quartz/blob/4923affa7722dfc751f1074348e6dad214fe0c08/quartz/plugins/transformers/links.ts#L94-L148
[page]: https://github.com/jackyzha0/quartz/blob/4923affa7722dfc751f1074348e6dad214fe0c08/quartz/plugins/emitters/contentPage.tsx#L72-L85
[index]: https://github.com/jackyzha0/quartz/blob/4923affa7722dfc751f1074348e6dad214fe0c08/quartz/plugins/emitters/contentIndex.tsx#L91-L146
[explorer]: https://github.com/jackyzha0/quartz/blob/4923affa7722dfc751f1074348e6dad214fe0c08/quartz/components/scripts/explorer.inline.ts#L160-L170
[alias]: https://github.com/jackyzha0/quartz/blob/4923affa7722dfc751f1074348e6dad214fe0c08/quartz/plugins/emitters/aliases.ts#L8-L41
[panel]: ../../../apps/web/src/knowledge/publication-panel.tsx
[route]: ../../../apps/web/src/routes/knowledge/series.tsx
[workspace]: ../../../apps/web/src/knowledge/series/workspace.tsx
[address]: ../../../apps/web/src/knowledge/series/address.ts
[owner]: ../../capabilities/knowledge/README.md#writer-and-reader-experience
[command]: ../../../services/kernel/src/content/knowledge-commands.ts
[selection]: ../../../services/kernel/src/content/knowledge-public-exact-selection.sql
[read]: ../../../apps/web/src/knowledge/public-read.ts
[result]: ../../../apps/web/src/knowledge/discovery.ts
[discovery]: ../../../services/kernel/src/content/knowledge-discovery.ts
[paste]: ../../../apps/web/src/knowledge/public-reference.ts
[reference]: ../../../apps/web/src/knowledge/reference-view.tsx
[disclosure]: ../../../services/kernel/src/content/knowledge-disclosure.ts
[meaning]: ../../capabilities/knowledge/references.md#reference-and-mathematical-meaning
[check]: ../../../apps/web/src/knowledge/research/evidence.ts
[stories]: ../../../apps/web/src/stories/content/knowledge/public-notebook.stories.tsx
