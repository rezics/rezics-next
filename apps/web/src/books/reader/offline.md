# Read a permitted chapter offline

[Hosted Book reader](README.md)

Public reading and device retention require separate decisions.
Use the [server offer](offline-offer.server.ts) for an exact authorized chapter
and the [offline source](offline-source.ts) to open a verified copy.

Bind the offer's `authorId` to the public attribution on the selected body. For a pen
name this is the Agent's Subject ID. A changed attribution requires a matching offer.
Store only the public credit with the verified chapter and show the saved label offline.
An existing download keeps the credit it received.

## One exact chapter on a native host

The existing `/${locale}/books/${id}/read` route accepts a local chapter only through the installed native bridge
and only with a canonical chapter link. Its query carries `view=chapter`, `release`, `occurrence`, either
`bodyDocument` or `bodyPost`, `bodyRevision`, `bodySha256` and optional `bodyLanguage`, in that order.
The offline offer, desktop admission and print offer use the same parser. The bridge reads `RezicsOfflineBook.readExactChapter({ href })` using the
canonical localized chapter address. It returns `{ state: 'online' }` for the normal Web path, or
`{ state: 'offline', manifest }` for a device read. A missing or incomplete device copy stays unavailable while
offline. The route does not fall back from an online refusal to an old copy.

The V1 manifest covers one original CC0 text chapter and carries explicit retention permission, the exact
Content publication and structure, the canonical document bytes and the owning author. For the isolated
acceptance fixture, its operator records the publisher's opt-in in the server's `NATIVE_OFFLINE_BOOK_OFFER`
binding as a JSON object with the canonical exact chapter `href` and its `authorId`, or as a pair of those objects
for two independently authorized chapters with distinct addresses. The mounted native reader shows Download chapter
for each configured exact address. An explicit click obtains one manifest after a fresh anonymous Content read verifies
the exact body, author and CC0 licence. The reader checks the bytes and digest before it calls
`RezicsOfflineBook.storeExactChapter({ href, manifest })`. If a dispatched transfer loses its reply,
check the same device library once. Only a verified copy at the exact address can show as downloaded.
A removal or change of library supersedes the reply and the check. Never repeat the transfer automatically.
Opening Downloaded chapters also updates the chapter’s availability from that inventory.
Ordinary published reads supply no retention opt-in.

The same route supplies the saved document to the existing `HostedBookReader` source. Contents, neighbours, language discovery,
Discussion and server checkpoint writes require their live owners. An installed offline Reader with a current
signed-in session observation can explicitly retain a visible block for the current viewer and exact downloaded chapter.
After reconnect, the signed-in Subject reader compares that device position with the current server checkpoint.
Selecting a position can reveal its admitted block. Saving the device position uses the observed server revision
and the existing replay intent. Confirming the server choice releases only the observed local position revision
and follows the existing exact resume link when the server checkpoint points to a different chapter.
A successful native removal retires the matching local source.

The mounted acceptance publishes one original, explicitly permitted fixture through the native Hosted API,
downloads it from the reader, then reopens that exact chapter in the already mounted Web app after disconnect.
This contract covers a warm app instance. A packaged cold launch also requires locally available Web bootstrap
and matching assets, which the native bundle owns.

Electron uses the same packaged bootstrap and inventory in a dedicated offline renderer. Hosted chapter
navigation retains the TanStack route and current Website authority. Desktop binds the library to the
serving origin and the account confirmed by its own persistent Website session. The native download
operation obtains the existing exact offer directly. The offline view serves the retained exact chapter
after checking the same session binding and file integrity. Its library omits damaged records. A confirmed
signed-out session has its own library. Origin and account changes retire access to the previous scope.

