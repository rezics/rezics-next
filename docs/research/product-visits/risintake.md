# Can a library RIS download identify the book I quoted?

[Current contract](../../capabilities/catalogue/overview.md#return-from-a-citation-manager)

**Use RIS to find a printing when you have the book in hand.** Check one
ISBN and decide which edition you used. Save the passages in Cite. Keep the
original library when a chapter byline, editorial credit or attachment must
make the trip. Even a clean-looking conversion can change who wrote a book.

## Follow a record out of the catalogue

The [University of Arkansas Libraries walkthrough](https://libguides.uark.edu/endnoteexporting/worldcat)
takes a saved WorldCat list through **Cite** and **Download RIS**, then selects
the RefMan RIS filter in EndNote Web. [EndNote supplies that filter](https://endnote.com/downloads/filters/).
Its [2025 tagged import format](https://docs.endnote.com/docs/endnote/2025/v1/windows/en/content/08import/creating_a_taggedenimprtfl.htm)
uses percent-prefixed fields instead. A reader with that file needs a fresh
RIS export. Cite can open an existing local file without a provider account.

Two public examples show what can reach the reader.

- [Koha 24.05.00](https://github.com/Koha-Community/Koha/blob/v24.05.00/C4/Ris.pm#L136-L180)
  (GPL-3.0-or-later) can emit personal added entries as AU and corporate
  names as ED. Its [MARC number handling](https://github.com/Koha-Community/Koha/blob/v24.05.00/C4/Ris.pm#L602-L643)
  puts both ISBN and ISSN in SN. An organization in the editor slot still
  needs checking against the book.
- The [Zotero RIS example at 6538b03](https://github.com/zotero/translators/blob/6538b03fa30878ee48840ffc237e3c39c57bc1cc/RIS.js#L6872)
  includes Mannheim and Leipzig holdings, a German book title in T1, series
  in T2, volume 7 and publication year 2009. Using the series for the title
  or the year as the edition would mislead a reader comparing two printings.
  Holdings, links and subject keywords have no part in that decision.

These are published instructions and source examples. I did not sign in
to a library, inspect a personal collection or run EndNote.

## Where the converters disagree

[Zotero’s book mapping](https://github.com/zotero/translators/blob/6538b03fa30878ee48840ffc237e3c39c57bc1cc/RIS.js#L247-L269)
uses A2 for a series editor, A3 for an editor and A4 for a translator.
Its [EndNote adjustment](https://github.com/zotero/translators/blob/6538b03fa30878ee48840ffc237e3c39c57bc1cc/RIS.js#L1168-L1186)
moves AU names on EDBOOK into editorial credits. Zotero describes its
[default license](https://www.zotero.org/support/dev/source_code) as AGPLv3.
[JabRef 6.0](https://github.com/JabRef/jabref/blob/v6.0/jablib/src/main/java/org/jabref/logic/importer/fileformat/RisImporter.java#L148-L165)
([MIT](https://github.com/JabRef/jabref/blob/v6.0/LICENSE)) groups A3 and A4
with authors. Even a perfectly parsed tag can give a different byline.

I also ran a synthetic mixed selection through
[Pandoc 3.9](https://github.com/jgm/pandoc/blob/3.9/src/Text/Pandoc/Readers/RIS.hs#L111-L135)
(GPL-2.0-or-later) with `-f ris -t csljson`. An indented continuation
of T1 stopped that conversion. After joining the two title lines, the book’s
SN appeared as ISSN, a group name split into given and family names and
the edited book’s AU became an author. Only the first of two conflicting
numbers survived. Checking that output alone would hide the conflict.

## A choice that survives the manuscript

In [Cite](../../products/knowledge/cite.md#check-a-library-ris-export) keep
the original record position even when filtering the file. Two identical
numbers in different spellings can agree. Two different numbers, a missing
number and a chapter carrying its parent ISBN all require separate review.
Reading up to 500 entries locally costs no catalogue requests. Checking one
book costs an ISBN lookup and up to eight public reads. Choosing a second
printing takes another decision. Reuse the existing editor to accept or
correct explicit authors only when a byline is missing.

In the [signed-out Web example](../../../apps/web/src/stories/catalogue/cite.stories.tsx)
the paperback and hardback share an ISBN. I chose the paperback for pages
10 and 45, then filtered for a contributor on the second file page and chose
the hardback for page 10. Reopening the project yielded two checked sources
and three passages. Pandoc rendered the downloaded BibLaTeX and the
[three markers](citekeys.md) as Mori and Sunset Survey (2019, 10 and 45)
and Kwan (2018, 10). Both retained the public translator. The file’s editor
and page total supplied neither an author nor a passage location. This was
a synthetic catalogue and local consumer, with no live coverage claim.

Change the first passage to a chapter written by a guest in the edited
volume. The same ISBN, date and printing could now all be right and the
attribution still wrong. **Keep that citation in the manager.** Moving it
would require a distinct chapter placement and its own verified credits.
