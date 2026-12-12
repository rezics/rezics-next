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
same request and key. Refreshing the Book metadata within that visit preserves the pending command and
confirmed placements. A new visit can reopen saved chapters through **Chapter drafts**. Selecting the files
for a new import creates new chapters, even if some titles match.

If the outline changed after saving an original chapter, **Continue from current draft** checks the new
outline for that document, one page of up to 20 entries per request. Choose **Next outline page** to
continue checking the same outline revision. If the draft changes again, restart the check from the new
head. An existing root placement with the reviewed revision, digest and title counts once. Only reaching
the end without a match allows Studio to append the saved revision. A conflicting placement or a withheld
chapter stops the import for review. Equal titles on different documents remain distinct.

Import leaves publication and reuse consent unchanged. Review the draft and select exact revisions separately
when preparing a release.

[Write and retry cases](hosted-import-write.test.ts) · [Manuscript checks](hosted-import-manuscript.test.ts)
