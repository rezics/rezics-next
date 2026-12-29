# Visual novel catalog

Open a visual novel in **Library** and choose **Catalog**. Each installation has its own entry. Enter a
catalog title and optionally its original title, developers and release date. Open **VNDB references**
to check or edit the title and developer IDs offline.
Use **Save catalog details** to keep the entry on this device. Dates accept a year, a year and month,
a full calendar date, or `TBA`. For multiple developers, list their producer IDs in the same order,
separated by commas. Leave unknown values blank.

## Find a match

1. With a connection, type a title or an exact VNDB ID such as `v17`. **Search VNDB** sends that query
   to the public [VNDB Kana API](https://api.vndb.org/kana). No REZICS or VNDB account is needed.
   Search is optional. Starting the launcher, opening Catalog, installing a game, typing and reconnecting
   make no lookup requests.
2. Compare titles by original script, developer, release date and VNDB ID. **Next page** and **Previous page**
   request one page at a time. **Back to matches** keeps your page and draft. **Review** shows each
   proposed value beside any value it would replace. Only empty fields are preselected.
3. Choose the fields to copy. Check related developer names and IDs together. **Copy selected fields**
   updates the editable draft. Correct any mismatches, then save or discard the draft.
4. **Clear catalog details** asks for confirmation before removing the saved entry. A catalog edit never
   renames the game, changes its executable or save paths, binds a REZICS Subject, or edits reading history.

**Choose cover** uses the [library cover editor](library.md) for local artwork you have permission to use.
A cover change takes effect separately from the text draft. Search, saving and clearing catalog details
leave the current artwork untouched.

## Provider and storage boundaries

The [catalog contract](../../../packages/launcher-contract/src/visual-novel-catalog.ts) carries only reviewed
text and an instance-specific revision. The [provider](../../../packages/launcher-core/src/plugins/visual-novel-catalog.ts)
receives a query, page number and cancellation signal. It has no access through that interface to installation paths,
accounts, game files or reading history. The bundled provider sends one HTTPS POST to
`https://api.vndb.org/kana/vn` per page of up to eight matches. Title searches use search rank and the
provider's `more` flag. An exact ID uses the ID filter on the first page only. The original title
comes from the main entry in the titles array.

Main accepts no renderer-supplied URL, rejects path-like queries and restricts search text to 120 characters.
The shared catalog transport rejects redirects, limits responses to 5 MiB and times out after 20 seconds.
Cancel, a replacement request, disconnection, leaving the panel and renderer teardown stop pending lookups.
The client never retries automatically. A failed lookup leaves the manual editor available.

The instance profile stores only saved fields in `visual-novel-catalog.json`. Reads require a regular file
of at most 16 KiB. The installation lock serializes edits and archive operations. Stale revisions and
malformed files block writes. Resolve a conflict by reviewing the current entry again before saving.
Search queries, unselected candidates and unsaved drafts are transient.

## Sources and limits

The [VNDB usage terms](https://api.vndb.org/kana) offer free access for non-commercial use.
Consult the [VNDB data license](https://vndb.org/d17) before redistributing metadata.
Individual images can have separate rights under [ODbL section 2.4](https://opendatacommons.org/licenses/odbl/1-0/).
Content votes cannot establish permission to reuse an image. The adapter requests no images, screenshots
or descriptions and never follows media URLs.

[PotatoVN](https://github.com/GoldenPotato137/PotatoVN) and [Vnite](https://github.com/ximu3/vnite)
illustrate how multiple databases can serve a local library. The design uses the field-level selection
model described by [Playnite's metadata provider documentation](https://api.playnite.link/docs/tutorials/extensions/metadataPlugins.html).
Engine inspection stays separate because [Ren’Py configuration](https://www.renpy.org/doc/html/config.html)
defines game names and save locations independently of public catalog entries.
