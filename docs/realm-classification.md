# Classifying discussions in a Realm

A reader follows a model to its discussions. An organizer wants only confirmed reports about
that model. A writer needs to ask about the model without making an official claim. These
visits can use the same target and still need different evidence.

This is the design contract for extending [relationships](relationships.md) to forum
navigation. The next section describes current behavior. The design below it sets out
what a new implementation must preserve. [Release scope](scope.md#public-systems)
and current grants still decide which actions are available.

## What works today

| Starting point | Current evidence and limit |
| --- | --- |
| [Realm discussions](../apps/web/src/community/realm-catalogue-navigation.md#realm-discussions-and-categories) | One publication place per Thread. A discussion can have a primary Subject and other explicit references. A Realm can host discussions without a catalogue. |
| [Catalogue categories](../services/kernel/src/community/realm-categories.ts) | Characters, Works and Concepts group published Subjects by Type. They do not assign a forum section to a discussion. |
| [Discussion tags](../services/kernel/src/content/realm-discussions-contract.md#realm-discussion-tags) | A restricted directory derives from eligible public Concept references on current discussion openings. A reply, prose mention or catalogue decision cannot add a tag there. |
| [Subject community feed](../services/kernel/src/content/discussions-contract.md#subject-community-feed) | A direct link and publication in a designated community can both qualify a discussion. Only a direct link qualifies a question. |
| [Place watches](../apps/web/src/threads/board-watch.md) | Watching a place covers new discussions throughout it. A filtered page needs its own subscription semantics before promising narrower updates. |

A Realm provides the forum's shared membership, moderation and posting authority. Use another
Realm for an independently governed community. Splitting a forum by topic alone would force
a change of publication place for routine recategorization. The [forum comparison](research/communities/forum-classification.md)
records which visits remain missing.

## Choose the source

A **classification field** answers one question about the item being organized. A category
page can group discussions by a primary field. A tag page can list the values of a multi-select
field. Both are views of classified items. A field can exist alongside ordinary author
references to exactly the same target.

Suppose the opening links a book and a model. The author then removes the optional model link.
Decide what that edit should do before choosing storage.

| Source of the classification | What the owner keeps | After the author edit |
| --- | --- | --- |
| Derived from a reference | A rule selecting the admissible current references. Rebuild the index from them. | The model stops qualifying by this path. The book remains. |
| Approval of a particular reference | A separate decision on the exact occurrence, purpose and scope. Bind the revision if approval concerned exact wording. | The decision loses its current basis. Re-adding a link cannot silently reinstate approval. |
| Independent assignment | A decision associating the Thread with the field and value, including its actor and revision. | The model remains assigned until withdrawn or independently ineligible. |

Use the Thread when the result lists conversations. Use a Post when only that contribution
is classified. A correct answer in a reply need not classify the opening. A primary discussion
Subject survives opening edits under [Content's contract](../services/kernel/src/content/discussions-contract.md#subject-publication-by-place).
It has different correction rules from a movable section.

## Define a field

The Realm governs the **use** of a value. A shared Book, Person, Concept, AI model or model
release keeps its own identity and owner. Use a local option with a stable key for a local
workflow state such as “Triaged”. Only introduce a shared concept when it has its own meaning
outside that field. Never convert an arbitrary Subject into a Concept to satisfy a picker.

| Example field | Allowed value | Membership and writer |
| --- | --- | --- |
| Discussed work | Book | Derive the distinct books linked by the current opening. |
| Product | Software product or model | One selection where required. Members may choose admitted products. |
| Topic | Concept | Several optional values. A particular value can require management. |
| Confirmed model | AI model or exact release | Only a manager may add or remove a confirmation. |
| Triage | Local option | At most one status in this Realm. |

These are examples, with no mandatory field names or seeded vocabulary. Reuse an existing
predicate when it already expresses the same claim. A field needs a stable key for independent
rules, meaning or edits. Its definition supplies the source, eligible resource kinds and
values, minimum and maximum selections, and actions. A hierarchy may offer a direct-only or
descendant-inclusive view. Give that choice explicit semantics, cycle checks and bounded
maintenance. A parent match alone cannot create a second assignment on the Thread.

For a Thread with one immutable place, resolve the Realm from Content. Validate any requested
scope against it. For a separate club curating an external resource, record the curating
Realm explicitly and continue checking access to the source. The publisher, editor, curator
and rating population can differ even when all four use the same name.

## Change a classification

Community owns the local field definition and governing policy. Access provides the caller's
current grants. Content owns the classification of its discussion and the Thread's publication
and revision checks. Keep a single current decision per Thread and field for a single choice,
or per Thread, field and value for a multiple choice. Record the acting account as provenance
on a shared decision. An additional administrator editing it should find the same assignment.

1. Resolve the current place, field version, applicable rules and eligible original targets.
   Verify the Thread and affected values. The route, caller-supplied Realm and search result
   supply no authority.
2. Check the requested transition. A rule can restrict applying or removing one value without
   restricting discussion of the target. Use current [Realm capabilities](../services/kernel/src/community/docs/membership.md#realm-read-and-action-authority).
   For a manager-only rule, check `realm:manage`. A moderator title alone is insufficient.
3. Compare eligible old and proposed sets, including rules on combinations. Changing “Other”
   to a particular product while keeping “Announcement” can enter a restricted combination.
   A move requires authority to leave the old choice and enter the new one. Preserve unrelated
   protected values on text edits. Enforce the same checks on bulk, imported and retried changes.
4. Reject invalid cardinality or stale revisions without partial effects. For a required field,
   publish the opening and assignments together. For a move, preserve the Thread, replies,
   author, history and publication place. Reauthorize before returning any previous receipt.
5. Emit the changed keys and source revision from the authoritative write. Replaying a stale
   update cannot restore a withdrawn value. Rebuild indexes from current decisions and
   references. Inspect the result through another authorized reader.

**Permission to file and permission to read are separate decisions.** Ordinary classification
does not silently change who can read, reply or create. A section that governs access needs a
Content policy covering the Thread, replies, exact revisions, attachments, search, counts,
feeds and notices. Keep that behavior unavailable until it can be enforced across all paths.

## Find and return to a discussion

A section and a tag can have similar labels yet give different results. Resolve stable values,
the selected Realm, source rules, inclusion of descendants, intersection or union, order and
viewer before paging. Require the same occurrence when several conditions qualify one fact.
A combined list can count a Thread once and give several authorized reasons for its inclusion.

Use the selected field and value to seek ordered candidate keys. For a multi-field query,
choose a supported ordered source and test all conditions before filling the result window.
A hot value, unrelated growth and a long rejected prefix must each have a bounded next step.
An index is a locator. Recheck current publication, grants, source revisions, assignments,
original and terminal targets before disclosing rows, labels, counts or reasons.

Track directory progress, eligibility within a value and discussion progress independently.
Bind opaque continuations to the viewer, Realm, selection, order and observation. A sparse
window can require more work without proving exhaustion. Preserve the next eligible row and
avoid exposing a hidden key or count. A count based on a few qualifying openings is a minimum.
If progress itself would reveal withheld material, use an authorized prepared result or report
incomplete coverage. [Bounded operations](architecture.md#bounded-operations)

A link can preserve public selection without sharing a private cursor. Opening a discussion
and returning should restore the selection, order and position after fresh authorization.
A composer can prefill unambiguous, writable choices. Show the destination before publishing.
A union, exclusion, approval or inherited parent match cannot silently grant a write or
determine a unique value. A subscription must say whether it covers one discussion, an entire
place or a specific selection and how later reclassification affects delivery.

[Delivery and acceptance](areas/content/classification.md) ·
[Community guide](products/community/realms.md) · [Editorial Context](catalogue/context.md)
