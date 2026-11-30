# Editor source mode and local desktop host

[Editor product](editor.md) owns editing and controls. [Document](../packages/document/README.md) owns persisted
structure and validation. This page records the source-editing and local-file boundary. It does not declare a
new document format, a launch decision, or a completed desktop release.

## Source editing

A structured document stays canonical in Web Studio and Knowledge. Source mode edits a supported projection,
not the sole copy of the document. The existing CommonMark import supports spoilers and footnotes but is not an
inverse serializer for every valid snapshot. Do not silently convert a document or discard formatting on a
switch to source mode.

Start with a supported selected block and one guarded native editor transaction: project a lossless subset,
validate the parsed replacement, retain its stable block ID, and leave other blocks unchanged. An unsupported
projection or invalid apply keeps both the original document and the user's unsaved source. The host must not
save, publish or change access just because a source projection was opened or edited. A retired edit visit may
not apply to a different block or draft.

The single-block dialog starts in its CommonMark mode. For a supported paragraph or heading, writers can enable
superscript and subscript before editing the source. The selection lasts for that dialog and reprojects the original
block with literal carets and tildes escaped where needed. Reopen a block with native script marks and enable the
option to see its source. The [editor package](../packages/editor/README.md#edit-one-block-as-markdown) defines the
accepted spelling and round-trip boundary.

Whole-document editing needs a versioned dialect and a strategy for block identity before it can be called
lossless. Preserve language/direction, ruby, table spans and widths, media, references and opaque extension
payloads. Choose explicit read-only/opaque representations where necessary, with clear diagnostics and a test
that an unrelated source edit does not mutate them. Do not use raw HTML as an escape hatch. Provide an explicitly
labeled lossy export separately if useful.

### Literal TeX in one block

In a paragraph or heading, dollar-delimited TeX can round-trip as ordinary text when CommonMark preserves
every character. Use `\$` for a literal currency dollar when its pairing would make surrounding Markdown
ambiguous. If CommonMark would consume TeX escapes or emphasis characters, Apply refuses the edit. Use
CommonMark escapes or inline code to author the literal characters explicitly.

A complete `math` or `latex` fence edits an existing code block. The label is the code language. The source
editor keeps the body, including backslashes, dollar signs, indentation and final LF line breaks. The default
reader displays escaped code. Inline and display math nodes and TeX typesetting remain future work under the
[Document contract](../packages/document/README.md).

## Writing-system coverage

For each spelling, prove parser → model → editor → static reader → source, not just a rendered example:

| Syntax family                                            | Current committed baseline at the start of this work                                          | Acceptance case                                                                                                                  |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Headings, links, lists, fenced code                      | CommonMark import and supported rich structures                                               | Preserve nesting, attributes, links, fences and language; reject a destructive round trip.                                       |
| Footnotes and spoilers                                   | Document import and native structures                                                         | Preserve case-sensitive reference labels, definitions, nesting allowed by the active profile and delimiters inside literal code. |
| Ruby, language, direction, rich tables and opaque blocks | Native structure; no complete Markdown projection                                             | Preserve full value and identity or explicitly refuse source editing of that selection.                                          |
| Superscript and subscript                                | Native marks in rich text and static reading, with an opt-in single-block Markdown projection | Test escaped delimiters, malformed input, emphasis, CJK/RTL, exact round-trip and undo.                                          |
| Inline and display LaTeX                                 | Literal text and language-labeled code fences                                                 | A future math feature needs a validated representation and safe typesetting.                                                     |
| Wiki links and other wiki conveniences                   | Existing link and entity operations are host-specific; no general wiki-link source contract   | Resolve an explicit stable identity through a host port. Test ambiguous and missing targets without changing the typed source.   |

## Standalone editor

The legacy repository's `apps/rezics-text` already has a Vite/Tauri host, CodeMirror Source and Live Preview
over the same Markdown buffer, and a narrow native filesystem layer with dialogs, opaque file handles,
fingerprint conflict detection and atomic writes. Use it as a working reference. Its old Markdown dialect and
editor package are not automatically compatible with today's structured Document. A local Markdown file can stay
the desktop source of truth; importing into a Rezics document is a separate operation with an explicit report.

The first private desktop candidate should open a user-selected local UTF-8 file, switch Source/Live Preview
without rewriting text, save or save as, reopen after restart, and preserve the dirty buffer on cancellation or
external modification. Keep the file handles, native dialogs, persistence and error recovery in the host; reuse
the common editor UI and portable dialect tooling through public package entries. There is no network, cloud
sync, arbitrary directory access or auto-publish requirement for this slice. Use Tauri's
[capabilities](https://v2.tauri.app/security/capabilities/) and
[native dialogs](https://v2.tauri.app/plugin/dialog/) for narrow local-window privileges. Qualify the WebView
and actual file path on Windows before treating a browser story as desktop acceptance.

The private [local editor](../apps/local-editor) keeps the UTF-8 Markdown buffer as the file authority. Source and
Live Preview share one editing visit and its undo history. Preview reads through the shared Document importer and
Editor reader. It never writes the rendered projection back into Markdown. Opening or saving an unchanged source
retains the original bytes, including mixed newlines, and undo restores the spelling of removed line breaks.

Open and Save As use native file dialogs. Save checks the opened file for external changes before replacement. A
conflict keeps the buffer open and gives the writer a read-only comparison when the on-disk text is readable. If
the file changes at replacement time, the editor keeps the displaced revision in a recovery folder beside the
manuscript and shows its location. In-place Save requires filesystem support for keeping the displaced revision.
Save As creates a separate copy and refuses an existing destination. The local preview and file commands are
available independently from Hosted Studio.

Run the native development window with `bun run --cwd apps/local-editor dev` from the repository root. The
workspace `check` covers the editing session and source buffer. Run `build:ui` before `check:native` to verify
the packaged frontend inputs and the native file operations on the current host.

Emoji and icon selection belong to the shared UI layer. Return a Unicode sequence or a validated icon identifier,
not a URL or arbitrary HTML. The editor and avatar controls decide separately how their owner contracts can
persist the selection; an avatar glyph must not be smuggled into an existing media-reference field.
