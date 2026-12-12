# Chapter sources, placement and recovery

An author with [Book import access](README.md#book-manuscript-import) reviews the files and selects **Import
selected chapters** to save and place them in order. Studio checks the import grant, current account and
authorization epoch, ownership and private opening again for each operation. The opening determines where
the text is saved, even when the outline already contains chapters from several sources.

- For an original Book, each chapter becomes a private manuscript document in this Book with the opening's
  licence and Subjects. Import never starts a discussion. The author can reopen a saved chapter in this
  Book's drafts if placement is interrupted.
- For a Book started from a discussion, each chapter becomes a private Post on the opening's board with
  the same licence and Subjects. A saved Post remains in the account's private drafts if placement fails.

Studio confirms the exact saved revision and digest before appending a root chapter to the expected outline
revision. Saving and placing use separate keys. A lost response can be retried in the same visit with the
same request and key. If the outline changed, **Continue from current draft** reads the new head and retries
placement of the saved revision without creating a second chapter. Progress counts confirmed placements.

Import leaves publication and reuse consent unchanged. Review the draft and select exact revisions separately
when preparing a release.

[Write and retry cases](hosted-import-write.test.ts) · [Manuscript checks](hosted-import-manuscript.test.ts)
