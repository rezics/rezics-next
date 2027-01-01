# Write and publish a Post

[Studio](README.md)

Start with the storage boundary. A [device draft](#device-drafts) is local.
[Account writing](#account-writing) uses the signed-in author’s inventory.
A private conversation can supply material without becoming a published Post.
For original Book documents, use the [manuscript workspace](manuscript-workspace.md).

## Conversations

Open **Conversations** in Studio to resume a private [Conversation](../../../../docs/capabilities/knowledge/conversations.md).
Choose an exported chat, select one exchange from a local archive, or write messages manually.
[Connect](../../../../docs/capabilities/browser.md) can transfer a reviewed JSON selection to the blank import form. Apply each turn to the working copy.
Use **Edit message and references** on an AI response to link its model, release or application.
Keep models mentioned in the text under **Topics discussed**.

Choose **Save privately** to keep the entire working copy. To leave sensitive turns off the server,
choose **Review before saving**. Select a branch, replace sensitive words and choose **Preview on
this device**. Check the title, text, links and Subject associations. Choose **Save only this version
privately** to send just that copy to REZICS. Keep the original export on your device if you need
it again. Publication requires a separate review.

Choose a saved version and select turns or a branch. Anonymous review starts enabled. Review every page
of the proposed public transcript, including the title, model labels and references. Export the preview to
inspect the full JSON. Confirm permission for the selected contributions before publishing. Subsequent
private saves leave the public version unchanged. Withdraw before deleting the draft.

Choose **Conversations** under Explore on a Subject. A model opens responses by that model first.
Readers can search the transcript and follow alternate answers. To cite a passage, select up to 240 UTF-16
code units in one visible paragraph and choose **Copy citation**. The link pins the publication, message,
paragraph, offset, length and digest. Other selections copy the exact message address. **Continue privately
from here** loads the selected branch into Studio. Save it to keep a separate draft.

## Device drafts

An invited author can unlock device recovery for a private, editable Studio draft. Studio verifies the explicit
`studio_device_drafts` account grant and the native draft before opening the recovery copy. The device holds the full
working title, structured document and its media references. The encrypted record belongs to the verified account,
authorization epoch, project, Post and exact starting revision. A confirmation indicates that the device write has
settled. On this device an unlocked draft can continue in the shared Editor after connection loss. Its dedicated
offline Studio page can reopen an enrolled copy using its local passphrase after the browser page closes.

Open **Draft actions**. Under **Draft on this device**, choose **Unlock device drafts**. Choose a recovery passphrase of at least
12 characters the first time. Use the same passphrase to reopen the copy in this browser. Make an edit and
wait for the device write to settle. When preparation finishes, bookmark **Open or bookmark the offline draft**.
Use **Save draft** to update the private account draft separately.

Open **Compare draft versions** to read the starting version alongside your current writing. The latest and
original server versions, when present, show what Studio read at those times. Reconnect and open Studio to
check for further changes, especially if the previous save has an unknown outcome.

While a device write or removal is pending or failed, Studio requests the browser's leave warning. Retry uses
the latest pending edit or removal and the last confirmed storage token. A changed token stops retries so another
copy cannot be overwritten.

Online Studio checks the current grant and exact draft even if the browser reports it is offline. Connectivity
events, focus and Retry can start a new check. While a check is pending or Web cannot confirm access, Studio
keeps local edits and pauses server saves. It preserves the original read, the saved base, the authored working
copy and the newly observed head. A newer native head enters the existing comparison flow. Observed denial
quarantines the device copy. Another account or authorization epoch cannot inherit an unlock.
The standalone offline page offers explicit passphrase recovery when the browser reports offline. It acts on the
device copy and closes it when the browser next reports online. When the hint remains online through a transport
cut, the standalone page shows the Open Studio action. A remote revocation first becomes observable when a current
server check is possible.

The offline shell has a standalone client build. The Website publishes its JavaScript, styles and other assets at
`/studio-offline/assets/` without adding a client entry to the Start manifest. The mounted offline page uses the
Website's language preference, falling back to browser languages. It shares [device draft labels](device-draft-copy.ts)
and editor controls with Studio. The emoji picker still uses English names and search terms offline.
Authored text keeps its original Unicode content.
The scoped worker fetches up to three assets at a time and caches only the offline graph and public shell. Its
generation binds the emitted HTML and the worker's instructions, including the asset paths. Studio observes worker
activation for the life of the current draft visit. An activated shell keeps the saved draft bookmark available
while its replacement downloads or fails. An interrupted update can be retried from Studio and only an activated
replacement takes over the bookmark. First-time preparation exposes the bookmark after activation.
[Asset packaging check](../../scripts/studio-offline-assets.test.ts)

[Protected-vault cases](device-draft-vault.test.ts) cover the storage boundary. Check disconnect,
closed-page reopen, revision conflict, account switch and grant loss in the running client.

### Export one device draft

Use [`exportStudioDeviceDraft`](device-draft-export.ts) inside the trusted host after the author selects
one existing, settled device copy. Keep the [unlocked vault](device-draft-vault.ts), passphrase, token and
private review in that host. The operation has no listing, unlock, write, upload or download action.
It reads the same encrypted record as Studio. A server revision or an offline bookmark cannot unlock it.

This Web example uses the unlock result `opened` and a host selection bound to one recipient.

```ts
import { exportStudioDeviceDraft } from './src/studio/device-draft-export';

if (opened.state === 'ready' && opened.entry) {
  const result = await exportStudioDeviceDraft({
    vault: opened.vault,
    token: opened.entry.token,
    kind: 'json',
    signal: selection.signal,
    current: () => selection.authorizedScope(),
    confirm: (review, signal) => selection.askAuthor(review, signal),
  });
  if (result.state === 'ready' && !selection.signal.aborted && !opened.vault.signal.aborted) {
    selection.accept(result.title, result.download);
  }
}
```

Pin the origin, profile, visit, draft and recipient in `selection`. Abort the selection
on replacement or loss of access, even for the same account. Return the live account, authorization epoch,
project and Post from `authorizedScope()` only while the [device draft rules](#device-drafts) hold.
Check the [viewer marker](../session/device-draft-viewer.ts) and return `null` during access checks or
unsettled edits. Close the vault when the visit ends. Dismiss private review on abort.

Show the author the recipient, starting revision, unknown save outcome if present, local title and exact
portable body, including repair counts and any concealed writing. Only an explicit approval can return
`true`. Both `json` and `text` use [portable writing](../threads/portable-writing.ts) with a 2 MiB body
limit. The title travels separately. The result excludes other revisions and the draft's media ID list.

Studio verifies the selected version before review and again after approval. A concurrent save or removal
returns `changed`, even if the title stayed the same. A closed visit, lost selection or quarantine stops
delivery. Resolve access in Studio, select the current copy and ask again. A decline, storage failure or
conversion error returns no writing.
Accept a `ready` result only for the approved recipient while the selection is still active.

## Account writing

The account workspace consumes the bounded Content own-drafts inventory, opens only an explicitly selected
discussion opening, and uses the existing Studio editor,
revision history and comparison. The inventory is account scoped; it does not imply project membership. Each page
contains at most 20 rows, keeps its opaque continuation, and retries the exact failed cursor.

The [draft choices](../threads/own-drafts/choices.tsx) use the admitted destination and save time to
distinguish identical titles. The sidebar names the target again when a writer is deciding whether to
save and switch, discard or keep editing. Automatic saving pauses during this decision. After exact resume
the editor shows the matching board and any distinguishing label. Carry the label into publication
review only for the same saved revision, digest and board. The exact operands and the reviewed body
still come from the publication snapshot.

The inventory and editor belong to one reader visit. Replacing the session closes both, even for the same
account. A page restored from browser history starts a fresh visit, rereads the inventory and resumes the
requested discussion from its saved revision. Focus and unrelated cache updates keep the current edit.
[Browser return story](../stories/content/studio/studio-entry.stories.tsx)

Studio creates a private discussion with the selected board, nonempty body, title, licence, subjects and media IDs.
The generated `thread.create` operation receives draft visibility and one stable idempotency key. Acknowledged drafts
use the current exact-resume reader and the conditional revision writer for later edits. The editor retains one
selection and one working document; it does not add a second body store.

Saving an edited discussion title uses the selected opening Post's revision in `If-Match`. Studio updates the
draft row and offers publication review with the new title after the current Thread and saved Post revision
agree with the submitted edit. A title change keeps the Thread ID.

For a Realm discussion, keep the publication place from the admitted draft or exact Thread
when reopening a Post or creating an account draft. The local review reads the
[publication choices](../threads/authoring.md#classify-a-realm-discussion) for this Realm.
Changing a choice or refreshing the form retires confirmation. Publish carries the selection
and policy revision on the same saved opening revision. When a fresh refusal reveals a changed
form, keep the reviewed article and require consent again. After a lost response even a refused
retry retains the original command. My contributions can help locate the discussion while the
receipt remains unknown. A private save carries no classification.

## Structured initial drafts

This section describes the Post composer. [Original Book operations](manuscript-contract.md)
use the author's own manuscript and outline.

Native creation uses the installed shared rich editor and its admitted `DocumentSnapshot` from the first
keystroke. Write and private preview retain one editor lifetime; pending or invalid snapshots cannot create or preview
an older body. Global is the initial destination. Choose a Realm from the current account’s memberships or look one
up by address, site link or exact reference. Choosing a destination pauses the first save until confirmed or canceled.
The selected title and address stay with the submitted draft during replay. The native write checks publishing rights.
Open **Document properties** to select Subjects by title, link or reference. The first save includes
image references from the structured body and any additional supplied media references. Saving remains private and
publication requires its separate review. The first save and later edits use the same writing width. Actions keep the workspace's wrapping, focus and minimum
touch-target styles.

Before the first save, Book and column creation share the same composer's `PostReadingBody` preview,
including the installed outline, structured-reference list and table/code inspector. The preview always describes
unsaved working content. Its reader identity belongs to the unsent body, snapshot generation, editor, preview entry,
controller, locale and caller lifetime. Body replacement, pending/invalid snapshots, Write, discard or caller retirement
retire reference/wide callbacks synchronously; returning to Preview starts a fresh reader. Title, licence, subjects
and media edits retain the current reading position. The editor stays mounted for undo and snapshot recovery.
Only a ready nonempty structured snapshot reaches the reader or create command. Saving uses the current admitted
form snapshot; sending/replay keeps the existing sealed intent, and acknowledgement preserves newer local edits.
There is one retained working snapshot and at most one mounted reader, with no body fetch, attachment/mention
resolution, fanout, polling or persistent private draft. Missing media and mention presentation uses the shared
reader's existing unavailable states; media IDs do not confer a resolved image or persisted provenance.

The creation form contributes unsent edits to the workspace's existing departure protection. Cancel requires an
explicit local discard choice. Sending and unknown recovery retain the controller's frozen command, credential and
key; edits made afterwards remain local, and replay sends the original intent. An acknowledgement opens the exact
created Post and clears the creation form only if it still represents that submitted version. Account/session,
locale and workspace replacement retire the local editor and its callbacks. No creation transport, upload authority,
lookup or parser is added.

## Review before publication

Before account publication, Studio freezes the acknowledged Post revision and digest, body, board, licence, subjects
and media IDs in a local review. Editing retires that review. Publication uses the installed conditional revision
command with the exact `If-Match`, captured session credential and original idempotency key. An uncertain outcome
retries that same intent; a new observation is a separate action. Studio reports publication only after an exact
current-post readback agrees with the acknowledged body and operands.

Article publication renders only the frozen `review.articleSnapshot` through the shared structured
reader. The confirmation region names the destination and licence together with the exact revision. Show
reference groups only for supplied subjects and media. Each review owns its disclosures and wide-content
inspector. Replacement or retirement removes those views and suppresses late focus. Supplied destination,
licence and operand labels may lead presentation,
but exact IDs remain inspectable and an absent destination label stays unnamed. `StudioPublication.articlePresentation`
is a synchronous, caller-supplied label projection of that exact review. It performs no reads.
Studio can display an admitted board title or the Global place confirmed by the Thread.
The board ID and place ID are distinct. The default licence has a readable name and retains its exact value in details.
After confirmed publication, **Open thread** targets the acknowledged Thread and opening Post. A later observation
cannot change that destination. Media IDs never resolve attachments;
there are no new reads or mention lookups. Notes use the admitted document's paragraphs/lists and shared spoiler
disclosure; Studio adds no footnote schema. Consent belongs to one review object. Sending and uncertain same-intent
retry use existing controller actions; acknowledged publication and a later current observation are distinct.
The shared wide-inspector description says “document content” because the same renderer serves unpublished reviews.
Book selection, expiry, native commands, authorization and departure protection retain their existing owners.

Hosted Books stay on `/studio?books=1`. Their selected-manifest review and hosted publish command remain independent
and atomic. The manifest freezes exact chapter bodies and required table-of-contents ancestors; later draft edits and
unselected drafts do not enter the release.

Studio owns one account-draft inventory and private creation flow, composes the existing exact-resume and
revision lifecycle, and keeps local acknowledged-revision publication separate from hosted Book publication. Studio
exact document operations use a focused Content public entry that exposes only those operations and required types;
implementation stays in Content and Studio remains the receiving owner.

Shared Studio puts the document first; Shell owns its sidebar and phone drawer.
[Editing language](workspace-language.md) owns localized feedback and evidence.

On opening a private draft, Studio returns to the last edited block when it still exists. It retains one stable block ID
and block-relative caret offset per signed-in account and Post on this device. Only manuscript-editing transactions
record positions. A shorter block takes the caret at its end. An explicit passage or intervening input takes
priority. A missing or ambiguous block leaves the opening focus alone. A selection-only transaction preserves the manuscript and its undo history.

In Outline and statistics, the writer can set or remove a device-local target of 1 to 1,000,000 words for the
current private draft. The editor's existing locale-aware count drives progress. The preference belongs to the
current account and Post across saved revisions. Studio continues to save and review the native draft and
publication selection through their existing commands.

## Check the saved result

Exercise [device isolation](device-draft-vault.test.ts), [first save](../../tests/studio-native-drafts.test.tsx)
and [article review](../../tests/studio-article-publication.test.tsx). Compare a lost response
with definite rejection. Inspect whether a changed body, destination or identity can
replace the inputs while the original publication is unresolved.
