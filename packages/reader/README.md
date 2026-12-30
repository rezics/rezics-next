# Book reader core

Use `@rezics/reader` to drive Book reading from a host-provided source without a router, server, or mounted React
tree. The core owns exact publication and occurrence addresses, result validation, one current page, and bounded
outline and language-selection state. It does not open URLs or decide what a reader is allowed to read.

A chapter selection pairs an occurrence with a body revision and SHA-256. The body identifies either an original
`documentId` in the enclosing publication's catalogue or a reused `postId`. The catalogue opening cannot serve as
a chapter. Equal IDs in different source kinds are distinct selections, including for language changes and resume.

Implement `HostedBookSource` with a stable observation and a subscription that reports its irreversible replacement,
including equal-value replacements. Call `createBookReader(source, address, locale)`, subscribe to its snapshot,
and connect it during the host's mounted lifetime. Disconnect on departure. The host owns disclosure, request
transport, navigation, and any saved position. The same package works with an in-memory source.

For one drawer query, connect [`createBookTitleSearch`](src/title-search.ts) with the admitted chapter,
locale, query and visit guard. Subscribe to its snapshot and request `load('after')` or `load('before')`.
Render the returned pages in order. A `paused` edge can continue after a sparse batch. A `failed` edge
retries the same read. Only `end` proves exhaustion on a live visit. Disconnect on dismissal or a query
change. Replacing the source observation cancels the read and retires both edges and all results.

A title index must return disjoint occurrence windows for this publication, query and language preference.
Otherwise the reader walks bounded sibling metadata in reading order. Both sources supply a previous
cursor on every noninitial page, using null for the way back to the first page. A sibling source also
supports `around` to return from a child and `outlineWindow: 'last'` to enter the previous branch at its
tail. Each revisit checks access again. Keep body revisions distinct even for equal titles.

For a chapter, pass `page.body` directly to `DocumentBody` from `@rezics/editor/reader`. The reader uses
`@rezics/editor/reader-input` and React only for types. The Web app owns the native Kernel adapter, shell,
reading controls, view, and Library integration. This is not an e-book decoder or a standalone app.

The [in-memory rendering witness](../../apps/web/tests/hosted-book-standalone.test.ts) imports this package directly
and uses the existing document renderer without Web routes, session, or network requests.
