# Serving a chapter shared by several books

[Current contract](../../products/applications/reader.md)

A reader opens a chapter through a particular book. The underlying text can be shared. Its placement determines which chapter to offer next and whether the reader may still open this one.

## Providing the works

Measure [direct delivery](../../architecture/scale.md#providing-content-at-scale) from the requested
work to the first usable passage and the return to the same location. A Post already has revisions
and its document can declare a language. For a chapter based on that Post, charge one exact
read plus the Book's decisions about placement, title, language binding and consent. A manuscript
has its own source and grants. Both use the same document format. Count repeated body loads
and validation passes. Vary paragraph count and bytes independently of catalogue size.

## Change one thing at a time

Publish a single Post revision in two books. Place it twice in the first book, with different neighbours.
Open each occurrence directly and through its table of contents. The three addresses must still produce
the same text when admitted. Moving one occurrence may change the next chapter in only one book.
Record the source revision, occurrence and next address separately.

1. Remove the first occurrence after its source is selected but before disclosure. A retained document
   cannot grant access to that address. Reopen through the other occurrence and the other book.
2. Withdraw the shared source. Repeat all three reads, including a read that would hit a warm document
   cache. No remaining placement can make a withdrawn text readable.
3. Restore the source with a different published revision. Compare a pinned link with one following the
   current publication. Record the exact revision and language each resolves to. A draft edit alone
   cannot update a published chapter.

Use the [disclosure cases](../../../services/kernel/test/content/hosted-occurrence-metadata.test.ts)
and [language selection](../../../services/kernel/test/content/hosted-chapter-languages.test.ts)
to identify the final checks. The [document snapshot](../../../packages/document/src/snapshot.ts)
can avoid parsing identical bytes. It has no record of a reader’s rights.

## Separating reuse from delivery

Compare one repeatedly opened document with a rotating set larger than the retained set. Keep byte
size, document shape and placement count constant within each pair. Verify identical output and final
disclosure before comparing time. Report the hit fraction, validation, source read, admission,
transport and first readable paint separately. A faster parse alone cannot predict a page turn.
