# Which parts of a book note can a writer reuse?

[Current contract](../../capabilities/catalogue/overview.md#chicago-print-book-notes)

**Reuse the wording the writer has checked for this edition. Rebuild each
note from its passage.** A page number, a lead-in such as “see also” and
the decision to repeat the full publication details can all change while
the name on the title page stays the same.

## The fourth footnote

A writer has eight passages from one paperback and a ninth from a hardback
with the same ISBN. The catalogue label includes the binding. A project
supplies the byline Evelyn van der Meer as one name. In the original
[Cite note workflow](citestyle.md) the writer removed the binding from
the full title, chose *Borrowed Days* as the short title and entered
van der Meer. Choosing another passage lost that work. Switching to a full
note and back did the same. The field also accepted an unrelated author.

A “copy previous note” command would save typing. On the fourth passage,
it would silently point readers to page 50 instead of 74. Even a correct
replacement page leaves a short note where the writer wants to start
a new section with the full credit.

## What the other tools keep

I read public instructions and inspected the cited implementation. The
hands-on clipboard observations below are from REZICS.

- **Zotero** gives an item a [Short Title](https://www.zotero.org/support/kb/item_types_and_fields)
  for later citations. In the [Word plugin](https://www.zotero.org/support/word_processor_plugin_usage),
  open a cited item to enter its locator, prefix and suffix. Refresh applies
  library changes to linked fields. A title can belong to an item across
  documents. In Cite the correction may be private to the current paper,
  and a copied note has no live field.
- **Pandoc** lets a writer put different locators and surrounding words
  on two items in a [single citation](https://pandoc.org/MANUAL.html#citation-syntax).
  Its heuristics distinguish locator labels from surrounding text. Keep
  this route for a manuscript with citation keys and explanatory prose.
  The print book note accepts just a whole book, page or range.
- **[citeproc 0.14.3](https://github.com/jgm/citeproc/blob/32ef32e9339e66939750d8dc1ef12cdde979f3f8/citeproc.cabal#L1-L10)**
  (BSD-2-Clause) models the [occurrence](https://github.com/jgm/citeproc/blob/32ef32e9339e66939750d8dc1ef12cdde979f3f8/src/Citeproc/Types.hs#L276-L285)
  with its own locator and surrounding text, separate from the
  [reference variables](https://github.com/jgm/citeproc/blob/32ef32e9339e66939750d8dc1ef12cdde979f3f8/src/Citeproc/Types.hs#L874-L881).
  Its [name representation](https://github.com/jgm/citeproc/blob/32ef32e9339e66939750d8dc1ef12cdde979f3f8/src/Citeproc/Types.hs#L1175-L1185)
  can distinguish two kinds of particle. A catalogue display name lacks
  that distinction.

The [CSL name rules](https://docs.citationstyles.org/en/stable/specification.html#name)
show how the same particle can stay with one surname and disappear from
another. Taking the final word fails for some names. The
[Cal State Channel Islands Chicago 18 guide](https://www.csuci.edu/student-life/writing-center/pdf/citations/wmc-chicago-notesbib-18threv2026.pdf#page=2)
illustrates shortened notes after a full citation. Neither tells the
writer which words in an unstructured label form this particular surname.
Check the credited words in order and let the writer choose. Even a match
cannot certify a surname or establish a reader-supplied author’s identity.

## What survived a switch

In the [routed Web example](../../../apps/web/src/stories/catalogue/cite.stories.tsx)
I loaded the nine passages and used **Reuse for this edition** on the
full title and separately on the short note. The next page read van der Meer, *Borrowed Days*, 50.
Choosing the full note on page 74 restored the translator and 2019
imprint. Editing only the fifth note left the sixth unchanged. Updating
the sixth made the correction available on the seventh and eighth.
Clearing the short choice left the full title available.

In desktop and phone emulation I captured both clipboard formats for
each note. All eight matched the previews. In the separate **Repeated
Book Notes** story the two books have distinct ISBNs. Chrome preserved
the title’s italics in a keyboard paste into an editable field. A fresh
check starts over.
The [writer’s guide](../../products/knowledge/cite.md#reuse-a-title-and-name-across-book-notes)
explains the preview lifetime and clearing controls.

## When a dot has two jobs

[A Hong Kong library guide](https://evs.edu.hk/sites/evs/files/web/Library/Zotero/Zotero%20%E6%A8%A1%E6%9D%BF%E7%9A%84%E6%87%89%E7%94%A8%E8%AA%AA%E6%98%8E.pdf#page=2)
asks writers using its template to check later notes for transliterated names.
[Hitotsubashi's journal instructions](https://gensha.hit-u.ac.jp/alumni/documents/bulletin-guideline/2025_sup.pdf#page=6)
include a Japanese middle dot in names written in katakana. Each describes its
own conventions. Cite's output here is an English Chicago 18 book note.

In **Shorten two credited names with different word order**, try 梅爾 and
德·梅爾 for the first surname. Both occur in the credit. The printed names
alone cannot settle that choice. The exercise uses 德·梅爾 and カネダ. The first dot in
艾拉·德·梅爾 separates the given name from the family name. The second belongs
in the family name. The other writer's name starts with the surname.

The paired byline initially failed the short note check. After accepting the printed
boundaries, reuse carries those choices from 45–46 to 50. In the bibliography,
enter the first writer's exact parts and leave カネダ・アキ intact. Omitting
德 or changing the inner dot to a period fails the full credit check. Confirm
each writer's preferred form separately.

## When reuse would mislead

The hardback needs a separate credit check. Supplying the same author
makes the two short notes indistinguishable. Keep the full publication
details, even on a repeat. Check other reviewed titles as well as
catalogue labels. A collision discovered after pasting still needs a
manual correction. If both imprints look identical, or several writers
are moving live citations across chapters, use a library with complete
edition records and document integration. A temporary choice in a
twelve-passage preview cannot settle either problem.
