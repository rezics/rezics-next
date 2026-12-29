# Two downloads from the same product

[Current contract](../../../apps/web/src/products/README.md#open-an-export)

Someone returns to a folder containing a reading list, episode marks and a
study set. Typing JSON gives too many answers. Typing Bangumi still leaves
two. Show the action that will accept each file before asking for the file.

## What distinguishes the two routes?

[Obsidian's import guide](https://help.obsidian.md/import) separates source
applications from formats such as CSV and Markdown. The distinction persists
after the source is chosen. In [Importer 3.2.0](https://github.com/obsidianmd/obsidian-importer/blob/3.2.0/src/main.ts#L130-L149)
a caller with file paths still has to select an importer. Some require a
second configuration screen and cannot run through that shortcut. Keep that
step visible when it matters, even for a familiar filename.

Bangumi publishes [a list of collected works](https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#L1054-L1090)
and [episode marks for one work](https://github.com/bangumi/api/blob/65d29cff2331e08c0110d30d515f7f1b6488f845/open-api/v0.yaml#L1215-L1269).
The two responses describe different things. In REZICS the
[collection review](../../capabilities/library/import-bangumi.md) takes a prepared
`rezics.bangumi-collection.v1` file. A raw list response is insufficient.
Use an active tracking session for episode marks. Choosing a route never
requests data from Bangumi.

## Return with the second file

In Products → Imports, look for Bangumi. Follow episode marks and go Back.
The same two choices should remain, with focus on the link just used. Try
`rezics-study-cards.json` and then `rezics-study-set.json`. Both lead to
bookmarks. Only the second needs the extra **Transfer a saved set** step.

A name alone cannot settle every choice. A completed memo template exported
as JSON can supply notes or rows. Keep both actions. A memo progress record
needs the original file first. A Launcher history file uses JSON Lines and
belongs in Footprints. A guest can inspect a conversation in Dialogue
without going through an account import.

These observations cover public documentation and code. The directory
matches text locally. It never reads the bytes, decides ownership, signs
in to another service or submits a file.
