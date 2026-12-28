# REZICS in the browser

For the Chromium distribution, see [REZICS Browser](../browser/README.md).

**Connect** brings a conversation, passage or external work into a reader's research.
**Scripts** lets a reader choose code for individual sites. Install either extension on its own.
[Vault](vault.md) keeps separate storage, grants, runtime and credentials. These Chromium clients
do not share account authority. [Scope and acceptance](areas/browser.md)

Explore the [REZICS Browser Storybook](../apps/browser-extension/README.md#storybook) to try a workspace
with sample sites, files, servers, notes and agent requests. The **Connect** and **Scripts** groups
let you explore the extensions independently. No account or installation is required.

## Install

Use Chrome 138 or newer. From the repository root run the following commands.

```sh
bun install --frozen-lockfile
bun run browser:package
```

Open `chrome://extensions`, enable developer mode and choose **Load unpacked**. Select
`apps/browser-extension/dist` for Connect and `apps/browser-scripts/dist` for Scripts.
The same files are packaged separately under `.temp/browser-packages/`. Extract each ZIP to its
own permanent folder before loading it. Keep the same extension ID and profile across updates.
Back up important data first. Removing a client or clearing its profile can remove local work.

Connect and Browser Workspace can [use the same REZICS sign-in](accounts/device-sync.md#use-the-same-account-in-browser-and-connect)
with separate private libraries. Before replacing a path-identified unpacked Connect
installation, export the [device library](../apps/browser-extension/README.md#private-library-backups)
and save any other local work separately. An extension ID change creates a separate
storage area. Keep the old installation until you have verified the copies.
The unpacked [public identities](../packages/account-sync/src/identity.ts) must
match the installed packages. For a store release use the registered item’s public
key and verify its exact origin with the Website before enabling the account entry.

The toolbar or Alt+Shift+R opens Connect beside a page. Expand opens the saved conversation
workspace in a separate tab. The tab does not inherit unsaved data. Scripts opens its own manager.
Enable **Allow User Scripts** only for Scripts, then review and enable individual releases.
The [Connect guide](../apps/browser-extension/README.md) maps the source and acceptance journeys.
The [script guide](../apps/browser-scripts/README.md) covers community releases, updates and revocation.

## Bring a conversation

1. Export from the provider. For ChatGPT use Data controls. For Gemini use Google Takeout,
   deselect all and choose **My Activity → Gemini Apps**. The Gemini category alone exports Gems.
   No provider session is needed to open an existing export. You can also paste one question
   and answer, one answer alone, or speaker Markdown. Use the Perplexity option for an answer file.
2. Drop files into Connect. The [archive reader](../packages/conversation-export/README.md) reads
   only bounded local data. It reports incomplete imports and does not fetch linked media. Select
   one item for review or filter by title or source. Complete imports are temporary until you
   select them, open **Manage** and keep them locally. Reopening the same record with the same
   branch and media skips duplicates. Different snapshots remain independent. Temporary imports
   appear first, followed by the most recently saved records. Local data is readable by anyone
   using the browser profile.
3. Open an item. If the provider identifies a current message, Connect starts with the path
   to that message. Otherwise it starts with the entire record. Choose **Entire conversation**
   for every branch. **Use** beside any message selects just that message, its exchange with
   its parent or the branch through it. Change individual checkboxes to adjust the selection.
   Filtering keeps hidden messages selected and shows how many are outside the filter.
   Inspect the export title, toggle speaker and metadata options, replace literal text
   and review the resulting copy. Anonymous mode uses [Conversation projection](conversations.md).
   A typed name, URL, unique model label or topic can still identify a person.
4. Export the copy as native JSON, JSON Lines, Markdown, plain text, offline HTML or DOCX.
   **Print / PDF** prints the complete Markdown copy through the browser print dialog.
   Keep the native format for future work. Original media requires a separate ZIP action.
   It can contain personal metadata and is excluded after redaction or anonymization.
   **Keep copy locally** saves the reviewed version. Choose **Show in Conversations** to
   find that exact row. Excerpts, edits and original files are marked in the list.
   Batch export uses complete selected records. To bundle excerpts, select the individual
   saved copies. Unavailable data cannot be recovered by switching formats.
5. **Open in Studio** shows the destination. **Cancel** returns to the copy. **Send reviewed JSON**
   requests access to the configured Web origin. After confirmation Connect
   opens the new conversation form, checks the exact URL, and passes the reviewed JSON to that
   document's empty import control. A sign-in redirect stops delivery. Sign in and retry, or
   import the saved JSON manually. Check the working copy before saving it privately. The
   original archive, media files and private branch history stay on the device. Only Studio
   offers publication, with a fresh preview and permission confirmation.

Selections persist across pages and searches. **Select all** applies to all matching records.
**Manage** lists the entire selection, including records outside the current search. Check the
titles before exporting or removing records. Discarding a temporary import affects only that
view. Deleting a saved record removes it and its files from the browser profile.

Studio also reads local archives directly, selecting one exchange at a time. The same text
writers are available to [CLI and MCP hosts](../examples/conversations/README.md).

## Compare and continue

Select two local records and **Compare**, or compare two messages within a reviewed copy.
When the current answer and an alternative share a parent in the same copy, Connect starts
with that pair. Inspect both prompts and choose the exact messages. Write an assessment and
export Markdown or prepare an edited Conversation with independent parent chains. Use
**Comparison** to return to the same pair and revise the assessment. Identical words alone cannot
establish a shared history. A review remains a human observation.

Use **Continue in another AI** to choose a starting message and a text budget. Earlier AI
answers and reference lists are opt-in. The text budget excludes headings and appended references.
Inspect the context and copy it into the other application yourself.
Connect never invokes a model or runs instructions found in a transcript. Copying to Knowledge
creates ordinary text. For a durable citation, publish the permitted excerpt in Studio and
use the pinned message or passage link from the public reader.

## Clip the web and return

Open Connect on the intended page and choose **Web clipper → New clip**. Highlight text on
the page and choose **Selected passage**, or preview an article, citation or site template.
A context menu request selects the next action. An open clip stays in place until you close it.
Check the source address and words, edit the citation or add a private annotation. **Save on
device** keeps them in this browser profile. **Saved clips** returns to that entry.

Search **Saved** by original or edited title, source, passage, identifier, note,
tag or linked Subject. **Find passage** rechecks the address and quote on the
source tab. Ambiguity leaves the page unchanged. **Open in tab** opens the
device library without reading a page. Select clips across pages and filters,
then choose **Review** to put them in order. **Save set** keeps the ordered
selection for later. Follow the [research set guide](products/applications/connect.md#build-a-research-set).

For one clip, choose **Copy for Notes, share or download**. Review the Markdown
before copying. Annotations, full article text and URLs with queries or fragments
start excluded. **New private memo** opens `/knowledge/new`. With a common
explicitly linked Subject, **New notebook note** opens its notebook route with
the Subject ID. Paste and save on the website. Opening Notes sends no clip.
See [capture and templates](../packages/web-clipper/README.md).

Use **Web clipper → Subjects → Use this page** to propose a query from the Google Search
address, first recognized work identifier or title. Use **Link a Subject** to choose a clue on
a clip. Verify the work and edition before linking. Saving the clip keeps the Subject ID and
the identifying text you chose for offline recognition. The ID controls where links open.
**Search this device** looks for saved conversation titles, sources, notes and clips without a
network request. **Look up** sends the reviewed query to REZICS. Paste a Subject link or exact ID
in the same field to check a public preview. For a private or offline Subject, verify the destination
yourself before choosing it without a preview. Link actions leave the clip on your device.

**Discuss this Subject** starts in the general forum. **Choose a Realm** lets you browse public Realms
and filter the loaded names locally. You can also look up an exact address, link or ID. Connect sends
only a resource key, address or directory cursor for these requests. Choose a result before opening
the composer. For a private Realm verify the link yourself. Each destination applies its own access rules.
Choose **Read public discussions** to read one anonymous Subject page at a time. A short quotation followed
by its source address can offer **Find quoted passage**. Matching happens on the device. The
server receives the Subject, publication place and optional cursor. It never needs the visited URL.
Review a proposed opening before pasting it into a discussion. A public post can reveal the URL.
Long, changed or concealed quotations may not match the public preview.

## Permissions and service configuration

Connect requests temporary access to the invoked tab, packaged script execution, a side panel,
context menus and local storage. Optional access to the configured REZICS site enables
lookups, Studio handoff and [account clips](products/applications/connect.md#read-a-clip-on-another-device).
Linking Connect uses the first-party REZICS session. The deployment must admit the extension
origin at `/api/account/companion`. Conversations, provider cookies and browsing history stay
out of clip sync. Links to providers open those sites in the browser.

The default site is `https://rezics.com`. Set `REZICS_WEB_ORIGIN` at build time for a trusted
Connect deployment or HTTP loopback. Scripts community lookup uses the public REZICS origin.
The Web deployment must expose the new Studio import form and public read endpoints.

A Connect build can enable [Google Docs export](https://developers.google.com/workspace/drive/api/guides/manage-uploads)
by setting `REZICS_GOOGLE_CLIENT_ID` to the public Chrome extension OAuth client ID registered for
that installation's extension ID. Enable Drive API in that project. The default package has no
Google identity permission. A configured package uses the browser identity API, requests access to
the Google API origin on demand and uses only the drive.file scope. Confirming creates a new
document with the reviewed title and plain text. Check Drive before retrying an uncertain write.
Use DOCX locally when this integration is unavailable.
