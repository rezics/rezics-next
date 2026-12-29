# Check local records

Use the [worksheet command](../../apps/web/scripts/worksheets.ts) from the repository root with
the workspace dependencies installed. For an example, check a physical deck against the proposed revision.
The two copies of W-12 both need a new back. Adding a second W-37 brings the print order to three.

```sh
check=apps/web/scripts/worksheets.ts
bun "$check" reprints --sample
deck=examples/opportunities/follow-up
bun "$check" reprints "$deck/sleeves.research-table.json" "$deck/sleeves-first.csv"
bun "$check" listings examples/opportunities/bookseller.research-table.json examples/opportunities/bookseller-first.tsv
bun "$check" dates examples/opportunities/review-dates.csv --option 2027-03-06
```

Run without arguments to list operations. Use `--sample` after any name to get the CSV inputs,
option and calculated results for a fictional case without preparing files. Supply only a name to get the required headers in
`fields` and, for a comparison file, `compare`. The two files always go in that order.
Supply a requested value with `--option`. For instance, run `games games.csv --option 4 --save night.rezics-board.json`
after the script path. A report goes to standard output. Only a report with a delivery can write
a new file with `--save`. Use a new name each time. Keep both the report and saved file private until reviewed.

## File rules

[checkFiles](../../apps/web/scripts/worksheets/index.ts) takes the selected check, one or two
host-approved Files and the optional value. The same reader accepts UTF-8 CSV, TSV,
[Research table backups](../../docs/capabilities/knowledge/research-table.md#keep-the-whole-table) and
[answers from one memo template](../../docs/capabilities/knowledge/research-table.md#bring-in-answers-from-memos).
Use the actual file extension. A static Collection ItemList with occurrence identifiers supplies
Source for ordered comparisons. Check the collection and scope before comparing.
No network read, automatic save, account mutation or publication occurs.

- One complete batch per input, 1–200 records and at most 3 MiB per file. The memo reader admits
  up to ten reports. A delimited file allows 32 columns, 160 characters per heading and 4,096 per cell.
  Use the whole table, including hidden rows. A sorted view does not change the backup order.
  For a chosen order use an explicit ordered CSV or the ItemList.
- Headers must be distinct after case folding, trimming and Unicode normalization. Use the
  listed English names. Extra columns are ignored. Values are literal. Preserve leading zeroes,
  spelling, spaces and case in identifiers. Counts use one to nine decimal digits.
- `row` and `other` identify the first and second input respectively. A table uses its saved
  record number. Delimited data starts at 1 after the header. A blank or repeated component of a
  paired key blocks matching. A missing row means absent from this file only.
- Local maps index both complete inputs before matching. Results include exceptions beyond the
  first screen. An unresolved row can suppress a total or an entire delivery. A partial batch
  cannot establish a full total or absence. Never concatenate independent results for duplicates
  or ordering. Correct inputs and rerun from the start after a change, interruption or error.
  Discard an incomplete output. The originals remain available.

## Choose a check

[Find a task and its remaining decision](../../docs/research/index/handoffs.md).
Run the command with just its name for exact column labels.

| Names | Input and decision |
| --- | --- |
| `games`, `labels` | Use Yes or No for Available and a positive player count. Rank opens the unplaced board. Distribute a blank challenge through Rank. For up to 16 approved HTTPS guest links use Source without credentials, query or fragment. The SVG runs left to right, two codes per row. Verify every destination before printing. |
| `tea`, `garden`, `project`, `field` | Open the [observation templates](README.md#try-a-repeated-observation). For a field report ask Station, Effort, Count and Notes. The memo heading supplies Observation time. A new table carries just the mapped fields. Check for incomplete observations before interpreting zeroes. |
| `orders`, `excerpts` | Give each occurrence a unique Source and two distinct positive integer orderings. For Dialogue prepare one single-line source and translation per row in reading order. Open the resulting Markdown and check the recognized turns and source changes. |
| `descriptions`, `parts`, `audio` | Use Title and Finding for the Word handoff. Resolve blanks, repeated titles, embedded controls and descriptions above 150 code points first. For parts and headsets import the new Markdown into Notes and check the task count. A headset gets two independent tasks. |
| `dates`, `sources`, `dispatch`, `returns` | Supply a comparison day in YYYY-MM-DD for the first two. Dates skips Done and Noted. Sources includes every input. Only Yes records dispatch. A Rejected item needs a Received back date. |
| `card`, `offers`, `words` | On card selects the 25-square check. Spare stays out. Main selects regular offers across roles. Use a separate row per chapter for Words. Missing lengths stay visible alongside known sums. |
| `stock`, `inserts`, `kits`, `campaign` | Positive differences are unaccounted units. Only Present clears an insert. For kits pass the project column name as the option and mark Need or Done. For a reset choose A or B. |
| `tiles`, `claims`, `proof`, `years` | Compare each pair literally. Proof flags either missing round-two field. Years intersects inclusive bounds, leaving unknown ends open. The last result can narrow a date without identifying it. |
| `mosaic`, `gauge` | Give a positive frame goal per panel. Include every intended panel, even one with zero frames. For knitting supply the full size and Target list separately. A size without returns is different from one with wrong counts. |
| `entrances`, `directions` | Pass `--option complete` only after verifying both full running orders. Each occurrence needs a unique Source. Check the preceding or following occurrence respectively. Ends have a null neighbour. |
| `listings`, `outlets`, `comets`, `bands` | Compare the independent baseline with the seller report, fresh observations or known identifiers. The seller report uses seller-sku and quantity. Keep one explicitly mapped identifier per archive code. |
| `zine`, `shows`, `searches`, `tape`, `album` | Check a response by round, a screening by show, a loss by copy and day, a segment by side and piece, or a photo sequence by stop. A blank observation stays unknown even if the baseline has a value. |
| `reprints`, `tracks` | An incomplete deck comparison withholds the total. For tracks supply one full pressing and proposed moves on the same release. Source identifies an occurrence. Shared positions are advisory. |
| `ink` | Start with Source for round and text fields Vial and Ink. An unambiguous new name can fill an empty Ink on a table backup. The resulting private copy includes the other rows and findings but omits private note references. CSV input gives a preview only. |
| `credits`, `retests` | For credits use one order code per Source and Print or Omit in the Print column. The candidates file uses names from the new return only on explicit Print. For fixes the pass must be Pass on the same issue and build. Fail is excluded. Titles come only from the reviewed first file. Review every unresolved row before using a partial list. |
