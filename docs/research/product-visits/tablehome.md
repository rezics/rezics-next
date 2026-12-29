# Come back to the field observations

[Current contract](../../capabilities/knowledge/research-table.md)

I want to move a card during a survey, put the work away and find that
same board next time. The previous **Research table** opened with **Add
record** and file actions. Even after I named a view, reopening it meant
finding the right backup. Two visits to different stations could leave
two identically named downloads.

## One project per survey

In the local **Research table** example, I chose **New table**, named it
*Field observations* and confirmed **Keep on this device** after reading
who could open guest work. I added Station as a text property and entered
two records. I saved the board as *March stations* and moved *Dawn count*
to Reading.

After a full reload, **My tables** showed *Field observations* with two
records. Opening the name restored *March stations*. *Dawn count* at
Marsh was still in Reading. *Afternoon count* at Weir was still in To
read. The findings and record numbers were intact. A separate April
survey can start as a duplicate. Rename or delete the copy from its
own menu without editing March.

## What carries over

I read the public instructions and inspected the open source code.
The field observations are a constructed example in REZICS.

- [Notion’s offline controls](https://www.notion.com/help/use-pages-offline)
  give the writer an explicit **Available offline** choice and show
  download progress. A database initially downloads the first 50 rows
  of the first view. In this survey a filter might hide last week’s
  evidence. Keep the complete bounded table, including hidden records,
  and say **Saved** only once the chosen store confirms the write.
- The [Baserow 1.33.3 table store](https://github.com/bram2w/baserow/blob/1.33.3/web-frontend/modules/database/store/table.js#L137-L177)
  uses a table ID for changes and deletion and waits for the service
  result. The [core license](https://github.com/bram2w/baserow/blob/1.33.3/LICENSE)
  covers that module. Here the ID survives renames, duplication creates
  a new ID and the version prevents an older tab from replacing a later
  edit. A failed write leaves the working copy available to export.

The device library remembers the active view and page separately from
the records. A search can update that position without rewriting the
whole table. A transfer to an account creates a separate private table
on confirmation. It reopens the most recently saved view. If a survey
requires everyone to see each other’s edits, separate copies are a poor
fit. That workflow needs shared ownership and explicit conflict resolution.

## Return after losing the connection

In an open account table I recorded a 05:10 ferry while offline. The page
showed unsaved changes. When the connection returned, the edit saved and I
could find it again through **My tables**. For a second table I entered
February while another visit recorded March. I cancelled **Open latest
version** to keep February on screen. Confirming on the next attempt opened
March. To keep both findings, save a separate copy before confirming.

I also tried **Keep on this device** offline. I reopened the 14 records,
reconnected, chose **Save to account** and named the new table. Deleting
that account table by name and ID left the 05:10 finding in the device copy.

I used the Web editor at desktop and phone widths with synthetic account
records, a lost save reply and a competing edit. Opening an account
table requires service. Before a trip without coverage, keep a device copy
or private file.
