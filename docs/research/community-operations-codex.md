# What happens after someone has posted, read or edited?

Source survey of `f346764aeecaa`, 12 December 2026. REZICS already connects discussion,
a shared encyclopedia and reading through a [Subject](../README.md). The largest opportunities
appear when readers come back, when a second person needs to act and when a source changes.

I compared the [public scope](../scope.md), [HTTP inventory](../../contracts/openapi.json), Kernel
handlers and mounted Web routes with the external product guides below. This is a source snapshot,
without runtime observations, traffic estimates or release claims. "Missing" means I could not find
the named end-to-end operation in those surfaces. Later work may supersede a finding. The proposals
do not open a gate, change notification defaults or authorize publication.

## What changed after the survey

The table tracks implementation through the December 12 follow-up. Each link identifies the source owner.
The survey below describes the earlier snapshot. Runtime observations belong in the
[acceptance record](../development/continuous-improvement.md).

| Task | Now connected | Still open |
| --- | --- | --- |
| Find or ask a question | Global and Realm [filters](../../apps/web/src/threads/discussion-filters.tsx) combine opening text, activity order, question kind and supported status. [Ask](../../apps/web/src/threads/discussion-question-entry.tsx) keeps the originating list through Subject Questions. Authors can compare a small public sample locally and save a private opening. | Canonical duplicates, reopening and answer policies for additional places. |
| Return to a discussion | [Unread markers](../../services/kernel/src/content/README.md#private-unread-markers) let a reader mark through or from an exact post and resume on another device. [Saved discussions](../../apps/web/src/threads/saved-discussions.tsx) separates these markers from intentional bookmarks. Readers can search the loaded page, collapse branches and copy an accepted revision. A readable child remains reachable when a deleted public parent has an admitted placeholder. | A sparse window can require another explicit step. New activity in unmarked threads and automatic read tracking have separate semantics. |
| Search and quote a reply | [Search replies](../../apps/web/src/threads/navigation.md#search-replies-in-this-discussion) reads one authorized page at a time. [List search](../../apps/web/src/threads/navigation.md#search-replies-across-discussions) reads up to four chosen discussions in parallel with independent paging. Each match links to the current reply and the matched revision. A writer can insert [selected prose and a revision link](../../apps/web/src/threads/reply-quote-blocks.ts) while keeping the current draft and selected parent. | Site-wide indexing, discovery beyond the displayed discussions and multi-source citation management. |
| Follow several communities | [Private lists](../../apps/web/src/library/following-reading/mixed-reading.md) remember up to eight sets of four followed Realms. Readers can page through the selected sources together, step back up to eight times, return to Latest or retry one source at its failed position. Each visit can [filter titles and previews](../../apps/web/src/library/following-reading/mixed-reading.md#filter-the-current-view) and hide phrases or marked pins per Realm. Place and thread watches, Inbox mute, unwatch and [favorite links](../../apps/web/src/favorites/selected-links.tsx) remain independent. | A single global time order across pages, saved filter preferences and repost distribution. Account mute and block remain deferred. |
| Run a reading group | [Member guidance](../../apps/web/src/community/realm-membership-guide.tsx) offers the current rules and a first action. Managers can [prepare repeated dates](../../apps/web/src/community/reading-schedule-repeat.tsx). Readers can [download a calendar](../../apps/web/src/community/reading-schedule-copy-calendar.ts) and preview one meeting in its Realm's composer. | Automatic recurring posts and invitations require their own lifecycle. |
| Find people waiting for an answer | [Realm activity](../../apps/web/src/insights/participation/README.md) separates openings with no public reply from those without reliable evidence on the selected page. [Related reports](../../apps/web/src/moderation/catalogue-related.tsx) link visible cases for one catalogue target. The [report queue](../../apps/web/src/moderation/workbench-selection.md) can refresh a settled batch after partial success while protecting uncertain commands. | Cross-page response times, team assignments and private case notes. |
| Pause a discussion | A moderator can [lock replies with a reason](../../apps/web/src/threads/reply-lock.md) and reopen the same discussion. The [command](../../services/kernel/src/content/README.md#discussion-reply-locks) also covers first publication of a reply draft. | Splitting a branch or merging duplicates requires preserving old links, audiences and reports. |
| Improve the encyclopedia | [Following](../../apps/web/src/library/following-reading/subject-changes-desk.tsx) shows recent edits to selected entries and keeps review checks for the current visit. [Citation tasks](../../apps/web/src/features/catalogue/encyclopedia-citations.tsx) point to statements whose current sources are explicitly empty. [Name comparison](../../apps/web/src/features/catalogue/encyclopedia-labels.tsx) shows aliases and alternative languages for up to three entries. An undisclosed label remains unknown. [Knowledge comparison](../../apps/web/src/knowledge/public-comparison.tsx) preserves revision and citation details. | Persistent editorial review, independent dispute history and tasks for additional kinds of missing evidence. |
| Revisit a book | [Chapter comparison](../../apps/web/src/books/reader/current-chapter-comparison.tsx) connects an older release to current placement and the next chapter. Readers choose when to change versions. [Catalogue returns](../catalogue/book-discovery-queries.md#a-bounded-native-page) keep filtered lists across tabs and recheck the route when a work disappears. [Preview controls](../../apps/web/src/features/feed/README.md) conceal marked text and images until requested. | Publication and language subscriptions, per-release alerts and optional private progress-aware preview choices. |

## First address the disconnected operations

A book club asks which edition corrected a translation. Someone else has already asked, a reader
can supply evidence, and an editor can update the shared record. Each person needs a way to pick
up the previous person's work.

| User job | Available at the snapshot | Missing step and smallest useful delivery |
| --- | --- | --- |
| Find the previous discussion | [Content](../../services/kernel/src/content/schemas.ts) accepts opening text, question status and four orders. [Global](../../apps/web/src/threads/publication-discussions.ts) and [Realm](../../apps/web/src/community/realm-community/discussion-reader.ts) expose New and Hot. | Offer opening search, recent activity, oldest first and configured question states. Restore the same row, criteria and native cursor from a thread. Let a sparse result continue. Never silently fall back to another community. |
| Ask without repeating someone else's work | The [composer contract](../../apps/web/src/threads/authoring.md#new-thread-destination-and-community-rules) describes a related discussion check. The [current form](../../apps/web/src/threads/new-thread-composition.tsx) does not mount that experience. | Compare locally against a bounded public sample on explicit request. Open one result and return to the unsent draft. A sample cannot establish that a question is unique. |
| Rejoin a long thread | [Private saved positions](../../apps/web/src/threads/actions.md#private-discussion-position), exact reply links, [branch navigation](../../apps/web/src/threads/reply-context.md), watches and Inbox exist. | Find a participant or passage on the current page and jump back. Across visits, a separate private read frontier could offer first unread, new replies and mark unread. An intentional saved place, seen notice and furthest read are three different facts. |
| Turn a reader question into a reusable answer | [Subject Questions](../catalogue/community.md#subject-discussion-and-questions) selects a kind. [Accepted answer and status](../../services/kernel/src/content/README.md#accepted-answers-on-the-configured-board) are tied to one configured place. | Make answer work discoverable where enabled. Later give each eligible place an explicit policy, route duplicates to a canonical question and allow correction and reopening. Keep the exact selected revision, including disappearance after withdrawal. |
| Follow evidence from a disputed answer | [Subject history](../../apps/web/src/features/catalogue/subject-changes.ts), candidates, Context decisions, ordinary discussion and knowledge documents exist. | Let an editor identify the exact statement, discuss a correction and return to the evidence and decision. A popular answer must never become an editorial decision automatically. |

[Discourse topic filters](https://meta.discourse.org/t/filtering-topic-lists-in-discourse/375558)
separate unseen topics from new replies. [Discourse search](https://meta.discourse.org/t/searching-for-content-effectively/273328)
distinguishes opening posts from an entire conversation. [Stack Overflow search](https://stackoverflow.com/help/searching)
distinguishes acceptance from response volume. Its [duplicate workflow](https://stackoverflow.com/help/duplicates)
keeps useful paths to a common answer. [First-question review](https://stackoverflow.com/help/what-is-staging-ground)
offers another option when a community actually has reviewers.

## Larger work by owner

### Content, Accounts and Web — personal control and distribution

- The [shared feedback menu](../../apps/web/src/features/feed/action-bar.tsx) disables Hide and Mute author.
  [Conversation mutes](../../services/kernel/src/content/notice-routes.ts) govern notices. An individual hide,
  a time-limited word filter, an author mute and a two-way interaction restriction have different effects.
  Start with an honest menu and a way to undo a supported choice. Account mute and block are explicitly deferred.
  [X muting](https://help.x.com/en/using-x/advanced-x-mute-options) and
  [reply controls](https://help.x.com/en/using-x/x-conversations) illustrate the separation.
- [Home and Following](../feeds.md) mix sources or select a stream. A reusable multi-Realm reading list with
  include and exclude rules is a different operation from saving a Collection of works. Start with private,
  named selections and predictable order. Recheck access to each source. Compare
  [Reddit custom feeds](https://support.reddithelp.com/hc/en-us/articles/360043043412-What-is-a-custom-feed-and-how-do-I-make-one)
  and [X Lists](https://help.x.com/en/using-x/x-lists).
- [Copying a public reply address](../../apps/web/src/threads/actions.md#shared-post-actions) and authoring
  a reference do not create a repost with a new audience and a reversible distribution record.
  For a club sharing a public discussion, keep one source, add local commentary, separate both sets of replies
  and remove the preview on loss of source access. Require permission in both places. Compare
  [Reddit reposts](https://support.reddithelp.com/hc/en-us/articles/15484385684628-How-to-repost-fka-crosspost-your-community-s-content-to-other-communities)
  and [X reposts](https://help.x.com/en/using-x/repost-faqs).
- The opening query, [Realm author lookup](../../apps/web/src/search/realm-author.ts) and catalogue search serve
  separate needs. A reader remembering a reply, a time range and a person needs a composable query returning
  exact post locators. [X advanced search](https://help.x.com/en/using-x/x-advanced-search) gives useful operands.
  Broader Search requires a scope decision and a current disclosure check on each returned hit.

### Community and Moderation — run the club without an external spreadsheet

- [Public self-join and manager admission](../../services/kernel/src/community/README.md#realm-participation-and-following)
  already exist. An ownership claim is unrelated to applying to join. Consider expiring invitations or an
  opt-in request with pending, withdrawn, accepted and declined outcomes. Before acceptance disclose only the
  intended invitation information. After joining, show a welcome guide, the rules and one permitted first action.
  [Community Guide](https://support.reddithelp.com/hc/en-us/articles/29397982017300-Community-Guide) and
  [community invites](https://support.reddithelp.com/hc/en-us/articles/15484363772820-How-to-use-community-invites/).
- A [reading schedule](../../apps/web/src/community/reading-schedule.ts) records dates, editions and reading
  assignments. A weekly discussion still needs its own opening. A recurring prompt should support preview,
  skip, edit future occurrences and cancel. Recheck the author's grant and source at publication and prevent
  duplicate threads on retry. [Reddit recurring posts](https://support.reddithelp.com/hc/en-us/articles/15484443169556-Scheduled-and-Recurring-Posts).
- A healthy conversation may drift. Slow mode, pins, takedown and erasure do not solve that. Start with a
  reversible lock and a reason, then split a branch or consolidate duplicates within the same audience.
  Preserve old links, report evidence and reply ancestry. Cross-audience moves need a separate policy.
  [Discourse moderation](https://meta.discourse.org/t/discourse-moderation-guide-part-3-managing-content/406266)
  and [GitHub Discussions](https://docs.github.com/en/discussions/managing-discussions-for-your-community/moderating-discussions).
- [Moderator queues and history](../../apps/web/src/moderation/README.md#installed-producer-bindings-and-remaining-limits)
  already cover individual cases, reports against a Realm and appeals. Team handoff needs claim, release,
  internal context, related decisions and scoped response templates. Keep private notes out of reporter receipts.
  [Reddit mod notes](https://support.reddithelp.com/hc/en-us/articles/15484640563860-User-profile-panel) and
  [saved responses](https://support.reddithelp.com/hc/en-us/articles/15484471320980-Saved-Responses).
- [Frequency signals](../../services/kernel/src/content/moderation-automation.md) support human review.
  They do not provide contextual guidance before submission or an appealable held-for-review state.
  Begin with a specific remedy while composing, then consider a held queue only with reviewer coverage.
  [Post guidance](https://support.reddithelp.com/hc/en-us/articles/17625458521748-Automations-Post-Comment-Guidance-Set-Up)
  and [Crowd Control](https://support.reddithelp.com/hc/en-us/articles/15484545006996-Crowd-Control).
- [Discussion insights](../../apps/web/src/insights/participation/README.md) count visible openings with explicit
  coverage limits. A manager asking which first posts went unanswered needs a different population. Link the
  actionable list before adding aggregates for response time, unresolved cases or return participation.
  Avoid inferring readership from requests. [Reddit Mod Insights](https://support.reddithelp.com/hc/en-us/articles/15484468824980-Mod-Insights).

### Semantic and Web — maintain a living encyclopedia

- A per-Subject Changes page can answer what happened to one entry. Editors following fifty entries need a
  scoped recent-changes list, a personal watchlist, a previous/current comparison and a patrol acknowledgement.
  Distinguish acknowledging a review from accepting a candidate. Mark whether a shared change altered this
  Context's displayed value. [Fandom recent changes](https://community.fandom.com/wiki/Help%3ARecent_changes),
  [tracking changes](https://community.fandom.com/wiki/Help%3ATracking_changes) and
  [MediaWiki patrolling](https://www.mediawiki.org/wiki/Help%3APatrolled_edits).
- Separate discussion about a character from the editorial question of why one credit is wrong. Give a
  disagreement a durable link to a statement or revision, evidence, decision and superseding correction.
  Readers without editorial access still get the ordinary Subject experience.
  [Fandom comments](https://community.fandom.com/wiki/Help%3AComments) and
  [MediaWiki talk pages](https://www.mediawiki.org/wiki/Help%3ATalk_pages).
- Give newcomers a short queue of work they can do. Examples include missing citations, missing translated
  labels, orphan entries or withdrawn sources. Explain why the item appeared, what changed and who can accept it.
  Use the existing [catalogue contribution workflow](../catalogue-editing.md). Never interpret incomplete
  observations as evidence of missing data. [MediaWiki newcomer tasks](https://www.mediawiki.org/wiki/Growth/Feature_summary/en)
  and [Fandom special pages](https://community.fandom.com/wiki/Help%3ASpecial_pages).

### Library, Content and Web — bring a reader back for the next chapter

[Updated works](../book-discovery.md), [Continue](../library/continue.md) and [private passage notes](../library/passage-notebook.md)
solve discovery, resumption and annotation. I found no dedicated chapter subscription among the
[notice kinds](../../services/kernel/src/content/notices.ts) or [watch kinds](../../services/kernel/src/content/schemas.ts).
Let a reader opt into a particular publication and language, see the first unread release and silence just that series.
A correction, translation, bonus and first main chapter should not all produce the same alert.
[Tapas subscriptions](https://help.tapas.io/hc/en-us/articles/115004101367-Glossary) illustrate the return loop.

The [reader](../../apps/web/src/books/reader/README.md) can return to Subject discussion from an admitted chooser.
Readers discussing chapter six need a stable occurrence, language and version, with optional private progress
used only to hide spoilers. Never expose progress to other participants. Make the reveal explicit in cards,
notices and previews. [Reddit spoiler tags](https://support.reddithelp.com/hc/en-us/articles/360043035132-What-are-spoiler-tags)
protect the preview. REZICS can go further by distinguishing editions and adaptations.

## Sequencing

Start with the paths the current API can already serve. Next isolate the new facts that need durable
ownership, such as read frontiers, invitations, canonical duplicates and watch preferences. Then consider
policy changes such as cross-community distribution, editorial patrol powers or moderation holds.
Keep first-public books, reports and ordinary participation usable without enabling deferred messaging,
advanced discovery, account blocking, commerce or recommendations. Revisit the
[earlier community survey](community-platform-comparison-codex.md) by operation. Its proposed private
discussion position and Realm reporting paths now have source, so those older gaps should not be assigned again.
