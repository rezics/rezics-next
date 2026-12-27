# Share, revoke and remove knowledge documents

[Knowledge workspaces](../knowledge-workspaces.md)

Evaluate access to each document, revision and target in the current reader’s context. A public Subject can have private notes.

## Access and lifecycle

Access owns all grants and decisions. Notebook and document modules supply native resource facts and lifecycle
operands. At launch there are two content audiences: the owning account's private working material, and deliberately
published content readable under the public policy. The collaboration pilot adds an explicitly granted private audience.
Administrative actions retain the existing narrowly declared
platform reach. No new universal administrator shortcut is introduced.

The relevant decision is compositional: the requester must be allowed to read the source representation; each
resolved target must separately be readable for that representation's audience. A public representation resolves
targets as public, including when its author is signed in. The private composition may use the viewer's own rights.
The authenticated owner may therefore see a private reference beside a public analysis, with an explicit audience
label, without changing the anonymous representation.

Notebook membership and public subject access never imply access to each other. No per-block ACL is introduced at
launch. A user who needs a private paragraph inside an otherwise public presentation stores that material in a private
child document. The interface can compose it for its authorized viewer; the public projection omits it entirely.
Spoiler concealment is presentation, not private access control.

Account-owned subject attachment indexes use an owner anchor plus original Subject ID. Never insert a private
attachment, private document count or owner locator into the global subject discovery directory. Public associations
are created only from explicit publication selection. Owner-local lookup and public discovery remain distinct
indexed populations even when one API composes their results. Avoid traversing every notebook or every account on a
subject visit. Canonical identity aggregation consumes Semantic's admitted mapping/source capability; an unavailable
mapping cannot be approximated by scanning all originals.

### First save in an unshared notebook

When a new note must be for the owner alone at insertion, send `requireUnshared: true` on
`POST /v1/knowledge/notebooks/{id}/documents`. Omit the field for an ordinary save that accepts the notebook's
audience. A later grant can give a collaborator access to an earlier note.

A grant can change without a structure revision. The [document command](../../services/kernel/src/content/knowledge-commands.ts)
holds the same notebook lock as [grant changes](../../services/kernel/src/content/knowledge-collaboration-access.ts)
through commit. Each new guarded insertion makes one [indexed Access probe](../../services/kernel/src/access/knowledge-notebook-unshared.sql)
by notebook ID and route. A notebook has no standing or owner role rows and revocation removes its grant.
The first installed role blocks insertion, including a Realm role with no current members. The check reads no
recipient list, membership history or document content.

On `412 precondition_failed` with `reason: "notebook_shared"`, keep the unsaved text and condition. The command
has saved nothing. Review the destination before another save. If the reply was lost, retry the exact request
and key. After current owner and destination checks, a committed create returns its original receipt even if
sharing has since changed. Changing the condition on that key conflicts. The
[native cases](../../services/kernel/test/content/knowledge-collaboration.test.ts) cover a concurrent grant,
receipt recovery and a save after revocation.

### Private notebook collaboration pilot

The notebook stays in its owner's account home. The owner can share the notebook with an existing account by exact
handle, choose Reader or Editor, replace the role, and remove access. The owner can copy the existing private notebook
link for the recipient. Each viewer needs the exact platform `gate:knowledge_collaboration` there and for the native
collaboration API. An Access grant on one notebook never admits another notebook or opens the platform gate.
The share link opens the ordinary Web notebook address. Web discovers separate admission for opening the notebook,
saving a draft and comparing revisions. Saving and comparison both require the notebook read and revise client
scopes. Comparison checks both native notebook permissions in the private revision snapshot. When refreshed
admission removes the edit scope, a current collaborator
returns to Reader access if reading is still admitted. Changes to unrelated operations leave the editing visit mounted.

A Reader can load the current outline and active draft. An Editor can also submit a whole-document revision against
the observed head and compare two saved revisions to recover from a collision. The editor keeps its local writing
alongside the saved base and freshly read head. Choosing the latest save basis leaves local writing intact and
requires a deliberate save against that revision. Editors can keep or remove images in the observed head. Image
upload and private image delivery follow the owner's existing Media path. Private copy provenance is withheld from
collaborators. Notebook organisation, history browsing, lifecycle transitions, backup, export and publication belong
to their existing authorities. A draft save leaves the selected public revision readable under its current public policy.

