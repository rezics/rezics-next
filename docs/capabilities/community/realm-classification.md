# Classifying discussions in a Realm

A writer reports a problem with a translation model. A reader follows that model to the
report. A maintainer moves the report from **Questions** to **Bugs** and confirms the
affected model. How many communities, copies of the model and conversations does this need?
One of each. The opening reference, section and confirmation are three different
[relationships](../catalogue/relationship-model.md) with their own correction rules.

Use a **Realm** for the people who govern a forum and its publication place. Keep one
**Thread** for the conversation. Use a **field** for a question the Realm wants answered
about that Thread. A required single choice can organize sections. Optional multiple choices
can organize tags. Both use the same operations. A forum may have either, both or neither.
A section name alone supplies no identity outside its field.

[Reader guide](../../products/community/realms.md#find-discussions-in-a-realm) ·
[Discourse comparison](../../research/communities/forum-replacement.md) ·
[Acceptance cases](../../areas/content/classification.md) · [Release scope](../../products/scope.md#public-systems)

## Choose the source

A forum can offer all three paths to the **same** model. Start with the edit that should
remove the connection.

| Reader's question | Authority | If the writer edits the opening |
| --- | --- | --- |
| Where did writers link the model? | The primary Subject or an explicit Subject reference on the current opening. Index the distinct original IDs directly. | The primary Subject stays. A removed optional reference stops qualifying. |
| Which references did managers verify? | A manager's approval of a field option tied to that exact linked Subject and opening revision. | Any new opening revision ends approval. Re-adding the link does not restore it. |
| Which reports has the group filed under this model? | A direct choice in a field on the Thread. It can concern a model the author never mentioned. | The choice survives until withdrawn or independently ineligible. |

A reply, a link in prose, a matching title and a [designated community](../../../services/kernel/src/content/discussions-contract.md#subject-community-feed)
supply different evidence. None can substitute for an explicit opening reference. Use the
Post as the subject of a decision that concerns only one contribution, such as accepting an
exact answer revision. A section move keeps the opening, replies, author and publication place.

## Define a field

In **Manage Realm → Discussion classification**, give each field one source, a stable identity,
a selection limit and admitted options. An option can name an existing Subject directly. The
Realm governs its use here. The Subject keeps its owner, type and ID everywhere else. For a
term that has meaning only in this workflow, give the option a local label.

An option can carry a short public description. Explain when to use it. Two Realms can
name the same model, one for translation questions and another for performance reports.
Changing the instructions preserves existing choices and leaves the model untouched.

| Example field | Source and choices | Who can change it? |
| --- | --- | --- |
| Section | Required direct choice of Questions, Bugs or Announcements | Writers can choose Questions or Bugs. Entering or leaving Announcements requires management. |
| Topic | Optional direct choices of shared Concepts | The writer, an authorized delegate or a manager, subject to any rules on combinations. |
| Affected product | Direct choice of an AI model, exact release or software product | A manager for any restricted option. |
| Verified translation | Approval of a linked Book or Person | Managers after publication, while the exact opening is current. |
| Triage | One optional local choice designated as status | Managers only. Every option must be restricted. |

These are examples. The installation supplies no mandatory vocabulary. A Book, Person or model
is already a Subject. Only create a Concept when it represents a concept in its own right.
The same Subject can answer different fields. Retiring and recreating an option gives it a
new identity even when the spelling or Subject is identical.

A parent groups choices within its field. A reader can include descendants. A child does not
add a second selection or consume another slot. Restrictions on a parent apply below it.
A rule on a combination can protect **Bugs + Confirmed** even if either is otherwise available.
Both entering and leaving the combination require management, whichever field changed.

A required field needs an unrestricted path at configuration time. A shared Subject can
later become ineligible. The path then disappears for writers, including any local child.
A group that needs uninterrupted filing can keep an unrestricted local branch such as
**Other**. A group that accepts reports only for named products can omit it. If every
ordinary path disappears, a manager must repair the policy. A draft cannot waive the rule.

## Ask from a populated selection

After the visible discussions and before paging, offer **Ask about** for a current
[selection](../../../apps/web/src/community/realm-community/managed-start.tsx) with an explicit
opening Subject disclosed on that page. A row, section, approval or search term cannot
supply the Subject. The reader can ask on a later page even if more results remain.
Incomplete coverage calls for a retry. See [the glossary example](../../research/product-visits/askhere.md).

Use the same Realm participation decision and publication route as for an empty search.
Keep the submitted filters and order in the validated return. Keep the cursor for the
same reader. Across sign-in, pass the shared selection so the new reader starts at
their own first page. Only the posting form decides which direct choices can still
be offered. The reader writes the question.

## Start from an empty selection

When a current managed result has no rows, no incoming cursor and no continuation,
offer a start under the same [Realm participation decision](../../../apps/web/src/community/realm-home-actions.tsx)
as the header. An explicit opening Subject with a valid publication ID identifies
what to ask about. Direct assignments can suggest filing for an ordinary discussion.
Use the Subject chooser if the reader filtered a section to questions without selecting
an original. A public directory can omit restrictions. Only the current posting form
can supply writable defaults.

The [empty result](../../../apps/web/src/community/realm-community/managed-start.tsx) needs no
additional read. Carry the admitted selection to the existing composer, which checks
the destination again. A finished continuation says nothing about earlier pages.
Incomplete coverage calls for another read. See the [Discourse comparison](../../research/product-visits/realmquestion.md).

## Change a classification

Community owns the Realm, its visibility and who governs it. Access supplies current grants.
Content stores the field definition on the Realm's discussion publication policy and the
decision on the Thread. Resolve the Realm from that Thread and its board. A link, a filter
and the actor's membership in another Realm cannot change the scope.

For a pilot, a platform governor opens [Account Home → Platform administration](../../../apps/auth/home.md#platform-administration),
verifies with a passkey and looks up the tester. Under **Direct product access** grant Realm
discussion classification (`gate:realm_discussion_classification`) and Realm book labels
(`gate:realm_book_labels`) independently. Neither grants a Realm role.
Opening `realm_discussion_directory` allows public discovery of eligible discussions. It grants
neither private capability and cannot make a private Realm public.

1. Read the [posting form or management view](../../../services/kernel/src/content/realm-discussions-contract.md#file-and-change-a-discussion).
   Required fields need a path an ordinary author can take. An approval always waits for a
   published opening. Recheck Subjects and both sides of any protected change when saving.
2. Publish the opening and its initial choices together, including on first publication of a
   saved draft. The author can file a report without the private directory grant. A filtered
   link can suggest unambiguous writable choices. Inspect the destination and actual choices
   before sending. An inherited match, union, exclusion or approval supplies no unique default.
3. To change an existing classification, submit the observed policy, opening and classification
   revisions with the full new set. After publication, the [private read and write operations](../../../services/kernel/src/access/gates/README.md)
   require the platform grant and separate client scopes. Read the current choices with
   `realm:read_discussion_classifications` and change them with `thread:classify`. Both
   require `realm:read`. Include the observed `filingAs` capacity. Preserve unrelated protected choices and
   reject stale or invalid changes atomically. If an existing selection is unavailable, no one
   can safely replace the full set. Restore access or retire the unavailable option before
   trying again.
4. A new manager edits the same decision. Record the operator as provenance. A lost response
   calls for the original command and fresh authority. Read back the current decision before
   showing it as current. A previous receipt cannot restore a withdrawn choice.

### Give someone a filing role

A volunteer should be able to move a misplaced report to **Bugs** without gaining the power to
publish an **Announcement**. In [Resource access](../../../apps/web/src/accounts/resource-access/README.md),
give the participant **Classify discussions** on this Realm. The grant can expire or be revoked.
It neither admits the participant to the Realm nor authorizes the field editor.

| Capacity returned for this discussion | What can change? |
| --- | --- |
| `author` | A current participant can edit ordinary choices on their own opening. |
| `delegate` | A current participant with the direct Realm grant can also file someone else's discussion. |
| `manager` | A Realm manager can change protected options, combinations, approvals and status. |
| None | Show the disclosed choices without editing controls. |

The [filing operation](../../../services/kernel/src/content/realm-discussions-contract.md#delegate-ordinary-filing)
checks the same capacity again. If it changes, reload the discussion before deciding what to do.
Losing a role ends future authority. The report keeps its existing classification.

### Choose who can read

An administrator-only value can appear on a public report. Selecting it leaves reading,
posting and replying permissions unchanged. To run a private club, use a **protected Realm**.
Its members with the required access can use the private directory, search, links and watches.
Even a manager cannot use the public directory for that club. Following a shared filter
never supplies membership. An option that names a Subject still requires a public Subject
readable by this visitor. [Protected Realm checks](../../../services/kernel/src/content/realm-discussions-contract.md#protected-realms)
apply again on return, continuation and retry.

Different audiences within one Realm would need a consistent access decision for the
Thread, replies, revisions, media, search, counts, feeds and notices. A field supplies no
such boundary.

## Track a report

Start with a local **Status** field if a community needs to track reports. A Realm can
designate one optional direct field with a limit of one and only manager-controlled local
options. Choose the vocabulary the group uses, such as **Investigating** and **Fixed**.
A manager can change the choice or clear it. Renaming a label or filing in another field
leaves that decision alone. Retiring the designation ends its notification history. Restoring
it cannot deliver an earlier decision.

Use a [duplicate or related link](../../../services/kernel/src/content/discussion-links.md) to connect
two reports in the same Realm. Both keep their own status. A workaround can be an
[accepted answer](../../../services/kernel/src/content/reviews-contract.md#accepted-answers) while
the report is still open. Each publication place can allow answers on questions, allow them
on all discussions or leave them off, even without any fields. Closing replies is a separate
moderation action. Readers can opt into [changes to answers and status](../../../services/kernel/src/content/notifications-contract.md#notify-a-participant-about-a-decision).

## Find and return to a discussion

**Catalogue types** groups Subjects on the Realm's encyclopedia shelves. **Discussion filters**
works even in a Realm without a catalogue. Start with **Linked subjects** for a writer's
references. Start with **Realm classifications** for the group's fields. Combine them for
**Bugs × opening links to this model**. The same Thread appears once even if several reasons
qualify. Readers can also find discussions missing a choice where the field is fully disclosed.

Share a field directory to explain how **Section** works, or a filtered list to show the
reports in **Bugs**. A directory can include choices with no discussions yet. Following
one asks for matching discussions visible to that visitor. On a Realm with accepted answers,
a mark confirms access to the exact selected reply. Its absence says nothing about other
replies or whether a bug has been fixed.

Apply the selection before paging. Keep directory progress separate from discussion progress.
An empty page with a next step is unfinished. A partial index cannot prove absence. Share the
selection without private cursors. Returning to the discussion list requires a current read as
the returning visitor. [Web navigation](../../../apps/web/src/community/realm-catalogue-navigation.md#realm-discussions-and-categories)
and [bounded reads and repair](../../../services/kernel/src/content/realm-discussions-contract.md#repair-managed-discussion-classifications)
describe the two paths.

| To return to… | Use |
| --- | --- |
| The exact reply containing a phrase | [Search across the selected discussions](../../../apps/web/src/threads/navigation.md#search-replies-across-discussions). Follow the hit to its Post and version. |
| The next part of one conversation | Its [reading position](../../../services/kernel/src/content/thread-reading-contract.md). Reading one reply need not mean reading the rest. |
| New publications in a whole place or any of up to 32 direct choices | A [watch](../../../apps/web/src/threads/board-watch.md#choose-the-scope). Overlapping choices qualify one publication once. |
| A combination such as unanswered questions linking a particular model release | A [private saved view](../../../services/kernel/src/content/discussion-views.md). Save the selection and order. Choose separately whether to subscribe to matches. |

Every reader opens a shared selection with their own access. A private view name,
subscription, reply search phrase and reading position stay with the reader.

## When the Realm speaks about a book

A club can also [endorse a genre or topic for a Book](../../../services/kernel/src/community/docs/book-labels.md).
Here the Book can belong to many clubs' lists, so the curating Realm is explicit on the
decision. Changing a Thread's section, switching the [catalogue reading](../catalogue/context.md#realm-context),
changing a [personal rating](../../../services/kernel/src/rating/docs/personal-questions.md) or losing
a member cannot withdraw that endorsement. Each changes a different fact.
