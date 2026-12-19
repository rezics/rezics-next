# REZICS Connect

Start with [installation and use](../../docs/browser.md). The side panel and workspace share a build.
Only the panel can request capture. The extension background records a short-lived menu intent for
the invoking window. It never reads the page or stores a transcript. See [Scripts](../browser-scripts/README.md)
for the independently installed user script manager.

## Ownership

| Change | Entry |
| --- | --- |
| Build and optional capabilities | [Manifest](vite.config.ts) and [packaging](scripts/package.ts) |
| Conversation sources, limits, reading copies | [Archive reader and writers](../../packages/conversation-export/README.md) |
| Selection, current branch and redactions | [Review](src/review.tsx) and [projection](src/projection.ts) |
| Temporary and saved records | [Library](src/library.tsx) and [local store](src/library-store.ts) |
| Context and assessment | [Research](src/research.tsx) and [comparison](src/compare.ts) |
| Private authoring | [Studio delivery](src/studio.ts) and [Web import](../web/src/conversations/editor.tsx) |
| Site adapters and anchoring | [Web clipper](../../packages/web-clipper/README.md) and [tab access](src/capture/browser.ts) |
| Work discovery | [Subject lookup](src/capture/subjects.tsx), [local results](src/capture/related.tsx) and [public discussions](src/discussions.tsx) |

Keep reusable data work independent of Chrome. A new provider format belongs in the archive reader or
[Document importer](../../packages/document/src/conversation-import.ts). To recognize a work on a new
site, add a SiteAdapter to [sources](../../packages/web-clipper/src/sources.ts). Constrain the host and
path, return a stable identifier and cover a lookalike host. A candidate is always a reader decision.

## Release acceptance

Use a fresh Chromium profile and synthetic records. [Review cases](tests/review.test.ts) cover selection,
media, redaction, reimport and independent prompts. [Archive cases](../../packages/conversation-export/tests/archive.test.ts)
cover provider formats and malformed inputs. For interactive qualification record the browser version,
package revision and the outcome of each applicable journey.

1. With no network, import a numbered ChatGPT ZIP containing sibling answers. Cancel and retry. Select
   the current branch. Check the preview and extracted files for a distinct phrase and media from the
   other answer. Repeat with anonymization and text replacement. Open native JSON again.
2. Read Gemini activity HTML and JSON. Check the separate records and warnings when message links,
   replies or timestamps are missing. Try a damaged ZIP alongside a valid file.
3. Keep one item locally. Close and reopen the panel. Only the saved record should remain. Reimport
   to check duplicate handling. Compare two answers, add a review and inspect both prompts. Verify
   the context budget and the independent choices for earlier answers and references.
4. Print a copy with more than 25 messages. Check the last page. Verify the offline reading copies and
   the ZIP with original media. Check the keyboard path in both themes and a narrow side panel.
5. Follow the [capture and template cases](../../packages/web-clipper/README.md#acceptance). A local
   lookup should work without a site grant. Decline an online lookup and retry. Verify a linked
   Subject before opening its Library entry, Knowledge editor or discussion composer.
6. With a compatible Web deployment, dismiss the Studio handoff and verify nothing was sent. Confirm
   it once while signed out, then retry after signing in. Review the import, save privately and reopen
   the draft. Check that no publication was created. Use a dedicated test account for any authorized
   Google Docs export and verify exactly one new file.
