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

A chapter exposes the admitted document and optional rendering ports compatible with `@rezics/editor/reader`;
the editor dependency is type-only in this package. The Web app separately owns the native Kernel adapter, shell,
reading controls, view, and Library integration. This is not an e-book decoder or a standalone app.

The [in-memory rendering witness](../../apps/web/tests/hosted-book-standalone.test.ts) imports this package directly
and uses the existing document renderer without Web routes, session, or network requests.