Notebook owners may also assign Reader or Editor to the current members of a Realm they can manage, through the
native API. Access checks current membership and the notebook owner's standing. Removing membership stops
Realm-derived authorization. A separate direct role can independently authorize a former member. Role replacement
and removal use the notebook lock and are checked before edit receipt replay. Explicit access is required on each
subsequent request. The pilot uses the existing bounded editor and revision contract.

The test-only pilot has open release evidence and an erasure dependency. Notebook-owner erasure closes notebook
access and removes its grants. A revision command holds the writing account and notebook owner against terminal
erasure through the commit or receipt decision. Content can locate the author's native revisions in bounded
source-partition pages. New revisions record the exact CAS predecessor or native private copy source. A fresh
document from user-supplied content or a public representation has no private basis. Earlier snapshots with no
recorded basis cannot prove private ancestry by timestamp or by the identity of their latest author.

The terminal workflow still needs to connect source discovery to private withholding, bounded disposition and
explicit owner recovery before platform grants are used with member data. Public selection follows the existing
retention rule. See the [collaboration acceptance evidence](../knowledge-workspaces-acceptance.md#private-collaboration-pilot).
Public discovery, the owned-notebook directory and the Realm ownership and routing contract keep their respective
existing scopes.

#### When a contributor leaves

The notebook stays with its owner. The [manual handover study](../research/product-visits/handover.md)
compares the pilot with Outline, Notion Wiki and Yuque.

**Leave the work.** As a co-editor, open the right placement, read the working text and choose
[Prepare handover](../../apps/web/src/knowledge/notebook-handover.tsx). Check the exact notebook
and document. Enter the unfinished job in your own words. **Insert into draft** appends ordinary
paragraphs to the current writing and opens the preview. Review the whole draft and save a
revision. Everyone with notebook access can read it. A name in the text assigns no role and
sends no message. Closing the dialog keeps the input only during this visit. After a successful
readback, reopen the dialog to copy the private link for the owner. It opens the document's current
draft. Only the notebook owner manages access.

The dialog accepts up to 4,000 characters. Insertion checks the combined document against the
2 MiB limit and preserves existing block IDs, references and metadata. Only the ordinary
[revision command](../../apps/web/src/knowledge/private-page.tsx) saves it. Until then, a
preview remains local. The document link contains the notebook and document IDs only.

**Check the successor.** As owner, match the notebook ID in **Manage collaborators**.
**Review editors** shows direct Editor roles and Editor grants for current Realm members.
Follow **More** even on a page with no editors. Use **Realm members** with the Realm manager.
The [membership page](../accounts/memberships.md#remove-a-member-or-impose-a-ban) checks its
own authority. A direct Reader can still edit through a Realm. Leave that question open if
membership cannot be checked.

Look up the exact account handle. Follow **Check next page** until the direct role appears or
the last page has been read. Only then choose whether to change or assign a role. An Editor
can revise all the notebook's drafts. For reading alone, choose Reader. Send the private link
and ask the recipient to open it in their own session. For a successor, confirm that they can
save and reopen a real correction before withdrawing the previous editor's access. Neither a
successful grant nor the link proves that the recipient has the pilot gate and client scopes.

**Review departure.** Remove only the intended direct role. Saved revisions stay in place.
Independent Realm roles can still apply. To stop sharing with a whole Realm, check its ID
and confirm the effect on all members. Other grants and Realm membership remain unchanged.
Creating or replacing a Realm role requires the native API. Revocation cannot retrieve prior copies.

The [owner panel](../../apps/web/src/knowledge/notebook-collaboration-panel.tsx) reads both
kinds of grant with one [native continuation](../../services/kernel/src/content/knowledge-collaboration-routes.ts).
The [grant seek](../../services/kernel/src/access/knowledge-collaboration-grants.ts) orders current
roles by erasure key for the notebook and route. Each Web page requests 20 roles plus one native
lookahead. Web keeps one page and one selected account at most. Each page uses at most one optional
batch of direct identities and no membership scan. Role 21 needs a second read. Looking up a handle
resolves an account, then starts a fresh walk by ID. With stable grants an absent account takes
one page per 20 grants rounded up, with a minimum of one read. Each continuation is deliberate. Pages can observe
different times. **Show latest** restarts the check after a change in another session.
The role command replaces the current grant and has no previous-role precondition.

Confirmation sends one owner command for the exact subject. An unknown result retains that
request and key. An acknowledgement starts a new read at the beginning. For a direct change
the selected account stays in view through verification. Retry a failed page independently.
A denial closes the panel and clears private results. Reopen to check current access.

**Reference decisions.** In [Outline's collection policy](https://github.com/outline/outline/blob/v1.14.1/server/policies/collection.ts),
`includesMembership` checks both individual and group permissions for private document access.
[BookStack](https://www.bookstackapp.com/docs/user/roles-and-permissions/) combines roles and supports
content-specific overrides. [Notion's Enterprise handoff](https://www.notion.com/help/transfer-content-deprovisioned-user)
keeps already shared pages in place and treats inherited access separately. These examples support
showing independent routes to the same work. REZICS keeps its existing notebook boundary. No nested
overrides, administrative reassignment or implicit successor is needed for a departing collaborator.

### Private lifecycle

Trash, restoration, erasure, legal holds, moderation and account termination follow [Deletion](../deletion.md).
Decision: trash commits the selected root fence synchronously, so shared ancestor eligibility immediately conceals
all primary descendants while references and unrelated branches remain intact. Leaf restore stays synchronous;
nonleaf restore keeps the root trashed while Content Work advances a durable placement-keyset frontier, retires each
live descendant's lifecycle/publication generation in bounded commands, skips independently trashed roots, and opens
the root privately only in the final command. The owner lifecycle read recovers processed/pending counts without
document content. Restore never republishes; publication selection remains explicit.

`POST /v1/knowledge/documents/{id}:trash` and `:restore` require current owner `account:update`,
`expectedStructureRevisionId` and exact decimal `expectedGeneration`. Both use native receipts. Notebook structure
locking orders moves, insertions and lifecycle changes; current ownership, retained data and ancestor eligibility
are checked before receipt replay. The owner-only document `/lifecycle` address returns IDs, structure/generation, state and restore deadline, never
bytes or titles. Restore requires trash within 30 days and no purge start. Legal holds do not extend that deadline.
Transitions advance generation and clear publication. Identity and private revisions survive; republication is
explicit and creates a fresh publication.

`GET /v1/accounts/{accountId}/knowledge/notebooks/{notebookId}/trash` uses the exact notebook owner and current
`account:read`. It shows the current working title, document ID, trash time and recovery deadline of each recoverable
trash root. A root under another trashed placement stays concealed until that ancestor is restored. Search matches a
literal case-insensitive title substring. Each request seeks by trash time and document ID in one notebook, examines
at most 129 indexed candidates and returns at most 50 rows. A sparse page can carry a continuation even with no matches.
The selected document's lifecycle read supplies the current restore preconditions and progress. The partial index on
the existing document rows drops entries as restore, purge or account erasure changes their lifecycle.

Shared eligibility checks at most 32 primary placements, rejecting hidden/purging ancestors and incomplete chains.
It fences private/history/compare, current/historical outlines, public selection, lagged discovery, copy/export and
writers. Moves cannot bypass trash; historical pages advance over hidden candidates without exposing titles or locators.
The restore frontier persists its child keyset cursor and discovered primary placements, so a restarted worker resumes
without rediscovering the tree. Existing notebook locks and current eligibility fence subtree edits, insertion and
moves while the root is hidden; unrelated branches remain writable. Independently trashed nested roots remain hidden.
Purge/expiry must share those fences, preserve holds and use the erasure disposition below.

For account erasure, private drafts and never-published revisions are erased. Eligible published contributions may
remain under the existing de-identified public-contribution policy. The retained publication must be independent of
the erased private outline, working title, unselected revisions and account links. This disposition must be recorded
for every new table, index, outbox payload, export and media claim before opening the capability. Media keeps Content's
ordinary ownership/claim lifecycle; publishing a document does not implicitly publish unrelated uploader inventory.

Content's existing document authority must support a minimized retained-public lifecycle state for eligible public
contributions after account erasure. That state resolves the retained publication directly, without a now-erased
notebook ancestor chain or author-account permission. It retains only permitted published selections and source
lifecycle evidence; it creates no second publication store or writer. Moderation remains effective. Native account
erasure acceptance must prove this transition before the capability opens.

Account disposition first marks every eligible document's current selected publication generation across the entire
owner population, before cutting any private primary ancestry. A later bounded pass fences each notebook, removes
private/unselected revisions and private structure/history, de-identifies retained revision authors and removes
authoring-origin copy provenance. Retained public bytes, source digests, licences, selected reference manifests and
managed-media membership remain exact. Retained and terminal documents detach from notebook and working-head
identity; only the marked selected generation can remain public without a private path. Terminal private documents
retain a minimized purge witness for Media, with no manuscript or owner/path metadata. Holds leave disposition
pending. Native account-erasure receipts and cursor authority own the work; no second job or grant engine is added.
