# Which copy of the runbook can the next owner maintain?

[Current contract](../../knowledge/access.md#when-a-contributor-leaves)

**Ask the successor to find the page again and perform the next review.** A working link
alone leaves three questions open. Who can renew a verification? Who can change access?
Will the page survive the original account's departure?

## Two documents called “Closing checklist”

Use a synthetic operations handbook. Siblings 20 and 21 have the same title and opening
paragraph. The first describes last year's process and was edited yesterday to fix a typo.
The second is the active procedure, with a new approval step below the opening paragraph.
Rin owns both. Sam can edit the active page through a team. Its verification expires Friday.
Rin leaves Thursday. Keep a third, private working note outside the team as a control.

On Wednesday, record the handbook, path, permanent page link, reviewed revision, responsible
person and expiry for **21**. Have Sam find it by title and point to the changed step.
Hand off 21 alone. On Friday, open the old link and repeat the search as Sam. Who received
the reminder? Can Sam review the changed step and renew the right page? Can someone still
act on 20, and has the private note stayed out of the team? A recent edit favours the
wrong page. A bulk transfer can include too much or leave 21 out altogether.

I opened the following public pages in BrowserOS Neo on Windows on 27 December 2026 UTC.
The searches below used public help content. The workspace procedures come from vendor
guides and pinned source. I did not sign in, create a workspace, change membership or
exercise a private notification. The dated example is a proposed check.

## Yuque puts the handoff at the knowledge base and team

**Observed.** From [Help](https://www.yuque.com/about/help) I searched for `转让` (transfer).
The results offered content, creator and last-update filters. They included both a
[space administrator guide](https://www.yuque.com/yuque/organizations/gbtgcc) and a
[knowledge base permissions guide](https://www.yuque.com/yuque/organizations/bteh5g#lZqxJ).
Searching for [常见问题](https://www.yuque.com/search?scope=yuque&q=%E5%B8%B8%E8%A7%81%E9%97%AE%E9%A2%98&sence=searchPage&type=content&tab=group&p=1)
showed that exact label as a [document title](https://www.yuque.com/yuque/organizations/ycp99g)
and as the [containing knowledge base](https://www.yuque.com/yuque/qa) under another result.
The position of the link and its destination distinguished the two. This was a collision
between kinds of object. The same-title sibling pair above is synthetic.

**Documented.** [Space search](https://www.yuque.com/about/groups) supports people,
keywords and teams. In the permissions guide, an ordinary team member managing a knowledge
base can grant a replacement **Manage** in its permissions and leave the base. A team
administrator inherits management over the team's bases. After adding a replacement they
must also step down or leave through **Team → Members** to relinquish that route.
Transferring administration of the space itself is a separate change.

The [directory](https://www.yuque.com/yuque/organizations/qh112q) links to
[departure and handoff](https://www.yuque.com/yuque/organizations/lxyhqd). The latter
guide, dated July 2023, says to transfer material before marking the member as departed.
They lose entry to the space. If the team lost its only administrator, a space administrator
can take over from team management. That restores a way to administer the team. These
guides do not establish a timed attestation for 21 or a new recipient for Friday's review.

## Notion separates wiki review from recovery after departure

**Observed.** The [wiki help page](https://www.notion.com/help/wikis-and-verified-pages#verified-pages-and-owners)
opened at *Verified pages and owners* from its contents. The public
[transfer guide](https://www.notion.com/help/transfer-content-deprovisioned-user)
gives different outcomes according to how a page was shared.

**Documented.** In sidebar [Search](https://www.notion.com/help/search), use **Title only**
and **In** to limit the query to the handbook and descendants. Recent edits can affect
ranking. A verified page carries a check in search. Compare its path and contents. In a
wiki the creator initially owns the page. The owner can choose a duration or indefinite
verification. Change the page owner deliberately and check Sam's **Pages I own**.
Under [Settings → Verified pages](https://www.notion.com/help/guides/verify-knowledge-your-teammates-can-trust-with-page-verification),
filter by owner or teamspace. Expiry prompts the owner through inbox and email. The guides
do not say that changing owners restarts the clock or that an edit renews a review.

If Rin has already left, an Enterprise workspace owner can use **Settings → Members →
Recently left users → Transfer pages** for an eligible former member who left fewer than
30 days ago and whose pages have not already been reassigned.

| How Rin's page was accessible | Documented outcome |
| --- | --- |
| Only Rin could see it | Moves under a new page in the recipient's Private section. |
| Independently shared, eligible page | Stays in place. The recipient gets full access and a link in that private collection. |
| Inherited from a parent or teamspace, trashed, or already fully accessible to the whole workspace | Skipped. |

Give 21 inherited access and 20 an eligible direct share. The transfer can complete
with a link to the obsolete checklist and none to the active one. Check the wiki Owner
on 21 separately. The transfer guide gives no assurance that the reviewer changed.

## Outline distinguishes a person to contact from an account state

**Observed.** On the public [Users & roles](https://docs.getoutline.com/s/guide/doc/users-roles-cwCxXP8R3V)
page I used **Search Ctrl+K**, typed `Owners` and selected the matching result. The
[Owners article](https://docs.getoutline.com/s/guide/doc/owners-PsLBeluNka) opened in
the guide with `?q=Owners`. Public guide search only demonstrated this navigation.

**Documented.** In [workspace search](https://www.getoutline.com/changelog/search-filters)
combine **Collection** with **Title only**. **Edited by** and **Status** can narrow
results. The Owners guide describes **Share → find member → Owner** on a document or
collection. The owner is visible, can edit and manage sharing, and receives access
requests first. I found no expiry or renewal promise attached to this role. In
**Settings → Users**, suspension signs Rin out and retains data. Deletion can leave
documents and comments credited to *Unknown*. Neither description promises a successor.

**Version boundary.** [Outline v1.13.0](https://github.com/outline/outline/releases/tag/v1.13.0)
is [source-available under BSL 1.1](https://github.com/outline/outline/blob/f1f5fd364842916af8c4996c75ee3bed3b30aad4/LICENSE).
I could trace the [search filters](https://github.com/outline/outline/blob/f1f5fd364842916af8c4996c75ee3bed3b30aad4/app/scenes/Search/searchFilters.tsx#L144-L232)
and [individual and group membership checks](https://github.com/outline/outline/blob/f1f5fd364842916af8c4996c75ee3bed3b30aad4/server/policies/collection.ts#L348-L392).
The [permission enums](https://github.com/outline/outline/blob/f1f5fd364842916af8c4996c75ee3bed3b30aad4/shared/types/permissions.ts)
expose read, read/write and admin. The [document presenter](https://github.com/outline/outline/blob/f1f5fd364842916af8c4996c75ee3bed3b30aad4/server/presenters/document.ts#L110-L123)
derives `ownerId` from the personal collection. The [deletion worker](https://github.com/outline/outline/blob/f1f5fd364842916af8c4996c75ee3bed3b30aad4/server/queues/processors/UserDeletedProcessor.ts#L64-L74)
clears that field so an administrator can recover a private collection. This does
not establish availability of the guide's Owner selector in that build.

### What happens if ownership follows user deletion?

The open-source [BookStack v25.11.2](https://github.com/BookStackApp/BookStack/blob/bbda5fd468e3b264f974278798c9601898434708/LICENSE)
uses an optional [successor field](https://github.com/BookStackApp/BookStack/blob/bbda5fd468e3b264f974278798c9601898434708/resources/views/users/delete.blade.php#L20-L26)
on user deletion. The [controller](https://github.com/BookStackApp/BookStack/blob/bbda5fd468e3b264f974278798c9601898434708/app/Users/Controllers/UserController.php#L199-L207)
passes it to a [bulk update](https://github.com/BookStackApp/BookStack/blob/bbda5fd468e3b264f974278798c9601898434708/app/Users/UserRepo.php#L236-L244)
of every entity still owned by Rin, or clears the owner without a replacement. Compare
the [owner search](https://www.bookstackapp.com/docs/user/searching/) `{owned_by:me}`
with created-by and [role permissions](https://www.bookstackapp.com/docs/user/roles-and-permissions/).
Such a command cannot express “only 21” if Rin still owns both.

## What Sam can do in REZICS

Source trace at `2fc3ea3b74`. These are caller observations, without a live workspace run.

1. **Find the second page.** Open the handbook from **Your notebooks**. The
   [outline](../../../apps/web/src/knowledge/writing.md#find-a-page-and-link-it) offers
   [Filter loaded titles](../../../apps/web/src/knowledge/outline-filter.ts), which
   searches the titles already present. With the [20-row limit](../../../apps/web/src/knowledge/navigation.ts)
   it can show just the obsolete checklist. [More](../../../apps/web/src/knowledge/navigation-page.tsx)
   appends the next page. In an owner draft the [reference picker](../../../apps/web/src/knowledge/reference-local.tsx)
   inspects a candidate and checks the document, revision and digest before accepting it.
   With the same first 240 characters, open the actual page to inspect the changed step.
   This local filter cannot answer which team documents Sam must review.
2. **Change access.** In the [test-only collaboration pilot](../../knowledge/access.md#private-notebook-collaboration-pilot)
   an owner uses [Manage collaborators](../../../apps/web/src/knowledge/notebook-collaboration-panel.tsx).
   Look up Sam's exact handle, confirm Editor and check the private link as Sam. Follow
   **More** across direct and Realm grants. Leaving a Realm ends that route, while
   an independent account grant can survive. Conversely, removing a direct grant can
   leave Realm access intact. A successful save proves neither ownership nor review.
3. **Follow the notebook owner.** Now make Rin the owner of the whole notebook. The
   [grant command](../../../services/kernel/src/content/knowledge-collaboration-access.ts)
   accepts Reader, Editor or removal. The [notebook](../../knowledge/objects.md#objects-and-authority)
   stays with its account. Membership loss and account erasure have different effects.
   Owner erasure closes access and removes grants. [Transfer](../../knowledge/references.md#copy-and-portable-export)
   copies or exports a chosen revision. It cannot move responsibility for the original.

**Missing operation.** Give a team a way to find the exact page across all admitted results,
name a reviewer, display the reviewed revision and expiry, and hand responsibility to an
eligible successor without moving unrelated drafts. Keep notebook access and page review
status distinct. If the owner has already gone, surface the unresolved handoff only to
someone authorized to recover it. Never promote an editor implicitly.

The decisive check is to place 21 beyond the first result window, interrupt the continuation,
then change 21 after Sam previews it. Resume under current permissions. Sam must be able to
distinguish a partial list from exhaustion, see what changed and review that revision again.
Only mark the handoff complete after Sam can reopen the same page, receive the next review
and act on it. If access ends first, keep private text out of results and leave the handoff
unresolved. This is a proposed acceptance case, separate from the existing contributor pilot.
