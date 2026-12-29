# Can the next shift keep editing after the owner leaves?

[Current contract](../../capabilities/knowledge/access.md#before-the-notebook-owner-leaves)

**Use the pilot for a planned, consensual handoff of one independent manual.**
Keep a team workspace when the original address, permission history or administrative
recovery after departure must survive. An [editor handover](handover.md) works as long
as someone keeps the original notebook available. Erasing its owner ends that access.

Consider the [second checklist](../reading-and-writing/windows-teams.md). Both piers
call it *Shift manual*. The north pier entry starts with the summer rota. Its children
include twenty gate logs and winter relief contacts. Marin should maintain the rota
under a new account of record. The winter contacts must stay behind. Rin, the current
owner, has permission to give Marin the rota and no other material.

## Three ways a team survives a departure

I read these public sources without entering a signed-in workspace. The comparisons
with REZICS are interpretations of the documented operations.

**Outline protects the last administrator.** In [Outline 1.14.1](https://github.com/outline/outline/blob/v1.14.1/LICENSE)
(Business Source License 1.1, source available), the
[user routes](https://github.com/outline/outline/blob/v1.14.1/server/routes/api/users/users.ts)
separate suspension and deletion. The latter checks authority and asks for confirmation
on self-deletion. In the [User model](https://github.com/outline/outline/blob/v1.14.1/server/models/User.ts),
two pre-deletion checks serialize on the team. One prevents deleting the last user.
The other looks for a different, unsuspended administrator. Two administrators leaving
concurrently cannot both rely on the other being there. It is worth testing a real
successor before departure. REZICS has no comparable team owner for this notebook.
A direct Editor grant cannot protect the private original from account erasure.

**Notion can act after removal.** The [Enterprise transfer guide](https://www.notion.com/help/transfer-content-deprovisioned-user)
starts with a workspace owner in Settings, Members, Recently left users. For an eligible
former member who left fewer than 30 days ago, choose a current recipient, check the
email next to their name and confirm. Previously private pages move under a new page
in the recipient’s private area. Already shared pages stay put with full access for
the recipient and links from that page. Inherited, trashed and already fully
workspace-accessible pages are among the exclusions. This is a useful inventory
model. Applying a former-member operation to Rin’s personal account would give a third
party authority the pilot does not have.

**Yuque keeps a team owner.** From the [help centre](https://www.yuque.com/about/help)
I followed the teams and spaces category to the illustrated
[team member guide](https://www.yuque.com/yuque/rvzzxz/mgo5il). It shows member
search, role changes and bulk removal. It distinguishes administrators, members
and read-only members, allows self-exit and calls out retaining at least one Owner.
The right comparison here is the scope of the team. Even a member who can manage
many documents is a poor substitute for selecting the exact manual and deciding
who may retain it permanently.

## Put one manual through the change

1. **Before leaving**, Rin opens the north pier document and checks the working text,
   notebook, document and saved revision. Under **Document actions**, **Hand off this
   manual** exposes the references and media counts. **Explore children** and **More**
   reveal the winter contacts. No child goes into the file. If the contacts are in
   the manual itself, stop. Reading the draft and retaining a copy are different
   permissions to agree on with the team.
2. **Confirm who receives it.** An empty first page of direct editors can mean twenty
   Readers. Continue and compare Marin’s handle and account ID with the account Marin
   actually used to open the manual. Rin approves one download, then delivers the
   private file separately. Both people must trust that channel. The account ID
   helps prevent a mistake but cannot restrict who reads a downloaded file.
3. **As Marin**, open the original in a separate session. Choosing the file on the
   south pier manual fails even though the titles match. On the north pier manual,
   name a new notebook. Check the source again and confirm creation. Open the result,
   add the first operational update, save and reopen. Return the acknowledgement
   privately. The new editor link goes to Marin’s own copy. A second correction there
   must survive leaving and reopening it.
4. **As Rin**, compare the returned file against this revision and Marin. Confirm the
   destination with Marin directly. Ask a continuing editor to use their own account
   to save and reopen an update at the new address after a separate access review.
   A changed head, missing acknowledgement or inaccessible destination leaves work to
   resolve before exit. The old link still follows the old notebook.

The [Web examples](../../../apps/web/src/stories/content/knowledge/manual-succession.stories.tsx)
use separate in-memory visits and real local files. They can expose an overbroad
selection, a mismatched file, an interrupted restore or a retry that sends another
write. They cannot establish server-side identity, delivery, erasure, live member
access or admission for release.

## When the recommendation reverses

Rin has already left. The only thing Marin has is yesterday’s private link. A colleague
offers a file with the right title and a plausible checksum. Neither the original
owner’s permission nor current access can be established. Leave this unresolved.
For a team that routinely needs recovery in this situation, evaluate a managed
workspace with a documented deprovisioning operation such as Notion Enterprise.
Even there, check the inherited access exclusions before relying on recovery.
