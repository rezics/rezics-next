# Who can maintain the second shift manual?

[Current contract](../../capabilities/knowledge/access.md#when-a-contributor-leaves)

**Use the collaboration pilot for an editor leaving a notebook with an active owner.**
Ask the next editor to open the correct document and save a real correction before
withdrawing the old grant. Keep a team wiki if the team needs an accountable owner on each
page, automatic review reminders or continuity after the notebook owner's account closes.

Imagine two notebooks called *Harbour operations*. The winter archive still has a *Shift
manual*. So does the summer notebook, once for each pier. Lin is leaving after the summer
rota changes. Marin can read the north pier manual. A useful handover preserves the rota,
the next job and a working path back to that particular draft. A list of colleagues with
the word “Editor” beside their names settles only part of that question.

## Compare the operations

**Outline.** I inspected the source of [v1.14.1](https://github.com/outline/outline/releases/tag/v1.14.1).
This release uses the [Business Source License 1.1](https://github.com/outline/outline/blob/v1.14.1/LICENSE),
with a future change to Apache 2.0. It is source-available. In the
[collection API](https://github.com/outline/outline/blob/v1.14.1/server/routes/api/collections/collections.ts)
the user and group membership lists have separate pagination. Removing a user checks authority
to manage users, deletes that user's membership and removes them as a collection owner.
The [collection policy](https://github.com/outline/outline/blob/v1.14.1/server/policies/collection.ts)
checks writability and team conditions before the membership branch of `updateDocument`.
There, either an individual or a group membership can satisfy the required permission.
For REZICS this argues for showing both routes and distinguishing role changes from actual
ability to write. Copying collection ownership semantics would change the account boundary.

**Notion.** The public [wiki guide](https://www.notion.com/help/wikis-and-verified-pages)
describes a page creator becoming its initial owner, changing owners and notifying them when
verification expires. The separate [sharing guide](https://www.notion.com/help/sharing-and-permissions)
explains why a wider permission can prevail over a narrower direct setting. I would keep the
two questions separate here too. The next person to check the rota is an editorial choice.
Writing their name into the manual cannot establish an account grant, an accepted assignment
or a future reminder.

**Yuque.** From the public [help centre](https://www.yuque.com/about/help) I opened the
[personal edition permissions guide](https://www.yuque.com/yuque/ng1qth/gxy3gk).
Its illustrated knowledge-base permissions view distinguishes management, editing and reading.
Collaborators at that level can reach the documents beneath it. The guide also describes
adding a collaborator to one document alone and setting document visibility independently.
The warning about the breadth of a notebook invitation matters here. A link to the north pier
manual still leads to a decision about **every** draft in its notebook.

These are public documentation and source observations. I did not operate a signed-in
competitor workspace. The following is my assessment of the local Web pilot.

## Follow the handover

1. **Lin leaves instructions.** Follow the notebook link at `/knowledge/notebooks/{notebookId}`. Open both same-name
   placements if needed and read the pier and season. On the north draft, **Prepare handover**
   shows the notebook and document IDs. Write the unfinished job, preview it with the manual
   and save the revision. Reopen the document and give the owner its private link. The link
   follows the current draft. It carries neither a grant nor the text. An editor has no access
   to the owner's roster through this action.
2. **The owner checks the audience.** Match the notebook ID in **Manage collaborators**. **Review editors** can show a Realm on the first page and Lin on the
   second. Follow the member link with the Realm manager. Look up Marin by exact handle.
   Continue to the direct role even when the first page shows no match. Decide whether a
   direct Editor role is warranted if Marin leaves the Realm tomorrow.
3. **Verify on return.** A lost reply requires the same command key. After acknowledgement,
   a failed roster read requires only a read retry. Follow the account again and compare the
   observed role with the intended change. Ask Marin to use their own client to update the
   rota, save and reopen it. Only then review Lin's removal and recheck both people. An
   inaccessible membership list leaves group access unresolved. A direct removal cannot
   establish that Lin lost all access.

The [workspace examples](../../../apps/web/src/stories/content/knowledge/knowledge-workspace.stories.tsx)
use separate, in-memory editor and owner visits. They exercise the real editor and owner panel.
The [native cases](../../../services/kernel/test/content/knowledge-collaboration.test.ts)
separately describe revoked access, stale revisions and expired membership. A mounted fixture
cannot establish cross-account delivery, retention after erasure or release readiness.

## A case that changes the recommendation

Marin should update the north pier rota but must never see the south pier staffing notes.
Even if Marin already has a direct Reader role, upgrading it allows revisions on both piers.
If the Realm grants editing, downgrading the direct role cannot fix that either. Stop and
reassess the whole notebook audience. Where the documents must stay together and access has
to differ, prefer a tool with document-specific collaboration such as Yuque's documented
personal-edition path. Reconsider when both manuals can safely share an audience or the
material has been separated and the independent grants verified.
