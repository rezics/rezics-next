# When a progress record can be resumed

[Current contract](../../products/personal/progress.md)

Compare the meaning of a time offset, page number, chapter and structural position before offering a return action. [Progress and Continue](../../products/personal/progress.md)

## Primary evidence and provenance

All reference code was read as untrusted data; nothing was installed, built or executed. Existing clones were
reused beneath `.reference/`; source links below pin their inspected commits.
No implementation files or long passages are proposed for copying into REZICS.

| Comparison | Retained source / version | Licence and limits |
| --- | --- | --- |
| BookWyrm | `shelves/bookwyrm`, commit `fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4`; [repository][bw-repo] | [Anti-Capitalist Software License 1.4][bw-licence], `LICENSE.md`; restricted source-available software, not a permissive implementation dependency. |
| EPUB | [CFI 1.1][cfi], IDPF Recommended Specification, 5 January 2017; [EPUB 3.3][epub], W3C Recommendation, 13 January 2026 | CFI carries IDPF copyright and restrictions on changed reproduction; EPUB 3.3 links the [W3C Software and Document License 2023][w3c-licence]. Standards were read on their official sites; no reference clone was needed. |
| Komga | `shelves/komga`, commit `023ec905c10a35bbb8e29095420d266cd3adad60`; [repository][komga-repo] | [MIT][komga-licence], `LICENSE`. Live official guides supplement the pinned implementation; they need not describe exactly that commit. |

### BookWyrm: an edition is a target, but switching can rewrite the association

**Facts.** `bookwyrm/models/book.py` separates `Work` and `Edition`, with `Edition.parent_work` and nullable
`pages`; its book URL uses `/book/{id}`. `models/readthrough.py` stores a distinct `ReadThrough` referencing an
`Edition`, integer page/percent progress, dates and active state; `ProgressUpdate` references that readthrough.
Starting reading creates a fresh readthrough in `views/reading.py`. These are catalogue/occurrence identities,
not immutable content digests. [Book model][bw-book], [readthrough model][bw-progress], [reading actions][bw-reading].

**Facts.** The explicit POST `switch_edition` in `views/books/editions.py` finds this user's readthroughs across
the selected edition's parent work and assigns each to the new edition. It does not filter to active reads or
rescale progress in that function. This is evidence of an intentional edition-switch operation, **not** evidence
of retained immutable edition meaning. [Edition switch, lines 85–129][bw-editions].

The official [reading-status guide][bw-guide] documents second reads and visible reading dates, and makes posting
a reading-status update a choice. It does not specify cross-edition page equivalence. No sparse completed-unit
set or content-revision migration guarantee was found in the inspected models and switch path.

**Inference for REZICS.** A person needs a visible version choice and distinct reread occurrence. BookWyrm's
association rewrite is incompatible with REZICS's immutable accepted session history; borrow the explicit choice,
not its retargeting behavior. Page `120` cannot be interpreted as page `120` of another edition from this evidence.

### EPUB: a locator can be corrected, but correction is a separate semantic operation

**Facts.** CFI 1.1 §§2.2, 3.1 and 3.5 address locations within an EPUB through structural steps and offsets.
XML-ID and text assertions can detect displaced targets; correction can relocate them after changes. A failed
assertion without a recoverable target makes the reference invalid. If assertions cannot be checked, they must
be ignored. The specification encourages replacing stale CFIs with corrected ones where possible. It does not
define a person's completed-unit set or reread history. [CFI 1.1][cfi].

**Facts.** EPUB 3.3 §5.4 distinguishes the package's `unique-identifier` reference to `dc:identifier` from
`package.version`, which identifies format conformance and remains `3.0`. §5.5.5 requires `dcterms:modified`
and recommends updating it when the publication changes. Current EPUB 3.3 no longer defines the older
“release identifier” term. These metadata fields are not an immutable content hash. [EPUB 3.3][epub].

