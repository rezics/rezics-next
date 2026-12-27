# Will the pier still have an address after sign-in?

[Current contract](../../../apps/web/src/knowledge/memo-portability.md#keep-a-visitors-note)

A visitor writes **Tide chart** for *North Pier*. The two words name a web
link for Tuesday. A line break introduces a return time. An empty paragraph
separates the last instruction. A second chart uses the same words for
Wednesday. Plain text recovers the instructions yet gives the writer no way
to tell which forecast to open.

Use **Keep a copy** for moving one unsaved Text note into private Notes.
Choose REZICS document JSON, inspect the destination and opt in to keep
it. Check the actual file before leaving. The writer can take that file
to another device without making the visitor session portable.

## What the other exports promise

I opened these public manuals and inspected the linked source. These are
documented operations. I did not open an account, upload writing or run the
other products’ signed-in clients.

| Product and action | What comes back | Decision for Notes |
| --- | --- | --- |
| [Craft, Export As → Markdown](https://support.craft.do/en/import-and-export/export/document) on Apple devices | Preview offers copy and file export. Copied references to uploaded assets still need the account. Export can package an assets folder beside the Markdown. | Show the complete file source for manual recovery. Distinguish copying a destination from getting permission to read it. Keep attachments outside this visit. |
| [Standard Notes, Preferences → Backups](https://standardnotes.com/help/14/how-do-i-create-and-import-backups-of-my-standard-notes-data) | A writer chooses encrypted or decrypted data and can import a backup later. An encrypted backup needs the account password. | Explain who can read a visitor file before download. A concealed paragraph is still legible in JSON. Neither this file nor the clipboard supplies encrypted storage. |
| [Joplin, File → Import](https://joplinapp.org/help/apps/import_export/) | A Markdown file enters the selected notebook. A directory can recreate a hierarchy. JEX keeps richer information including tags and times for restoration. | Match the format to the destination. Text JSON preserves the document tree. A visitor has no saved memo revision, filing metadata or notebook hierarchy to restore. |
| [Memos, Settings → Export & Import](https://usememos.com/docs/usage/export-import) | An administrator exports account writing and attachments. The destination uploads a ZIP before preview. Existing IDs admit skip, replace or copy. | Separate review from committing. Read locally before consent. Every accepted visitor file creates a fresh private copy, even on a second import. |

In the [MIT-licensed Memos source](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE)
the [import loop](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/server/api/user_service_memo_import.go#L132-L182)
defaults to skipping matches, records failures per memo and charges successful
writes to the user. This makes sense when both sides know the originating
record. Inventing that identity for two charts with identical wording would
give a false basis for replacing one. Even the [full text comparison](importreview.md)
cannot settle a difference confined to the address.

## What the writer must decide twice

The visitor decides what leaves the page. A file recipient can inspect every
character, including query parameters. Only the labelled destinations chosen
for JSON can travel as link marks. An ordinary typed address is still text
in either format. On a phone the formatted preview and address list fit above
the download controls for this example. Full JSON is useful if delivery
fails. Opening it automatically hid the confirmation on a small screen.

The signed-in writer decides what enters this account. A file could have
changed in transit. The [reader](../../../apps/web/src/knowledge/memo-text-file.ts)
validates it afresh, generates new unit IDs and keeps destinations inactive
during review. Import one file, inspect the address, include it if intended,
select the row and save. A rejected file leaves the editor untouched. The
account needs permission to create a memo. A receipt can then be checked and
the result reopened from Recent.

A standalone [Text document](../../../packages/document/README.md) needs
one bounded read and a fixed number of passes over its contents. Beyond
1 MiB of JSON the structured handoff stops, even when the visible words
still fit a TXT file. Markdown cannot substitute for this example because
the [memo reader](../../../apps/web/src/knowledge/memo-import.md#reading-untrusted-sources)
keeps Markdown with destinations literal. A saved Notes archive requires
identities and deliberately omits those destinations.

**When to choose differently.** Put both forecasts on a shared computer
where the writer cannot keep an unencrypted download or clipboard private.
A file handoff now makes a second readable copy in the wrong place. Sign
in before writing on a trusted device or use a tool with the required
encrypted backup. For a printed checklist with the full address already
typed out, plain text alone may be easier to use.

## Local observation

In the mounted Web examples I saved the visitor’s downloaded JSON to disk
and chose that file in a fresh signed-in Recent example at desktop and
phone widths. The new memo reopened with the Tuesday target, bold and
italic runs, a hard break and the empty paragraph. A later visitor edit
renewed the departure warning and stayed out of the earlier file. These
examples simulate private operations. They establish the file transfer
and editor result, without exercising a live identity provider or server.
