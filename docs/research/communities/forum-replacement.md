# Can one Realm replace Discourse for public feedback?

[Current contract](../../products/community/realms.md#keep-track-of-feedback)

**Use a Realm when one community shares a reading boundary.** The same design works for
an open feedback forum, a private reading club or a question board. A reader can find a
workaround in a reply, an author can accept it, and a manager can still leave the product
issue open. When a section must change who can read existing replies or attachments,
keep that workflow on a service that enforces the change.

This comparison uses [Discourse at 0251c030a](https://github.com/discourse/discourse/tree/0251c030af58829c98771eb4434427f2b7f71fde)
([GPL-2.0-or-later](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/README.md#copyright--license)) and the
[observed category, tag and intersection pages](forum-classification.md). Solved, Assign
and Topic Voting are optional plugins. The REZICS links describe implementation contracts
and [functional acceptance cases](../../areas/content/classification.md). A fresh installation
starts with its own [release scope](../../products/scope.md#public-systems), product grants and
publication policies. The comparison assumes no import of old posts, URLs or plugin state.
It makes no capacity or deployment claim.

## Follow one report

### Find the release

A guest opens **Bugs × Translation × Release 2**. Discourse tests
[anonymous intersections](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/spec/requests/tags_controller_spec.rb#L622-L653)
and [counts excluding private children](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/spec/requests/categories_controller_spec.rb#L152-L180).
In REZICS the site must open [public discovery](../../../services/kernel/src/content/realm-discussions-contract.md#read-a-shared-discussion-link)
and the Realm itself must be public. A signed-in visitor keeps their own restrictions.
An admitted member of a protected Realm uses the private route. A public link can never
expose the protected directory.

A Realm can require a single **Section**, allow several **Topics** and use a model release
directly. Its [field directory](../../products/community/realms.md#browse-sections-and-tags)
can include empty choices. [Linked Subjects](../../../services/kernel/src/content/realm-discussions-contract.md#linked-discussion-subjects)
requires a reference on a current opening. A discussion can therefore be filed under a
release without its writer having named it. Decide [which claim matters](../../capabilities/community/realm-classification.md#choose-the-source)
before picking a filter. Directory counts can be lower bounds.

### Check before posting

Discourse can [find replies](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/search.rb#L490-L496)
and [filter by tag](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/search.rb#L810-L817).
Start a report in the selected Realm. The [composer](../../../apps/web/src/threads/authoring.md)
can search the selected discussions for wording in an opening or a reply. An unfiltered
public list also offers a quick comparison with recent titles and Subjects. A draft stays
in place while the writer inspects a result. A comparison sample cannot establish absence.

From the list, [search replies across the selection](../../../apps/web/src/threads/navigation.md#search-replies-across-discussions).
A match can be in a nested reply to the fifth or fiftieth discussion. The reader follows
a continuation through rejected candidates and opens the exact matching Post version.
A copied filter carries no private reply search text or reading position. A reader
returning from the result must still qualify for both the list and the Post.

### File and verify

A reader looking for a printing error can [start a question from an empty selection](../product-visits/realmquestion.md).
Keep the explicitly chosen edition and Realm. An empty intermediate page still
has somewhere to look. A search phrase describes what the reader tried to find
and should stay out of the new post.

An authorized participant can publish from a [posting form](../../../services/kernel/src/content/realm-discussions-contract.md#file-and-change-a-discussion)
without private directory access. A question requires a primary Subject. An ordinary
discussion can omit it. A [filing delegate](../../capabilities/community/realm-classification.md#give-someone-a-filing-role)
can correct the section without gaining control over announcements or the field editor.
A manager can approve the writer's link to the release. Revising the opening ends that
approval. A direct status assignment survives.

### Follow up

Solved has [category or tag eligibility](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/lib/discourse_solved/guardian_extensions.rb#L5-L43)
and [list and search filters](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/lib/discourse_solved/register_filters.rb#L14-L70).
REZICS [configures eligibility per publication place](../../../services/kernel/src/content/reviews-contract.md#accepted-answers).
One Realm can accept answers on questions, another on any discussion, and Global can
leave answers off. A Realm needs no fields to use this feature.

Within the release selection, [check outstanding questions](../product-visits/questiondesk.md).
Distinguish questions with no replies from ones with a discussion but no
visible acceptance. After choosing an answer, return to the same selection.
A watcher can [go straight to replies](../product-visits/replydesk.md)
even if the latest page of other notifications contains none.

Try two hardbacks with the same title. Follow the [accepted reply](../product-visits/editionanswer.md)
from one printing. Its permalink identifies the reply revision even if the
chosen answer changes. The original printing can help the same reader
[choose an edition to correct](../product-visits/correctionchoice.md). Check the
ISBN or publication date before opening the editor. An accepted explanation
alone cannot update either catalogue record. [Follow the proposal](../product-visits/decisiontrail.md)
to see whether the decision changed the displayed value and to reopen the
evidence from the right printing.

Order by activity to find an old report with a new visible reply. Distinguish **no visible
replies**, **replies without a visible answer** and an **accepted answer**. Choosing questions
only is a separate decision. In the [discussion list](../../../apps/web/src/threads/navigation.md#filter-by-replies-and-questions),
a missing marker cannot prove silence. A reader can resume a conversation independently of
when it last received a reply.

An author can accept a workaround. A manager can [mark the report fixed](../../capabilities/community/realm-classification.md#track-a-report)
or withdraw a duplicate link. Neither action edits a Post. An editor can [cite the exact
public reply in a Wiki proposal](../../products/knowledge/wiki.md#follow-up-on-a-helpful-reply).
Accepting a reply never approves an encyclopedia claim.

## Which additional workflows matter?

| Need | REZICS operation | Boundary |
| --- | --- | --- |
| Return to reports for a specific release | [Save a private selection](../../../services/kernel/src/content/discussion-views.md) and separately subscribe. | The view belongs to its reader. A link reruns the filters with its recipient's access. |
| Follow several sections | [Watch a place or direct choices](../../../apps/web/src/threads/board-watch.md#choose-the-scope). Overlap qualifies one publication once. | Discourse [category and tag preferences](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/services/post_alerter.rb#L317-L345) have their own semantics. A watch and a saved query serve different needs. |
| Hear about acceptance and triage | Opt in to [answer and status changes](../../../services/kernel/src/content/notifications-contract.md#notify-a-participant-about-a-decision). Solved can [notify people tracking the topic](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/app/services/discourse_solved/accept_answer.rb#L124-L164). | Inbox checks the current decision. A replaced decision cannot lead a reader to the wrong answer. |
| Organize duplicates | [Link two reports](../../../services/kernel/src/content/discussion-links.md) and optionally [lock replies](../../../apps/web/src/threads/reply-lock.md). | Discourse can [move or merge posts](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/controllers/topics_controller.rb#L984-L1057). REZICS preserves both addresses, authors, citations and histories. |
| Discuss one edition in two clubs | Open [the edition's discussions](../../../services/kernel/src/content/discussions-contract.md#subject-community-feed). A direct reference and a designated community can both explain a result. | A [club's book label](../../../services/kernel/src/community/docs/book-labels.md) and an individual's [rating question](../../capabilities/catalogue/scores.md) each have their own owner. |

## Choose a deployment

| Community | Start with | First distinction to demonstrate |
| --- | --- | --- |
| Reading club | A protected Realm, book and edition references, and questions if wanted | A former member loses private results even with a saved link. A second club keeps its independent labels and answers. |
| Product feedback | A public Realm with one required section, optional topics, release references and one manager-controlled status | A volunteer corrects a filing. A manager marks a duplicate. The author accepts a workaround before the product is fixed. |
| Knowledge community | A publication place with answers enabled, with or without classifications | A cited public reply remains the same version after an edit. A proposal goes through editorial review. |

## What would change the decision?

Walk through [the same report as different readers](../../areas/content/classification.md#pilot-public-feedback-in-one-realm).
Try the [first match beyond an empty page](../../areas/content/classification.md#finish-a-sparse-read).
Compare a member and a former member. Check the [independent relationships](../../capabilities/catalogue/relationship-model.md#trace-a-change-across-products)
before adopting a workflow. A public or private grant, a notification preference and an enabled
answer policy each require a separate decision.

## Which gaps would block this forum?

Keep these requirements separate from ordinary classification. Revisit a row only when
a community actually needs the outcome and can operate it.

| Required outcome | Why it changes the decision |
| --- | --- |
| Different audiences inside one Realm | Discourse can [restrict reading and replies](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/models/category.rb#L393-L403). Moving a Thread between REZICS sections leaves access unchanged. Separate Realms suit independently governed groups. |
| Prepublication review | [Discourse category review](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/new_post_manager.rb#L82-L145) needs a staffed queue. [Reports and appeals](../../../apps/web/src/moderation/README.md) address published conduct. |
| Assign and hand off product issues | [Assign](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-assign/app/controllers/discourse_assign/assign_controller.rb#L41-L60) names a person or group. A status field has no assignee. Keep product work with the issue owner. |
| Count people affected or allocate a voting budget | A [personal impact declaration](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/app/services/discourse_solved/shared_issue/toggle.rb#L12-L72) and a [limited priority vote](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-topic-voting/lib/discourse_topic_voting/user_extension.rb#L18-L43) require separate rules. An upvote proves neither. |
| Operate by email, require exact category totals or automate moderation | Inbox, bounded directories and direct grants cannot promise mail replies, full population counts or automated governance. |
