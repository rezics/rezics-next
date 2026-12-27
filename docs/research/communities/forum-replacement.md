# Can one Realm replace Discourse for public feedback?

[Current contract](../../realm-classification.md)

**Pilot one public Realm for feedback. Keep Discourse where moving a topic must change
who can read it.** Suppose a moderator moves a report from **Bugs** to a staff-only
**Security** section. In a Realm, reserving that choice for managers controls who can
file the report there. Changing the label leaves access to replies, exact revisions and
attachments unchanged. A protected Realm has its own governance. Refiling the Thread
cannot move it there.

This review compares [Discourse at 0251c030a](https://github.com/discourse/discourse/tree/0251c030af58829c98771eb4434427f2b7f71fde)
([GPL-2.0-or-later](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/README.md#copyright--license))
with the linked REZICS sources. Read the [live sample and source analysis](forum-classification.md)
for the distinction between a section, a tag and their intersection.
It traces Web callers, mounted routes and fixture definitions. Live availability and
capacity remain unverified. Solved, Assign and Topic Voting are optional plugins.
[First public scope](../../scope.md#public-systems) defers watches, pins, slow mode
and the moderator workbench.

## Follow one report

**Find the section as a guest — conditional.** Discourse tests [anonymous intersections](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/spec/requests/tags_controller_spec.rb#L622-L653)
and [counts excluding private children](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/spec/requests/categories_controller_spec.rb#L152-L180).
An installation can open [shared read-only discovery](../../../services/kernel/src/content/realm-discussions-contract.md#read-a-shared-discussion-link)
for public Realms. It starts closed. The [Web reader](../../../apps/web/src/community/realm-community/classification-visit.ts)
keeps the visitor's credential even on a public route. A denial ends that read. Sharing omits
cursors. The public reader omits assignment rules and management metadata.
The private directory and field editor
require a separate [account grant](../../../services/kernel/src/access/gates/catalogue.ts).
A permitted writer can still obtain the [posting form](../../../services/kernel/test/content/discussion-classification-http.test.ts)
when directory access is closed.

**Browse a section or tag — partial.** The [field directory](../../products/community/realms.md#browse-sections-and-tags)
groups the Realm's choices and local instructions by field. The [field read](../../../services/kernel/test/content/public-discussions-http.test.ts)
can show an unused option without retrieving a single Thread. Follow a choice to its
discussions or include its descendants. The [linked directory](../../../services/kernel/src/content/realm-discussions-contract.md#linked-discussion-subjects)
requires an opening that links the original Subject. Its counts are minimums.
Neither directory supplies exact unread counts per section.

**Post and reply — match.** An authorized participant can
[start a Thread](../../../apps/web/src/threads/discussion-actions.tsx),
[reply or quote a Post](../../../apps/web/src/threads/thread-reading.tsx).
Questions require a primary Subject. Ordinary discussions can omit it.
[Realm participation](../../../services/kernel/src/community/participation.ts) and
[creation rights](../../../services/kernel/src/content/commands.ts) still apply.

**File or move the report — partial.** One Realm can govern both
[sections and tags](forum-classification.md). Its [field editor](../../../apps/web/src/community/realm-management/discussion-fields/README.md)
can define one required section and optional tags. A writer links Model X. A manager
approves that reference on the exact opening revision and independently assigns
“Confirmed” to the Thread. Editing the opening ends approval while the status survives.
A moderator needs [`realm:manage`](../../../services/kernel/src/content/classification-commands.ts)
for manager-only choices.

The [Content routes](../../../services/kernel/src/content/routes.ts) and
[Web reader](../../../apps/web/src/community/realm-catalogue-navigation.md#realm-classifications)
support combined filters, atomic filing and reassignment. A writer can start with writable
defaults, review the real destination and publish. Changing a published selection requires
[private access and classification permission](../../realm-classification.md#change-a-classification)
even when everyone can read it. A manager can move the Thread and leave its replies together.
A [club endorsement](../../../services/kernel/src/community/docs/book-labels.md#review-the-current-pair)
connects a Book and a label on the Realm's behalf. Following that Book into discussions
finds opening references. It says nothing about which writers support the label.

**Find a prior workaround — partial.** The [composer](../../../apps/web/src/threads/new-thread-related.tsx)
compares titles and Subjects against
[up to 20 active public discussions plus pins](../../../apps/web/src/threads/new-thread-related-read.ts).
Within a [managed selection](../../../services/kernel/src/content/managed-search.md), search a literal
phrase in visible titles or opening prose across successive pages, including punctuation
and Chinese text. Authoring suggestions use a separate candidate set. [Reply search](../../../apps/web/src/threads/discussion-reply-search.tsx)
covers four selected Threads at most. A workaround only in a fifth Thread's reply
can escape both. Discourse can [search replies](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/search.rb#L490-L496)
and [filter by tag](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/search.rb#L810-L817).

**Accept a workaround — partial.** `CONTENT_ACCEPTED_ANSWER_PLACE_ID` enables one place,
Global or one Realm. A permitted author or moderator can [select or clear an exact reply revision](../../../services/kernel/test/content/accepted-answer-http.test.ts).
[Public status](../../../services/kernel/test/content/board-questions-http.test.ts) distinguishes
no public replies, replies without a public selection and an answered discussion.
[Questions only](../../../apps/web/src/threads/navigation.md#read-a-question-and-its-status)
is independent. Hiding the selected revision can change the status while newer text
remains visible. The product team still decides whether a fix shipped.

**Find reports with no visible accepted answer in Bugs × Model X — partial.** Solved supports
[category or tag eligibility](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/lib/discourse_solved/guardian_extensions.rb#L5-L43)
and [filtered lists and search](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/lib/discourse_solved/register_filters.rb#L14-L70).
In the configured Realm the [managed list](../../../apps/web/src/community/realm-community/managed-discussions.tsx)
can combine Bugs, a linked Model X and **No visible accepted answer**. A report shows
the marker and matches the [accepted filter](../../../services/kernel/src/content/board-question-status.ts)
only when the exact selected revision is public and readable by this visitor. An ordinary
discussion can qualify. **Questions only** narrows either selection independently.
The [HTTP cases](../../../services/kernel/test/content/discussion-classification-answers-http.test.ts)
cover an account denied a public reply and a restricted revision still accessible
by grant. An unmarked report with ten suggestions and one with no replies can look alike.
The [separate question list](../../../apps/web/src/community/realm-community/discussion-reader.ts)
can identify questions with no public replies. The managed list cannot filter for silence,
count all readable replies or sort by the latest reply. Intersecting two loaded pages can
miss a report.

## Which additional workflows matter?

| Visit | Fit and limit |
| --- | --- |
| Return after a reply | **Match** for [Inbox](../../../apps/web/src/inbox/inbox-page.tsx), mentions, direct replies and explicit read state. The [notice kinds](../../../services/kernel/src/content/notice-routes.ts) omit acceptance and triage changes. Solved can [notify people tracking the topic](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/app/services/discourse_solved/accept_answer.rb#L124-L164). [Email delivery](../../products/community/notifications.md#choose-what-arrives) falls outside the first release. |
| Watch Bugs and Model X independently | **Partial.** Discourse has [category and tag preferences](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/services/post_alerter.rb#L317-L345). [Publication watches](../../../apps/web/src/threads/board-watch.md#choose-the-scope) cover the whole place or up to 32 direct assignments. A new discussion matching two selections qualifies once. Adding Releases preserves the Bugs subscription. An opening link alone, an approval, a filter intersection and moving an older Thread into Bugs supply no such alert. Reply watches remain separate. |
| Moderate a section | **Partial.** [Reports, decisions and appeals](../../../apps/web/src/moderation/README.md) address misconduct. Discourse can [restrict readership or replies](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/models/category.rb#L393-L403) or [hold posts for category review](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/new_post_manager.rb#L82-L145). REZICS filing rules do neither. A protected Realm is a separate place outside the [classification reader](../../../services/kernel/src/content/classification-evidence.ts). |
| Combine duplicates and assign an owner | **Unmet.** A link and [reply lock](../../../apps/web/src/threads/reply-lock.md) leave two histories. Discourse can [merge or move posts](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/controllers/topics_controller.rb#L984-L1057). Assign can [name a user or group](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-assign/app/controllers/discourse_assign/assign_controller.rb#L41-L60). REZICS [case assignment](../../../services/kernel/src/content/report-routes.ts) concerns moderation reports. |
| Count affected people or prioritize requests | **Unmet** for [personal “Me too” declarations](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/app/services/discourse_solved/shared_issue/toggle.rb#L12-L72) and [limited active votes](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-topic-voting/lib/discourse_topic_voting/user_extension.rb#L18-L43). People can [upvote](../../../apps/web/src/threads/thread-reactions.tsx) without reporting personal impact or spending a vote from a quota. |

## Choose a deployment

| Requirement | Decision |
| --- | --- |
| One group, ordinary public conversations, replies and direct Book or model references | Use one Realm. Skip managed fields if the only question is what writers linked. |
| Contributors must pick a section, staff confirm products and visitors share an intersection | Pilot a public Realm with a required direct field, optional topics and a separate approval. Authorize the operators and decide whether to open the read-only directory. |
| Each section has different readers or reply permissions | Use independent Realms only where the groups really have independent governance. Keep the current forum for several visibility regimes inside a single conversation space. |
| The product needs unified duplicate histories, unrestricted reply search, issue ownership, inbound email or per-category review queues | Keep those workflows on their existing service pending equivalent end-to-end behavior. |

This assessment covers a fresh installation. It assumes no transfer of old discussions,
permalinks, notification state, moderation decisions or plugin records.

## What would change the decision?

Run the [public feedback pilot](../../areas/content/classification.md#pilot-public-feedback-in-one-realm)
before deciding which existing workflows can move. On a deployment that intends to open
discovery, compare the same selection as a guest,
an ordinary author and a manager. Recheck each label and opening. Publish, refile, answer
and conceal an answer. Verify the filtered queue and Inbox return with a second reader
on the same installation. Repeat with public browsing closed. A private link or previously
issued cursor cannot reopen it.

The [reader](../../../services/kernel/src/content/realm-discussions-contract.md#cost-of-intersecting-managed-choices-and-opening-links)
seeks the selected groups and can use the ordered Subject path when coverage is complete.
For **Bugs × Model X**, 1,200 newer Bugs before a single matching model link need not
block discovery. The shorter index can locate that one report immediately. A rejected
prefix of 1,200 candidates on **every** eligible path still puts the first match on
request 101 with twelve candidates per request. These are work bounds and examples.
The [answer check](../../../services/kernel/src/content/board-question-status.ts) needs
at most one selected revision per surviving candidate, even without an answer filter.
The Board's separate three-way status can scan batches of 24 hidden replies within one deadline.
[Measure](../../areas/content/classification.md#finish-a-sparse-read) time to the first
match and exhaustion, work per request and backlog after moves. An empty page with a
continuation or incomplete coverage cannot clear the queue.

## Which gaps would block this forum?

Use the existing forum's actual requirements to choose among these independent outcomes.
The public pilot alone cannot establish any of them.

| Required outcome | Lead and contributors | First case that distinguishes it from the pilot |
| --- | --- | --- |
| A section governs access | Community and Content with Accounts and Search | Move a public report into a staff section. A former reader follows the old link and a pending notification. Check the [full readership boundary](../../areas/content/classification.md#finish-a-sparse-read), then try replying as a reader without reply rights. |
| Find a fix anywhere in the selection | Search with Content | Put the only matching phrase in a reply to the fifth discussion outside the chosen four. Find it by section and model, then hide that reply and repeat. |
| Order by activity and identify unanswered reports | Content with Web | Add a visible reply to an older report. It should move ahead of a newer silent report. Hide the reply from one reader and compare order, unread state and counts for both readers. |
| Consolidate duplicate reports and assign an owner | Content with Community | Preserve the writer and exact citations of a moved reply. Follow both previous addresses, retry the move and hand off the resulting issue without duplicating subscriptions or notices. |
| Receive and answer by email | Content with Accounts and delivery operators | Reply to a notification twice through the same delivery retry. Only one reply should appear. Revoke participation before a new reply and verify the refusal. |
| Separate impact from prioritization | Community with Content | Have someone report the same impact twice, withdraw it, spend the last priority vote on another report and try to vote again. Neither action should change ordinary reactions. |
