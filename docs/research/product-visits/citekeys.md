# Will a citation still point to the same printing after a rewrite?

[Current contract](../../capabilities/catalogue/overview.md#stable-passage-keys-for-pandoc)

**Use Cite for checked passages in a Pandoc draft when the sources are in
the public catalogue.** Keep an established manuscript in its library manager
if it depends on linked fields, existing keys or automatic updates. A change
on page 80 should never depend on remembering how page 1 used to be ordered.

## Follow one reference through a change

Start with a paperback. Cite pages 10 and 45 in different paragraphs. Add
a hardback with the same ISBN, cite page 10, then move that passage to the
top. With first-use numbering, the old `[1, p. 10]` still looks valid beside
the new bibliography. It now sends the reader to the hardback. The
[project comparison](citehistory.md) can flag that risk. It cannot find
where the writer pasted the old string.

I read the public manuals and inspected these versioned source files.
The desktop integrations below are documented behaviour. I used a local
Pandoc reader for the separate example below.

- **Zotero.** In the [Word plugin](https://www.zotero.org/support/word_processor_plugin_usage),
  open the citation, choose the cited item and enter a locator. Correct the
  item once and refresh the document. [Zotero 7.0.15 integration code](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/integration.js)
  (AGPL-3.0-or-later) indexes citations by item ID and tracks the citation
  fields. Cite can reuse one record for two passages. A clipboard export
  lacks that document index, so it must leave replacement to the writer.
- **Better BibTeX.** Its [key guide](https://retorque.re/zotero-better-bibtex/citing/)
  explains why order-dependent suffixes and corrected metadata can break
  references. A writer can fix a key and insert a Markdown or LaTeX citation.
  The [v7.0.0 key manager](https://github.com/retorquere/zotero-better-bibtex/blob/v7.0.0/content/key-manager.ts)
  ([ISC](https://github.com/retorquere/zotero-better-bibtex/blob/v7.0.0/package.json))
  tracks pinned values and tries postfixes against existing keys in
  `propose`. A fresh Cite project has no access to a library’s reserved names.
- **JabRef.** The [citation key generator](https://docs.jabref.org/setup/citationkeypatterns)
  offers patterns per entry type and library. A missing field contributes
  no text. The [v6.0 generator](https://github.com/JabRef/jabref/blob/v6.0/jablib/src/main/java/org/jabref/logic/citationkeypattern/CitationKeyGenerator.java)
  ([MIT](https://github.com/JabRef/jabref/blob/v6.0/LICENSE)) checks database
  occurrences and reserved keys before assigning suffixes. In Cite two books
  can both lack an author. Even a complete author and year can coincide.
  A suffix chosen from today’s twelve passages cannot account for a separate
  file exported last week.
- **Pandoc.** The [citation syntax](https://pandoc.org/MANUAL.html#citation-syntax)
  puts a key and optional locator in the document. The parser uses language
  heuristics to distinguish locations from suffixes. The [3.9 BibLaTeX reader](https://github.com/jgm/pandoc/blob/3.9/src/Text/Pandoc/Citeproc/BibTeX.hs)
  ([project GPL-2.0-or-later](https://github.com/jgm/pandoc/blob/3.9/pandoc.cabal),
  file marked BSD-style) maps translator names and total page count separately
  and reads music as a recording. Putting 45 in the book’s page field would
  change what every citation describes.

## What the writer gets

In [Cite](../../products/knowledge/cite.md#write-with-pandoc-and-biblatex),
check the exact edition, add both passages and save the private project.
After a fresh check, select **BibLaTeX**, choose a passage and copy the
Markdown citation into a sentence. Use **Sources** to investigate that
printing. The file preview always covers the whole list. The writer can
correct missing bylines, copy the file manually if blocked and download
again after editing. One full public ID supplies one copyable key, even
when the title uses another script. This costs more characters than a
surname, but requires no saved mapping or access to another project.

In the [synthetic Web example](../../../apps/web/src/stories/catalogue/cite.stories.tsx),
I opened a saved project, moved the hardback first and added pages 20–23.
I rendered the original three markers and the new one against the revised
download with Pandoc 3.9 and `--citeproc`. The two paperback passages still
resolved to the 2019 printing. The new range and the other page 10 resolved
to the 2018 printing. Both entries retained the translator. Reopening the
edited project reproduced the same file.

In a separate formatter example, two records with the same Japanese title,
two identical literal credits and the same year rendered with distinct year
suffixes. A third book with no author kept its translator and no author in
the parsed data. The default rendering used the translator. The parser
ignored the custom performer field. Inspect the result before submission.
A style’s display choices do not establish the underlying credits.

## When the recommendation changes

Now suppose the next chapter cites a thirteenth passage, and a coauthor
already used a JabRef key for the paperback. A second Cite project can
reproduce the public key but cannot know that the coauthor’s key describes
the same copy. Appending both files can duplicate the work or repeat a
key. Keep the shared library authoritative. Reconcile editions there and
keep its existing keys. For a Word manuscript with live Zotero fields,
edit the citation in Word and refresh. Neither task is solved by pasting
new text over a live reference.
