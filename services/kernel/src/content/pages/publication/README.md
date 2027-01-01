# Page articles and site pages

A Page reserves the slug for the article's lifetime, including time in Trash.
Changing language or kind requires a new address. The same [commands](commands.ts)
apply to posts and site pages. A Page can keep publishing with Blog disabled.
[Page access](../authority.ts) checks the acting account and team role on each request.

## Review a change

An author can open and revise their own articles. An editor, admin or owner can
edit any article and select a release. Use `draft` to read the working copy, or
pass `revisionId` to preview an exact earlier version. The response identifies
the selected revision separately from the current head. A save always appends
a complete [document](revision.ts) and leaves both releases intact.

Use the article's current `versionId` as `expectedVersionId` for every decision.
Retry uncertain commands with the same key and payload. After a precondition
failure, reload the article and compare it with the unsaved work.

| Decision                            | What readers see                                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| Publish now, including a correction | The selected revision replaces both the current and pending selections.                          |
| Publish at a future UTC instant     | The current selection remains until that instant. The new choice replaces any pending selection. |
| Cancel schedule                     | The current selection remains. Cancellation fails once publication is due.                       |
| Withdraw                            | Both selections disappear. The private draft and history remain available.                       |
| Trash                               | Both selections disappear. Authors may trash their own work only when neither selection exists.  |
| Restore                             | The article returns to the desk as a private draft.                                              |

A release has a start and an optional exclusive end. The [public reader](../reading/index.ts)
uses the request clock, so an idle site needs no timer to switch revisions.
The start also supplies the reader's update time. The archive orders by publication
date, then article ID and release start. An original date can predate the release
but cannot make the revision readable early. Without an explicit date, keep the
live article's publication date or use the first release start.
Publication checks the current classification policy and the choices on the
head and selected releases. An article must satisfy required fields. A site
page may omit them. Subject links confer no access and public reads check
disclosure independently.

## Add an image

Save the draft once. Reserve a `blog-image` through `POST /v1/media` using its ID as
`containerId`. Both articles and site pages use this flow. The
[Web uploader](../../../../../../apps/web/src/threads/blog-image-upload.ts) reuses one
reservation per editor attachment and original file. Reservation and completion
require current account update authority and permission to edit that article.
Only the uploader with that permission can inspect a processed, unsaved image.

Use `/media/{mediaId}/blog` for the cover or a document image source. At save,
[claim validation](media-claim.sql) locks up to 32 distinct IDs
in order. Each upload must be processed, available and either owned by the
writer or already claimed by this exact article. Only that article can reuse
its images. Publication checks every reference again before selecting a revision.
External images, linked audio and files require HTTPS.

The Web path asks Kernel to authorize `variant=blog` and serves the largest
stored WebP derivative with private, no-store caching. Originals and explicit
widths are unavailable through this flow. Every request checks the current
Page, owner, article and image. [Live selection](media-live.sql)
checks at most two release slots against the request time and reads the
selected revision's bounded image list. A direct link can display a public or
unlisted release. Private Pages require current membership. Writers can preview
claimed images from revisions they can edit. Trash closes access for everyone.

Native paths resolve on REZICS Web, including for [independent sites](../../../../../../apps/blog/README.md).
Even static exports need the Web origin to display uploaded images. Withdrawing a release
changes access to its native images immediately.

The Page owner retains the [storage charge](../../media-contract.md#storage-attribution) for drafts, historical revisions and
recoverable Trash. An uploader may remove unclaimed uploads from their own
inventory. Contributor erasure detaches their identity from claimed images.
Terminal Page owner erasure [retires one image](media-erase.sql)
per step, including unfinished transfers, and confirms prefix deletion before
removing the article. A failed provider call leaves the same article and media
key available for retry. [HTTP coverage](../../../../test/content/page-media.test.ts)
exercises team uploads, scheduled selection, corrections, withdrawal and revocation.

## Work per request

The [desk](desk.sql) seeks by Page, trash state, update time and article ID.
The author index starts with the account ID. Each page checks at most 64
summaries and one lookahead before applying optional status, kind and text
filters. Follow `next` even after an empty result. Refresh from the start
after an edit moves a record. [History](history.sql) seeks by article, save time
and revision ID and reads at most 50 summaries plus one lookahead.

An exact read or publication loads one canonical body of at most 2 MiB.
Storage grows with saved revisions. A release decision replaces at most
two rows. [Account erasure](erase.ts) removes up to eight historical revisions
at a time, then the head. Contributor erasure clears credit in bounded batches
while preserving Page-owned work. [Publication coverage](../../../../test/content/page-publication.test.ts)
follows a contributor through private review, release and recovery.
