# Video citations in published Posts

A video block cites a Subject. A timeline pins the cut, a package can pin its encoding and
a passage uses milliseconds with an exclusive end. A citation beginning at zero differs from
a whole cut. Keep every supplied field. Editing the Post changes the placement even if the
author reuses both the node ID and the same passage.

## Open a placement

For an embed, send the current `threadId`, `postId`, `revisionId` and document `nodeId`
together in `post`, alongside the exact `reference`. Gallery and Post placements are mutually
exclusive. A reader may explicitly reveal a concealed node in the Post. Its citation stays
out of reverse discovery. Clients should make no request for it before reveal.

The [point check](posts.ts) asks for [current Post metadata](../thread-reading-contract.md#exact-thread-and-post-metadata)
without requesting a historical revision. It checks the author on the Account home for erasure
before closing the original Thread, ancestry, Realm, moderation and Access observations. The
[node lookup](read-post-videos.sql) runs in that closing Post snapshot. A readable revision
in history cannot keep a removed placement alive. Playback still needs the independently
admitted work, publication, audience, rights and exact use at delivery.

## Find the Posts that cite a work

Send `POST /v1/videos/appearances` with `subjectId` and, on subsequent requests, the previous
`nextCursor` as `cursor`. Each item contains just `post` and `reference`. Read the Post itself
to display its text. A citation may remain readable after the referenced package is withdrawn.

The operation admits the work in Global. The [candidate window](post-appearances.sql) seeks by
Subject, descending revision UUID and document order within the revision. Each request reads
current state. Restart to see newer edits. Continue on an empty page with a non-null cursor.
The sealed cursor expires in 15 minutes and binds the last examined key, reader credentials,
Subject, page size and native placement generation. Restart on `invalid_cursor`. A missing
or changing [co-located source](../../../../../docs/architecture/scale.md#data-access)
returns `partition_unavailable`. Direct placement checks remain routed.

## Writes and erasure

The [Post commands](../commands.ts) derive [typed nodes](post-index.ts) from the normalized
original document when creating a published opening or reply, publishing a draft or revising
a published Post. The projection shares the head transaction. It never changes discussion
topics. Drafts, extension payloads and alternate language bodies contribute no entries.
The same concealment predicate used in document previews applies down the full ancestor path.

`content.post_video` links each entry to one immutable revision on its Post route. It stores
the node key, ordinal, typed citation and visibility flags. The Post trigger deletes the old
set on head replacement, including a change to plain text. A takedown or [reversible deletion](../revisions-contract.md#deletion)
suspends that head. Restoration still requires current reader authority. Neither Trash stage removes the entries. Only terminal account disposition removes them in the same transaction. The separate
Account check covers the interval before author cleanup reaches this Post.

## Cost

- For a canonical document of at most 2 MiB, each video atom requires at least 100 bytes
  even before default attributes. A head has at most 20,971 entries. One traversal and one
  set insert for a nonempty projection accompany the normal write. A transition touches
  only that Post's old and new sets. Charge indexed work for every affected key, including
  cleanup on each Post in a bulk erasure page. No scan of a work's other appearances occurs.
- A point needs one current Post observation and its retained close, one routed author
  lookup and one `(route, post_id, node_key)` seek. These observations read metadata only.
  Each native chain checks up to 33 Posts plus its Thread and revision, with the ordinary
  publication and Access checks. No revision body crosses the database boundary.
- A page checks coverage twice. The partial `post_video_appearances` index seeks
  `(subject_id, revision_id, -ordinal)` in `O(log N + 13)` for `N` indexed appearances.
  Twelve consumed keys share one observation and close per distinct Post, at most twelve
  author lookups and twelve exact node seeks. Each indexed point costs a logarithmic descent
  in its relation. The thirteenth row only signals continuation. Denial never triggers a refill.
  Node IDs are bounded to 256 characters. Captions, author names and titles stay out of the page.

[Regression cases](../../../test/content/video-posts.test.ts) cover exact pins, retained history,
concealment, a changed source during disclosure, sparse pagination, restoration and delayed erasure.