**Inference for REZICS.** Even a standardized locator needs a known target and a declared correction policy;
its numeric steps are not portable unit identity. Our `locator` string has no declared CFI syntax or resolver.
Do not parse it, correct it, or overwrite an earlier intent under this research. If a future reader supplies a
corrected location, that needs its own version-bound contract and explicit recording semantics. Deleted text,
ambiguous matches and cross-edition equivalence remain unknown here, not an implied successful migration.

### Komga: per-item progress and explicit unavailability, with a narrower recovery rule

**Facts.** `domain/model/Book.kt` has a generated string `id`, separate `number`, file URL, hashes and modification
metadata. `ReadProgress.kt` carries `bookId`, `userId`, `page`, `completed`, dates and optional `R2Locator`.
`ReadProgressDao.kt` reads by book/user and upserts the current value. In `BookLifecycle.kt`, `markReadProgress`
validates against the current media page count and sets completion at the final page; explicit mark-completed
and delete-progress operations also exist. These are independent per-book values, not a single contiguous
series prefix, and this inspected progress store is not an append-only reread-session model.
[Book][komga-book], [progress model][komga-progress], [DAO][komga-dao], [lifecycle][komga-lifecycle].

The official [progress guide][komga-read] shows separate book and series indicators and manual read/unread
actions. The [trash guide][komga-trash] documents an Unavailable indicator when files disappear, restoration
when the expected file returns, and loss of automatic restoration after emptying trash. Hash-assisted move/rename
recovery requires a retained file hash. This is concrete evidence for distinguishing temporary absence from
permanent removal; it is not a promise to align changed editions or reordered pages.

**Unknowns.** The inspected paths do not establish how arbitrary replacement content preserves old page meaning,
or a general sparse-unit migration protocol. Hash-based recovery of a moved file must not be generalized to
semantic matching of different content. No Komga matching algorithm is recommended for REZICS.

### Shared patterns and consequential differences

**Inference from the comparisons:** target identity, position and completion are separate concepts. A catalogue
edition, EPUB path or book number supplies different evidence; matching visible ordinal labels alone proves
no equivalence. All three make location/progress intelligible within a target, rather than establishing a
universal progress number transferable between publications. Source loss can be represented explicitly instead
of being mistaken for zero progress. Komga provides the concrete unavailable/recovery example.

They do **not** share REZICS's historical-preservation rule: BookWyrm repoints readthroughs, CFI recommends locator
correction, and Komga upserts per-book progress and can infer completion at the final page. Those differences
are reasons to retain the repository's explicit completion, immutable pin and append-only intent contracts.
None of these sources demonstrates a safe automatic conversion of `{1,3,7}` to a prefix or to current units.

[bw-book]: https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/models/book.py
[bw-editions]: https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/views/books/editions.py#L85-L129
[bw-guide]: https://docs.joinbookwyrm.com/shelves.html
[bw-licence]: https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/LICENSE.md
[bw-progress]: https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/models/readthrough.py
[bw-reading]: https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/views/reading.py
[bw-repo]: https://github.com/bookwyrm-social/bookwyrm/tree/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4
[cfi]: https://idpf.org/epub/linking/cfi/
[epub]: https://www.w3.org/TR/2026/REC-epub-33-20260113/
[komga-book]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/main/kotlin/org/gotson/komga/domain/model/Book.kt
[komga-dao]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/main/kotlin/org/gotson/komga/infrastructure/jooq/main/ReadProgressDao.kt
[komga-licence]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/LICENSE
[komga-lifecycle]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/main/kotlin/org/gotson/komga/domain/service/BookLifecycle.kt
[komga-progress]: https://github.com/gotson/komga/blob/023ec905c10a35bbb8e29095420d266cd3adad60/komga/src/main/kotlin/org/gotson/komga/domain/model/ReadProgress.kt
[komga-read]: https://komga.org/docs/guides/read-progress/
[komga-repo]: https://github.com/gotson/komga/tree/023ec905c10a35bbb8e29095420d266cd3adad60
[komga-trash]: https://komga.org/docs/guides/trash/
[w3c-licence]: https://www.w3.org/copyright/software-license-2023/
