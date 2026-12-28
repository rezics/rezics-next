# Which occurrence will I see when I turn the card over?

[Current contract](../../../apps/web/src/library/continue/study.md#choose-an-answer)

**Choose a range inside one readable bookmark block.** Keep the ordinary
first excerpt for a short paragraph. For a longer one, let the writer move
within it, check a repeated phrase in context and review the actual answer
before saving. Every later reveal must find the same source.

## What to take from the other workflows

[Readwise Mastery](https://docs.readwise.io/highlights/guides/mastery)
starts a question from a chosen highlight. The writer can use that highlight
as the answer. Our account bookmark identifies a block, which can be much
larger than the intended answer. Forcing a reader to ask about the beginning
of the block, or to give away the answer by typing it into the question,
loses that advantage.

The [Anki editor](https://docs.ankiweb.net/manual/editing#cloze-deletion)
lets the writer pick particular words to hide. In
[Anki 25.09's renderer](https://github.com/ankitects/anki/blob/25.09/rslib/src/cloze.rs#L356-L385)
(GNU AGPL v3 or later), rendering a cloze depends on the requested ordinal.
The full renderer returns an empty result when it cannot find the requested
cloze. Here a failed lookup must also prevent grading. Showing the first
1,200 characters instead could give a reader credit for seeing a different
answer. Anki renders note text. Study has to request a publication again.

The [W3C Web Annotation Data Model](https://www.w3.org/TR/annotation-model/#text-position-selector)
counts from zero and excludes the end of a selection. Its warning about edits
explains why coordinates need a check on the representation. REZICS
[device quotations](../../../apps/web/src/books/reader/progress.md) already
let a reader disambiguate repeated words. That choice is useful here, but
a rendered paragraph's offsets cannot simply be applied to the server's
visible study text. The latter excludes hidden material and trims whitespace.

These observations come from public guides, a standards recommendation and
pinned source, without signing into the other products.

## When two answers look the same

In **Library → Continue → Account bookmarks**, the synthetic bookmark
**Lamp in the window** points to a paragraph of 1,373 code points.
A blue sail and a gold sail carry the same inscription. The question asks
about the gold one. Both occurrences lie beyond the first 1,200 characters.

On the mounted Web page at phone and desktop widths, I wrote the question
before choosing an answer. The first section had no match. **Later text**
found both. Moving to the second highlighted the words beside the gold sail.
The preview showed characters 1,269–1,278 and preserved my question.
The downloaded card contained the range `[1268, 1278)` and a source fingerprint.
Moving the range 43 places earlier in a copy of the file produced a visible
conflict even though both the question and the answer text were identical.
Accepting the replacement showed the first position. Undo recovered the second.

Why restart the schedule? A successful recall of the inscription tells us
little about the destination written next to it. I changed the answer to the
final French direction, including a compass emoji and the Chinese port name.
The card became due with zero reviews. Undo restored its previous position,
miss and recorded decision. Rewording only the question had preserved them.
This rule also restarts an edited card if a reader selects a different occurrence
of the same phrase. It avoids assuming the two contexts are interchangeable.
An explicit file replacement instead brings the incoming card's own counters.

These visits used fictional books, the real browser deck and simulated publication
access. A file with a mismatched fingerprint and a due card gave no excerpt or
grade. Choosing again repaired the card while the block was readable. With the
publication withdrawn, a fresh reveal also refused the answer. Fingerprints
help detect stale references. They cannot authenticate an edited file.

A second visit used the unmodified download after removing the card.
Import brought back the second occurrence. **Practice all** revealed it with
the same stored deck version and no grade controls. The saved set format
remains a list of references and questions. Moving only a set keeps each
destination card's own answer selection.

## When to choose a different workflow

A student may need a quotation spanning two paragraphs, or an answer that will
work offline after a lending period ends. This design cannot deliver either.
It only searches the displayed section, up to 1,200 code points, and requires
fresh access to the exact block. A different requirement for independently
authored answers would favor ordinary flashcards with their own answer field.
Use Reader to return to the broader passage while it remains available.
