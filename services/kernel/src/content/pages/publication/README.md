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

Save the draft once to obtain its article ID, then upload a cover or insert
an image in the editor. Save again to attach the upload. Each revision
can use up to 32 distinct native images across the cover and body. Multiple
uses of the same upload count once. Images can also use HTTPS URLs. Linked
audio and files require HTTPS.

The [Media contract](../../media-contract.md#page-articles) describes upload,
preview and release access. Native paths resolve on REZICS Web. Independent
sites need a reachable Web origin even after static export. Correcting or
withdrawing a release changes access to its native images immediately.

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
