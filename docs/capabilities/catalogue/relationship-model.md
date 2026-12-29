# Relationships and context

A reader links a book and its translator in a discussion. A reading club recommends the
discussion for the book. Does it also recommend the translator? A pair of links from the
discussion cannot answer that question. The club must identify which recommendation it made.

Use this contract when several products need to explain the same connection. Start with the
smallest claim someone could correct or withdraw independently. Its writer owns its meaning,
change history and disclosure. A shared vocabulary lets readers combine the results without
requiring a common table, a public page for every connection or one permission model.

[Product model](../../products/model.md) · [Resource identity](../../architecture/scale.md#resource-identity) ·
[Catalogue editing](relationships.md) · [Realm classification](../community/realm-classification.md)

## Identify the occurrence

1. **Choose the endpoints.** Keep the original Resource family and ID. A discussion about a
   model can name the [model or its exact release](../../../packages/definitions/catalogue/ai.yaml).
   A review of a release published in a Realm concerns that release. Reviewing the community
   itself would require the Realm's own identity and disclosure rules.
2. **Name the relationship.** Define the permitted source and target kinds, direction,
   multiplicity and allowed qualifiers. The meaning determines whether a Book, Person, model,
   [Concept](../../../packages/definitions/catalogue/classification.yaml) or local option qualifies.
   A display label cannot extend a released property's range. Reuse an existing identity
   directly when the operation admits it.
3. **Decide what can repeat.** A [Collection](../library/collections.md) may include the same
   reply twice with distinct positions and notes. Favorites has one personal membership per
   original key. A catalogue credit can use a role to distinguish two contributions by the
   same person. Keep the instrument, role and language with the occurrence they qualify.
   Two matching statements cannot jointly prove one credit with both qualifications.
4. **Bind the right version.** A recommendation of a conversation can follow its Thread.
   Approval of specific wording must name the exact Post revision. A quoted passage must still
   resolve against that revision. A vote on a classification needs the precise statement.
   Give the occurrence an owner-verifiable reference when another operation addresses it.
5. **Identify the writer and the evidence.** A declaration in a Post belongs to Content.
   A separately sourced, disputable claim about it can enter editorial review. Keep the
   acting account distinct from a represented author or group. Withdrawing one source
   leaves independent evidence intact.

A reader can follow a credit from either end. The inverse describes the same assertion.
A discussion linked to that work can appear in a list of discussions about the author's
books. That path alone gives no evidence the writer mentioned the author.
[Direction, qualifiers and repeated roles](../../../packages/definitions/docs/relations.md)

## What changes with context?

Hold the endpoints fixed and vary one condition. Context in this broad sense describes the
conditions under which a fact is stated, used or read. **Editorial Context** names the
specific Semantic resource that governs acceptance and selection. Several conditions can
apply to the same operation.

| Change | What needs an identity or a binding? | What survives? |
| --- | --- | --- |
| Rate the same book for characterization as well as overall enjoyment | The question is part of the answer key alongside the voter and target. Its meaning, scale and target grain travel together. | Both answers, even if the scores happen to match. |
| Correct the language on one translation credit | A qualifier on that statement. The [released definition](../../../packages/definitions/docs/relations.md#ordering-filters-and-repeated-roles) determines which qualifiers distinguish occurrences. | Other credits, including another role for the same person. |
| Disagree with a genre assignment | A verdict on the exact candidate. Changing the selection takes its own decision on the field or target in that editorial Context. | The candidate, its evidence and other Contexts' choices. |
| File a discussion in a Realm | Resolve the Thread's publication place. Bind an independent classification to its field and Thread if it must survive an author edit. | Other Realms' rules and the writer's own references. |
| Show the club's average | A population on the aggregate. Recompute contributions when eligibility changes. | The original answers and the question that each one answered. |
| Restrict who can apply a value | A rule for the action in the governing scope. Check current authority, including on retry. | Previously attributed decisions, subject to their own withdrawal and eligibility rules. |

Store a distinction in the fact's key when both versions must coexist. Use a separate decision
when the original statement must survive disagreement. Resolve an existing scope from its
authoritative owner. Give a shared policy or editorial view its own identity if it can be
selected, revised or withdrawn independently. A filter or audience used only for reading
belongs to the read. A lone `contextId` would leave these choices ambiguous.

## Put each distinction in the right place

Take one novel, one translator and a reading group. To place a new connection, ask which rows
must coexist and which action could remove just one of them.

| Claim | Distinguishing information | Owner and change |
| --- | --- | --- |
| This translation credits this person | Original Subject, predicate, person and any identifying qualifiers from the definition | [Semantic](relationships.md) keeps the statement and the readings that select it. |
| A writer explicitly links the novel | Opening Post revision and original Subject | [Content](../../../services/kernel/src/content/realm-discussions-contract.md#linked-discussion-subjects) derives the discovery index. An optional link follows the current revision. |
| The forum files the conversation under this novel | Thread, field and option. Its publication place fixes the Realm. | [Content](../community/realm-classification.md#choose-the-source) records an assignment or binds an approval to an exact opening. |
| Our club adopts a genre for the novel | Realm, Book, property and Concept | [Community](../../../services/kernel/src/community/docs/book-labels.md) records the club's own decision. The operator can change without creating another decision. |
| I give characterization a 6 | Voter, original work and the exact personal question ID | [Rating](../../../services/kernel/src/rating/docs/personal-questions.md) keeps one private answer, even if another question has the same caption. |
| The club's average overall score is 8 | Shared question, counted target, eligible population and observation | [Rating](scores.md#which-book-rating-changes) computes a figure. A membership change can change the figure without editing a vote. |

A direct typed link is enough when the question is simply “which discussions reference this
person?” Use an index on the original IDs. Give a separate decision its own record only when
somebody can act on it independently. Use the narrowest owner that can enforce the operation,
including correction, visibility, replay, withdrawal and rebuilding a reverse list.

## Who speaks for a group?

A reader marks a novel as hard science fiction. Before presenting a group label, identify
the strongest claim the available evidence supports.

| Wording | Evidence |
| --- | --- |
| “On my hard science fiction shelf” | The reader's [private Library label](../library/labels.md). Keep its name, membership and counts private. |
| “Proposed as hard science fiction” | A candidate for the book's genre and its sources. |
| “Shown in the club's catalogue” | The club's publication and the [effective reading](context.md#realm-context). An inherited value can appear without a local vote or choice. |
| “Selected by these editors” | An explicit selection of the candidate in that editorial Context. Two clubs can use the same reading. |
| “Supported by these voters” | Eligible ballots on the exact association, with the counted population, participation, threshold and observation time. Silence carries no verdict. |
| “Adopted by the club” | An authorized Realm manager explicitly adopted this association. The decision establishes the club's position. It makes no claim about how many members agree. |

If a club adopts a rule by vote, retain its electorate, cutoff, rule and decision separately
from a live tally. A member leaving tomorrow can change a current average without rewriting
a closed decision. The installed [classification assessments](../../../services/kernel/src/rating/docs/assessments.md#what-a-ballot-establishes)
cover eligible Global associations. A club ballot and a binding referendum would require
additional product rules.

In the installed club flow, open **Categories → Realm labels** on a Book. A manager can
add or withdraw a topic independently of the genre for the same Concept. Another club using
the identical editorial Context can disagree. Read the [pair in either direction](../../../services/kernel/src/community/docs/book-labels.md#review-the-current-pair)
under current access. A shared catalogue entry supplies no implied endorsement.

A Realm can supply several inputs to one visit. It can publish the discussion, select a
catalogue, define a question, supply the population for a figure and govern a classification.
Check the binding for each operation independently. A reader can [join a Realm](../../products/community/realms.md)
without acquiring editorial authority. A Realm can host discussions before choosing a catalogue.
The [question creator, vote audience and counted population](scores.md#which-book-rating-changes) can all differ.

## Trace a change across products

Two readers report a missing chapter in one edition. A manager marks the second report
as a duplicate. The first writer accepts a workaround. An editor proposes a correction
in the Wiki. Ask what should happen if the publisher fixes the edition tomorrow.

| Decision or observation | What identifies it? | What can change independently? |
| --- | --- | --- |
| [Two reports concern this edition](../community/realm-classification.md#choose-the-source) | The edition's original Subject ID on each opening | A writer can remove an optional reference. Neither report inherits the other's references. |
| [These reports describe the same problem](../../../services/kernel/src/content/discussion-links.md) | One directed link from the duplicate Thread to the original in the same Realm | A manager can withdraw that occurrence from either end. Both histories, their citations and their readers stay separate. A related pair has no preferred end. |
| [This workaround answered the question](../../../services/kernel/src/content/reviews-contract.md#accepted-answers) | The selection on one Thread names a specific reply revision | The opening author or a moderator can change the selection under the place's policy. An edit to the reply cannot rewrite the selected version. |
| [The publisher fixed the problem](../community/realm-classification.md#track-a-report) | A direct choice on this Thread in the Realm's designated status field | A manager can change or clear the status without closing replies, removing a link or choosing an answer. |
| [The edition description needs a correction](../../products/knowledge/wiki.md#follow-up-on-a-helpful-reply) | A proposal about the exact catalogue fact can cite a public reply revision | An editor weighs the evidence separately. A later change to the accepted answer cannot retarget that citation. |
| [I want to return to the open reports](../../../services/kernel/src/content/discussion-views.md) | An account's named selection in that Realm | Saving creates no membership for a Thread. Reopening evaluates the selection with current access. A subscription and Inbox delivery preferences are separate decisions. |

Preserve the distinction on the way back. From the edition, say whether the writer linked
it or the conversation came from a designated Realm. From a report, open the exact evidence
or follow the original report. From a proposal, follow its cited version even if a different
reply now answers the question. Check the destination on every path. Losing the right to
follow one path cannot grant access through another.

## Explain a result

A page can combine several admissible reasons. Choose a unit to list or count, preserve the
evidence for each disclosed reason and use the owner's current read to explain it.

| When a reader asks why a discussion appears | Evidence to check | Change that removes this reason |
| --- | --- | --- |
| The writer linked the book | Immutable primary Subject or an explicit reference on the current opening | Removal of the optional reference, withdrawal or lost access |
| It comes from a designated community for the book | Eligible publication place and content kind in the [Subject community feed](../../../services/kernel/src/content/discussions-contract.md#subject-community-feed) | Loss of that designation. A question always needs a direct link. |
| It appears under a [Realm classification](../community/realm-classification.md#choose-the-source) | The field's declared source and current decision if required | Loss of the supporting reference or decision according to that field |
| It concerns a work credited to the person | Both the work link and the exact credit in the selected reading | Withdrawal of either link or loss of disclosure on the path |

List the same Thread once when two reasons qualify. If one disappears, reevaluate the other.
Count separate occurrences when the question asks how many times a chapter was placed.
A [facet](../search/facets.md) enumerates eligible values for a particular query. A saved
filter can name a view across several relationships. Neither establishes a new assertion.
A union, exclusion or multi-step path may have no unique write action.

## Preserve identity and access

Actions declare their admitted families and selectors. A Follow's `targetType` and a reaction's
`targetKind` have action-specific ranges. Viewer action names stay in the operation catalogue.
A live Collection member keeps the original [resource locator](../../../packages/operations/src/collection-target.ts).
For a catalogue Subject use `{ family: 'subject', id }`. For a Library collection use
`{ family: 'subject', id, subjectOwner: 'library' }`. The owner selects the authorization
path. The Subject’s Type and collection capabilities come from the authorized record.
Keep the owner with the ID through bookmarking, copying, exporting and restoring a list.
Never try a second owner when the first withholds a resource. Content resolves the Post's Thread.
A published Conversation uses its public locator. After a merge, preserve the original reference
through canonical presentation and any later split. Never transfer approval of a specific
statement or revision to a replacement by title or redirect.

The [Kernel resource reader](../../../services/kernel/src/resource/reader.ts) charges at most 100
references before deduplication, groups full keys by owner and restores occurrence order,
including withheld positions. [Native readers](../../../services/kernel/src/resource/native.ts)
read a referenced Collection's title without expanding its members. Content batches parent
lookups, checks exact Posts and their ancestry, then rechecks each shared opening. Reporter
history reuses the routed lookup and checks report-specific disclosure independently.

Withhold a lost source from captions, counts, order and explanations. An access dependency
that cannot answer requires retry. It cannot prove absence. For broad reads, check the
[first match outside a page](../../architecture/scale.md#bounded-operations), [coverage and freshness](../search/filtered-lists.md#meaning-and-indexed-observations),
replay and repair in both directions. Rebuild projections from the owners' records. Keep
the underlying operation and its permissions with the owner even if every view uses the same index.
