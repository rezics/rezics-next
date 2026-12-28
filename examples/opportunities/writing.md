# Check local writing files

Run the [Bun command](writing.ts) from a trusted checkout with workspace dependencies
installed. Use only approved local copies. The command reads the named inputs and writes
to standard output. It never opens a link, uploads a file, applies an edit or contacts a
reader. Arguments, output and errors can contain private details. Keep them out of shared
logs. Use a new private filename for any redirected output.

```sh
writer=examples/opportunities/writing.ts
samples=examples/opportunities/writing
bun "$writer" --help
```

Reports are JSON. `beta` and `round` produce [Research tables](README.md#open-a-starter).
Use UTF-8 files up to 16 MiB each. The smaller limits for review copies (1 MiB),
Cite projects (32 KiB) and tables (3 MiB, 200 records) still apply. On error discard
the output, correct the input and rerun. Keep inputs fixed between pages.
**Never send a report as the proof.** It can contain private text outside your selection.

## Check terms

Fill [Terms](terms.research-table.json) with original names in Title. Give confirmed
wording and intentional exceptions separate rows, with location in Source or page.
Save the table. Supply the exact Language value followed by up to 16 volumes.

```sh
bun "$writer" terms "$samples/terms.research-table.json" en "$samples/first.md" "$samples/second.md"
```

Compare the matching row numbers with each context. In volume two, keep the flashback
on line 5. Check line 8 for a missed rename. The shorter Mira also occurs inside
Mirabel on line 2. The search includes every decision, plain text, code and links.
It never suppresses a spelling because one occurrence was an exception. Use
[Local Editor](../../docs/products/applications/local-editor.md#replace-a-name-across-chapters)
to review and change only the intended occurrences.

Literal reports use case-insensitive substring matches grouped by query, including
overlaps. Check `nextPage` on each volume. Repeat with `--page 2` and continue until
null. Every page holds up to 200 matches per file. Lines and columns start at 1.
Raw offsets are UTF-16, starting at 0 with an exclusive end, including original line
breaks. Restart after a file or query change. Each invocation scans the selected files
in order and keeps only this page’s excerpts. Limit searches to 400 single-line terms
of at most 1,024 UTF-16 units each.

## Compare reader returns

Keep the original [Studio TXT](../../docs/products/creation/studio.md#check-a-returned-chapter)
and exact version ID at each handoff. Download a fresh review copy after saving.
For the [two gates exercise](README.md#check-two-matching-corrections), give the
current copy first. Then give up to 16 groups of reader code, version ID, retained
original and return from that reader. The labels below stand in for the recorded IDs.

```sh
bun "$writer" beta current.txt A v1 sent-a.txt return-a.txt B v2 sent-b.txt return-b.txt > feedback.research-table.json
```

Check the count and `nextPage` on standard error. Use `--page 2` and a **new**
output name for the next 200 suggestions. Open each table privately. **Compare
readers** groups candidates by current line. **After editing** includes every
different handout and unresolved match. Each row keeps the outgoing fingerprint,
paragraph number, reader code and version. Finding shows the preceding paragraph,
original and suggestion, each excerpted to 420 UTF-16 units. Keep both full files.

The return must match the retained header, title, instructions and numbered structure.
A different handout can reflect another description selection. For an identical
handout, the original number identifies the paragraph. Across handouts with the same
title, only exact wording unique on **both** sides gets a candidate number. A moved
paragraph can qualify. Two old copies of the sentence and only one left today still
give **repeated wording**. Check protected lines in Studio. Verify the chapter,
reader and relevance yourself. No match authorizes an edit.

## Start a new round

Use one client's [Beta notes](beta-notes.research-table.json) with a distinct code
and short question in Title, category in Concern and a consistent Manuscript version.
Choose an earlier version and an unused version label, both up to 48 UTF-16 units.

```sh
bun "$writer" round notes.research-table.json v1 v2 > reread.research-table.json
```

Only Title and Concern cross into the fresh table. The version is set for every
question. Enter a new Decision and reason in Finding. Choose **Outside pass** for
an ending you never received. **Needs decision or reason** finds either blank.

## Check a proof

Choose heading lines in one Markdown file. Up to 512 non-overlapping sections follow
the manuscript order. For a sample, compare the document and selection counts.
For a song, require the date, key and ending **inside each selected section**.
Parent titles appear in the private preview only.

```sh
bun "$writer" proof "$samples/first.md" 2 9 --require '2=Friday · D minor' --require '9=Saturday · C minor' --require '9=End on the bell.' --omit Fee
```

Repeat `--require` for exact phrases and `--omit` for private phrases. Read the full
Markdown, including the last lines before each next heading. The preview uses the
[Local Editor proof ranges](../../docs/products/applications/local-editor.md#make-a-chapter-proof).
To emit only the selected Markdown, rerun the same command with `--reviewed DIGEST`
using the reviewed report's digest. The command checks the manuscript, choices,
missing phrases and omission warnings again. Save to a fresh private file and verify
the output before sharing. Use `--page` for further omission warnings on a proof or
extracted pages. Leave that option off for reviewed output. A private note without
a known phrase can escape the check.

## Compare counts

```sh
bun "$writer" count "$samples/first.md" 3-5 10-12
```

Choose up to 512 disjoint inclusive line ranges. Compare `selected.withoutSpaces`
with `document.withSpaces`. Counts include punctuation and literal Markdown, exclude
line breaks and use Unicode code points. Use a plain text copy for a plain text quote.
`wordRuns` estimates words using letter and number runs. When `needsSegmentation`
is true the run count can be misleading. Confirm with the provider's counter.

## Inspect page placement

For a left-bound proof starting on the right, first exclude private chapters in
[Studio](../../apps/web/src/studio/manuscript-contract.md#print-a-paper-proof).
Extract the **selected** local PDF as text with form feeds between physical pages.
For example, with Poppler installed, use a new output name.

```sh
pdftotext -layout selected.pdf layout.txt
bun "$writer" pages layout.txt '14 The crossing' --omit 'Private ending'
```

A heading must match one complete line after spacing is collapsed. Missing or repeated
headings need inspection. On an even page check for an existing blank before adding
one. Check the PDF visually for exposure and placement. Repeat after reflow. Extracted
text cannot confirm image contents, printer settings or the physical result.

## Find markers and interview details

```sh
bun "$writer" markers before.rezics.json after.rezics.json manuscript.txt
bun "$writer" excerpt transcript.txt München Minga 'clock tower'
```

`markers` uses [Cite's comparison](../../apps/web/src/features/catalogue/cite/history.ts)
to locate the earlier markers of changed passages in exported text. Look at reassigned
numbers even if the printed marker is identical. Spacing changes can defeat an exact
search. Verify the source in the annotated manuscript.

`excerpt` checks the final [Dialogue TXT](../../docs/products/personal/conversations.md#take-a-text-excerpt)
for supplied terms and likely links, email addresses or residual paths. Automatic
matches have a null query. Both commands use the same pages as `terms`. Decide which
mentions identify people and reread the full excerpt. An empty report cannot establish
anonymity.

## Follow a correction

```sh
bun "$writer" routes "$samples/routes.research-table.json"
```

Use one row per draft or destination. Title identifies it. Source or page names the
direct parent. Leave that empty only for an original. Text properties **Current version**
and **Copied version** hold this draft's version and the parent version last used.
The [example](writing/routes.research-table.json) puts KadoKado and vocus on `recopy`.
CxC must `wait` for vocus even though its immediate version matches. After correcting
vocus, update its copied version to v2 and its current version to b2. CxC now needs
b2. Check each actual destination before recording an update.

To detect local file changes, append up to 16 title and filename pairs, such as
`Master clean.md vocus intermediate.md`. Their content digests override Current
version for this run. Use the matching `sourceVersion` as Copied version after
verifying a copy. Keep supplying the same files on each check. Missing versions
or parents give `incomplete`. Cycles or duplicate titles stop the comparison.

## Review translations

```sh
bun "$writer" claims "$samples/brief-1.research-table.json" "$samples/brief-2.research-table.json" "$samples/returns.research-table.json" de fr
```

In each brief, use a stable phrase ID as Title and the source passage as Finding.
In the returns table use the same ID, the translated Finding and **Locale** as
the first text property. Supply every expected locale, up to 32. Each pair must
be unique. The example flags both voice claims and leaves both playtime lines
alone. Check missing returns, unknown or removed IDs and blank source text
separately. Compare again after each revision. The team decides what needs a
paid reread and approves any store edits.
