# Review an export on this device

Run these examples from the repository root with the Bun workspace installed. They read the
named files locally and print to standard output. Keep inputs and reports in a private folder.
Use a new output path and check the exit status before using any output. On a Unix shell set
`umask 077` and `set -C` first. These examples neither upload data nor check a live account.

## Make a listening sheet

In [Cite](../../../docs/products/knowledge/cite.md#pick-the-source-you-used), verify two recordings.
Add each once, in listening order, with the exact passage as its location. Save this two-entry
project separately, without chapter groupings. For example, use 01:43–01:52 and 02:08–02:17.

```sh
bun --no-env-file examples/opportunities/exports/lesson.ts citations.rezics.json \
  "Where does the second player take a breath?" > lesson.txt
```

The [sheet](lesson.ts) carries the question, locations, public Subject links and cited
revision numbers. It skips author overrides. Check the current links before distribution.
The project cannot establish the type or availability of a recording. Listeners supply playback.

## Render a public list

[Download the full public ItemList](../../../docs/products/personal/collections.md#put-a-reading-list-on-another-site)
and give its original file to the [renderer](picks.ts).

```sh
bun --no-env-file examples/opportunities/exports/picks.ts collection.jsonld > picks.html
```

Use the resulting ordered list as an HTML fragment. It contains escaped names, canonical
HTTPS links on rezics.com and the occurrence identifier in `data-entry`. Reordered input
is sorted by position. Gaps, repeated identifiers, absent names or a count over 100 stop
generation. A repeated link is legal. Keep the JSON-LD private if a description should stay
off the site. Rebuild with a fresh file after each change. Check the resulting site separately.

## Check episode links

Prepare an approved [visitor Notes file](../../../apps/web/src/knowledge/memo-import.md)
and the proposed replacement, each with **Include link destinations** selected.

```sh
bun --no-env-file examples/opportunities/exports/links.ts approved.json returned.json
```

The [comparison](links.ts) reports changed label and address pairs by position. A repeated
label still counts twice. Inserting a link can shift later comparisons. Exit 2 means differences.
A document with no included links or a spoiler is refused. Use Web for the explicit reveal.
No address is followed. Review the actual episode and the cohost's save options separately.

## Check saved labels

Download two complete [private Library exports](../../../docs/capabilities/library/export.md) from the same
account. Use the exact Subject IDs for the editions or platform releases under review.

```sh
bun --no-env-file examples/opportunities/exports/labels.ts earlier.json later.json "$PRINT_ID" "$EBOOK_ID"
```

[Labels](labels.ts) validates both archives and reports each label ID as kept, renamed,
removed or added on each requested Subject. An empty result can mean a wrong ID or no recorded
membership. The `names` dictionary lists each label ID once with names from the selected
assignments before and after. Names and titles never merge rows. Up to 100 Subjects fit per call. The archives
cannot prove common ownership, entitlement, how a game was obtained or a shelf hierarchy.
Keep these results local. No import or label edit runs.

## Inspect Markdown before leaving

Use a [notebook download](../../../docs/products/personal/knowledge.md#take-selected-notebook-pages-with-you)
and list the call numbers to check. The [folder reader](pages.ts) reads the ZIP in memory.
It lists each page, its recognized local link targets and matching literal substrings.
Exit 2 flags an unresolved recognized link or a requested string missing across the archive.
A number can appear inside another number. Inspect the page and test your offline reader.

```sh
bun --no-env-file examples/opportunities/exports/pages.ts offline rezics-notebook-pages.zip "A 417" "P 33"
bun --no-env-file examples/opportunities/exports/pages.ts compare first.zip second.zip third.zip
```

For a new source export, **compare** reports additions, removals and changed line ranges
between each adjacent pair. Give two or three Markdown-only ZIPs with consistent relative
paths. A common wrapper folder is stripped by the web reader. The comparison uses full
paths below it and normalizes line endings. Keep a consistent wrapper when exporting a
single branch. It cannot detect omitted pages, renames or changed pages inside a notebook.
[Check the transfer record](../../../docs/products/personal/knowledge.md#bring-a-markdown-folder-into-a-notebook)
in Web to recover the current page and decide which changes to keep.

One offline check accepts eight pages. Each comparison archive uses the web folder limits
of 128 entries, 4 MiB of selected Markdown and 64 recognized links per page. Skipped files
stop the operation. No path inside an archive supplies an input or output filename.