A browser online event leaves either packaged reader open, including a pending removal review.
Use **Retry this reading** to return to the Website. Desktop keeps its own `retryOnline` operation.
[Android](../../../../mobile/README.md#retry-a-packaged-chapter) verifies the active copy and
owns its original return to Contents. Keep those coordinates out of the download key.
Initial admission, hosted connectivity checks, restored page revalidation and Website
refusals keep their existing authority.

The Website supplies video citations, Atlas rendering and manuscript Subject reads through
`HostedBookReader`. Its `BookReaderSurface` and the document body in `threads/reading-body.tsx`
also run in the packaged reader.
Keep server functions and interactive thread boards in their online callers. The standalone library reads
once on entry. Inside a chapter, opening Downloaded chapters requests the list. Each link names both the
chapter and publication. The exact address remains the sole selection and removal key.

## Review one removal

The standalone library, chapter list and open offline chapter use the same
[removal dialog](download-actions.tsx). **More actions → Remove download** opens it.
Compare the selected publication and chapter titles, language, version and any
distinguishing references with the current bounded [host list](download-host.ts).
Start on **Cancel**. Cancel or Escape returns to the action before dispatch.
Recheck the same address and both titles before calling `removeExactChapter`.
An unreadable list allows retry. If the target changed or disappeared, stop
and select again. The two reads cannot make removal atomic with a native rewrite.

Android removes one site-wide chapter file on this device, including every
reader’s saved place in that file. Never ask whose positions exist. Desktop
removes the matching copy in the current site and account or signed-out library.
Neither operation changes online progress. A failed removal keeps the chapter
available for another attempt. After success refresh the inventory and retire
only a matching open copy. [Why removal needs a review](../../../../../docs/research/product-visits/keepdownload.md)

## Switch downloads and return to a passage

The [packaged entry](mobile-offline-entry.tsx) and the [warm route](../../routes/books_.$id.read.tsx)
give the [download list](downloaded-chapters.tsx) the admitted offline chapter’s exact address.
Show that chapter first, then other copies from its catalogue and release. Preserve device order
within the remaining groups. Label the selected text language independently of the interface
locale. Use compact [distinguishing references](download-choices.ts) for matching labels. All
eight entries come from one list call. A missing chapter cannot supply a current row.
Only the online publication supplies Contents and chapter order.
[Reading order and returning after a detour](../../../../../docs/research/product-visits/offlineplace.md)

An observed signed-in reader with device controls can [open the saved place](native-offline.tsx).
Read one position for that account and exact chapter, independently of the list. Show the action
only for a returned position. It reveals the containing visible block on request. A late result
cannot move the page or follow a viewer change. A failed read offers retry. A missing anchor keeps
the place intact. Only an explicit save or replacement writes a position. Keep reconciliation with
the server in the existing online checkpoint review.

The standalone package supplies no account observation. Never infer a viewer from the last download,
query positions for the whole library or put private block coordinates in a chapter link.

## Share one download reference

Use [`exportDownloadedChapterInfo`](download-selection.ts) when the reader wants to pass a
selected reference to another tool. Bind [Desktop](../../../../desktop/README.md#share-one-download-reference)
or [Android](../../../../mobile/README.md#preview-and-export-one-download) to the current visit.
The same function accepts a trusted host's port without a window or router.

```ts
import { exportDownloadedChapterInfo } from './download-selection';

const result = await exportDownloadedChapterInfo(bridge, selectedHref, approveReference, signal);
if (result.state === 'exported') await shareApprovedReference(result.chapter);
```

The host supplies the exact canonical address. Its `approveReference(chapter, signal)` sees only
`href`, `publicationTitle` and `chapterTitle`. Require permission for the intended recipient.
Only a true return from that callback requests delivery. Keep the preview ID out of agent input.
The adapter calls `previewExactChapter`, then `exportExactChapterInfo` on approval. It requests
`cancelExactChapterPreview` on refusal or interruption. A preview lasts at most one minute.

On `changed` or `expired`, select and review the current copy again. On `unavailable`, check the
admitted reader and the download. On `cancelled`, stop. No failure includes a copy. To read
the chapter, reopen the exact address with normal Website or offline admission. Retention
does not grant access to another device's library or authorize sending the body to a model.

## Check the installed host

Use the [offer cases](../../../tests/hosted-book-offline-offer.test.ts),
[local source](../../../tests/hosted-book-offline-source.test.ts) and
[host bridge journey](../../../tests/native/hosted-book-offline-bridge.host.test.ts)
for their respective boundaries. Verify a packaged cold launch separately.
