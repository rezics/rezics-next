# Agents in REZICS Browser

## Ask about open pages

Select **REZICS Workspace** in the desktop toolbar to open the reader in the
[side panel](https://developer.chrome.com/docs/extensions/reference/api/sidePanel).
The suggested [shortcut](https://developer.chrome.com/docs/extensions/reference/api/commands)
is Ctrl+Shift+Y (Command+Shift+Y on macOS). Check `chrome://extensions/shortcuts` for
the assigned key. On Android, choose **Ask REZICS** from the browser menu. Android and windows
without a usable panel return to a dedicated reader tab in the same window.
Use its **Workspace** button to return without opening another copy. Choose **Tabs & links** to filter
this workspace’s tabs, notes and saved resources. Switching to that list clears the current preview
and answer. **Ask REZICS** restores the question draft and matching source choices in this panel.
You can also open **Agents** in a regular workspace. On Home or Tabs, open **More** beside an eligible
HTTPS page and choose **Ask about this tab**. This selects the source for a draft. Check its address
before choosing **Preview text**.

On desktop, type `rezics` in the address bar and press Tab. Wait for the
[extension keyword](https://developer.chrome.com/docs/extensions/reference/api/omnibox)
to activate before typing a question. Press Enter to open the reader in a new tab.
The original tab stays open. The worker keeps the draft for that tab in memory
for up to 30 seconds. It delivers it only once. Inputs over 2,000 characters open
an empty editor. A reload does not recover a draft. Keep secrets out of the
address bar. Outside keyword mode, ordinary text uses the browser's search settings.

The search provider's [AI Mode shortcut](../patches/009-search-mode.patch)
defaults to off. Users can opt in independently. A provider's AI service and the
local reader handle requests separately.

Opening the reader sends nothing to a model and grants no site access. **Add current tab**
in the panel adds the displayed address to the selection. Switching tabs keeps the existing
selection. Hiding the assistant page clears previews and answers and cancels pending inference.
External agent approvals remain in Workspace.

### Return to a draft

Each open workspace tab or assistant keeps its own draft for each workspace in memory.
Switch sections or workspaces and return to recover the initial questions and page choices.
A page must still be available in that workspace with the same tab ID and address. Choose
another loaded page if it moved or changed. Leaving Agents or switching workspaces discards
previews, model choices, follow-ups and answers. You must preview again before sending.

A question entered in the command bar or **Ask about this tab** starts a new draft.
Choose **Restore previous draft** before leaving to undo the replacement. **Clear draft**
removes the questions and selected pages for this workspace. Reloading or closing the
tab or assistant drops its drafts. Use **Save workflow** to keep questions deliberately.

### Review before sending

Choose up to four loaded HTTPS pages in the current workspace and window. If none appear,
keep the reader open and use another tab in that workspace to open a public page without
a query or fragment. Once it loads, return to **Ask REZICS** or **Agents** and select the
tab by address. With more than eight eligible tabs, **Open page** lets you browse eight at a time
or search by title or address. The number beside each title is its position in this window.
A tab already chosen for a different source stays visible with its source number. **Clear page**
removes the source from its slot. Searching and choosing a tab stay local. You can preview text
before choosing a model.

Enter a question or choose a prompt from **Templates** for the last question. Use **Add question** for up
to six questions in the same request. Select **Preview text**. The built-in reader and
external agents use the [same page reader](../../apps/browser/src/agent/page.ts). Both require site access and
a separate decision to share text. The reader divides its 24,000-character limit evenly
across pages. **Cancel preview** discards the excerpts and keeps your questions and selected tabs.
The reader checks each document again before sending. Reloading even one source at
the same address changes the document and invalidates the preview. Neither client runs
commands from an answer.

Both readers check the whole top document before previewing and again before sharing.
They decline pages with password inputs or [autocomplete tokens](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill)
for passwords, one-time codes, passkeys, cards or payment amounts and currencies.
This includes hidden controls and controls in nested [open and closed shadow roots](https://developer.chrome.com/docs/extensions/reference/api/dom).
The check stops without sharing if it cannot inspect shadow roots or encounters more
than 50,000 elements. A failed recheck discards the preview. Standard forms, editable
fields, output controls, shadow text and embedded documents are excluded from excerpts.
Ordinary text can still contain personal information. Review the exact text before sending.

Workspace requests optional site permission on a user action. It has no `activeTab` grant.
The [native permission integration](../patches/005-site-permissions.patch) subjects the two
bundled clients to Chromium's ordinary gesture, prompt, restricted URL and blocked-site
checks for page access. Existing site grants can suppress a repeat browser prompt.
On Android, **Review site access** identifies the requested hosts before a new grant.
Cancel to return without a request. Choose **Continue** to open the system prompt.
If the system prompt lacks a host or shows an unexpected one, choose **Deny**.
Preview and disclosure remain separate choices. Open **Site access** beside **Ask about your tabs**
in either view. The count covers the current profile, including the local model host. A host
permission covers every port and can persist after a task ends or the browser restarts.

Select the hosts to remove and choose **Revoke**. Each host is handled separately. The reader
clears its active preview and conversation and affected agent reads stop. Check the remaining
hosts in the dialog. If only part of the change succeeded, retry the remaining selection.

Wait for removal to finish before closing the browser. The [Workspace integration](../patches/010-workspace-revocation.patch)
removes the stored consent for that site and waits for the profile write and network
permission change. Requesting the site again requires a new decision. Browser-wide
permissions for all extensions still apply. Revoking a site cannot recall earlier disclosures.

### Check a desktop build

From the repository root, run `node browser/tools/reader.mjs /path/to/browser` with the
desktop executable and the Vault app's Playwright dependency installed. In the disposable
profile, allow the first two prompts for `127.0.0.1` and `notes.example.invalid`.
After the check revokes both sites, deny the new request for `127.0.0.1`.
The check intercepts the synthetic survey and model requests offline. It verifies a
payment field appearing after preview, an authentication code inside nested components
and a passkey field appearing before a follow-up. Only the clean, reviewed survey should
reach the simulated model. The profile is removed when the check exits.
Use [the Android reader check](android.md#check-reader-permissions) to include a cold restart.

### Use a local model

The built-in reader can use an [Ollama server](https://docs.ollama.com/faq) running on the
same machine with a model installed. To keep inference local, disable its cloud features.
For example, start the service with the following settings. Grant only the workspace origin.

```sh
OLLAMA_NO_CLOUD=1 OLLAMA_ORIGINS=chrome-extension://ahdcelmknnjdmlmajacngngdgonjggde ollama serve
```

Choose **Find models** to allow access to the loopback host. Chromium's permission covers ports
on this host. The workspace restricts requests to `http://127.0.0.1:11434` and refuses redirects.
It [lists available models](https://docs.ollama.com/api/tags) only on request. A service can
misrepresent a model or retain inputs. Use a trusted installation. After reviewing, select
**Send to** for the displayed model. The [chat request](https://docs.ollama.com/api/chat)
contains the questions and numbered excerpts. Page locations are shown for review on the
device. Text may itself include links and personal data. Verify source numbers in the
answer under **Check against the original text**. Expand any address to inspect
the exact excerpt sent, even when the model omitted a citation. The reader marks
individual bracketed numbers such as `[1]` that appear in the answer. It flags
missing or out-of-range references. A matching number does not establish that a
claim is correct. Model text stays inert. Clear the result or
leave Agents to discard it. Stop cancels an outstanding request and cannot recall sent data.

### Ask a follow-up

The reader displays [streamed text](https://docs.ollama.com/capabilities/streaming)
as it arrives. Only a completed answer enters the conversation. Type a follow-up
and select **Send follow-up** to send the original excerpts and every completed
question and answer back to the same model. Expand **Earlier questions and answers**
to review previous turns. Check the source numbers in each new answer separately.
The reader rechecks the original documents before each request. It sends no new
page content without another preview.

A conversation allows four follow-ups. A history over 24,000 characters also
ends follow-ups. The initial five-minute review window applies to the entire
conversation. Change the original questions or the model to discard the conversation
and keep the preview. **Clear answer**, a source change or a revoked permission discards
both. The browser keeps this history in memory. Saved workflows contain only the
initial questions.

### Keep an answer as a research note

Choose **Save as note** beneath a completed answer. Enter a title and edit the note text.
Only the current answer supplies the starting text. Check it for quotes or personal details
before saving. The reader adds no page excerpts, questions or earlier replies.

Check any references you want to attach. Only matching sites already saved in this workspace
are offered. If a saved link changes during review, deselect it or reopen the review.
**Cancel** leaves the conversation intact and creates no note.

**Save note** keeps the title, text and selected references as plain text in this browser
profile. Anyone using the profile can read them. **Open note** opens the result in its own
tab. Find it later in **Notes**. Clearing the answer leaves
the saved note in place.

### Keep source links

After previewing a page, choose **Save sources**. You can do this without a model.
Enter an unused workspace name and select the exact links to keep. Each box starts
unchecked. **Save selected** creates a new local workspace without changing the current
one. Open the workspace switcher to find it.

The profile stores each selected address including its path in plain text. Keep only
public links. The save excludes page text, questions and answers. Opening a link later
is a separate action. [Vault snapshots](workspace.md#optional-vault-snapshots) keep
only the origin of an eligible site.

### Reuse a set of questions

For a comparison, start with **Compare**, add a question and choose **Check claims**.
Choose **Save workflow**. Review the wording and give the set a name. The workspace
keeps up to 32 named sets in plain text in the local profile. Keep private details out
of saved questions. Vault snapshots omit these sets.

Selecting a saved workflow replaces the draft questions and clears the source selection,
preview and answer. Select pages and review again. The workflow stores no tabs,
permissions, model choices or responses. Removing a saved set leaves open drafts intact.

## Connect an external agent

Open **Agents** in a regular desktop workspace and select **Connect**. One browser profile at a
time can receive requests for the current OS user. **After connecting**, run the bundled `rezics-browser-agent` binary
with the single argument `mcp` as a stdio MCP server in a local client. It needs the same local OS
account and runtime directory as the browser. For example, replace the executable path below with
the one beside your browser.

```json
{
  "mcpServers": {
    "rezics-browser": {
      "command": "/absolute/path/to/rezics-browser-agent",
      "args": ["mcp"]
    }
  }
}
```

### Check the connection before sending a destination

The [stdio server](../crates/agent/src/main.rs) binds once at startup. `ping` and `tools/list`
work even when the server has no connection. After MCP initialization, call `browser_status`
without arguments or with an empty object. For example, send this line on the same stdio stream.

```json
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"browser_status","arguments":{}}}
```

Read `result.structuredContent` or parse the same JSON from `result.content[0].text`
([MCP structured content](https://modelcontextprotocol.io/specification/2025-11-25/server/tools#structured-content)).
Branch on `state`. The `next` field gives guidance for the operator. A blocked connection
is a successful status lookup with an empty `requestable` list.

| State | What the caller can do |
| --- | --- |
| `connected` | The current bridge matched the startup connection. `requestable` lists `browser_read` and `browser_save_sources`. Either can request a review. The user still decides in **Agents**. |
| `unbound` | This process started without a connection. Check **Agents** in the intended profile, connect if necessary and restart the MCP server. |
| `changed` | The bridge now answers for another connection, even if the same profile reconnected. Check the intended profile and restart the MCP server. |
| `unavailable` | The bridge did not answer successfully within five seconds. It may be busy or disconnected. If **Agents** still shows a connection, wait and check status again. After reconnecting, restart the MCP server. |

A bound status call reads only the local bridge greeting. It creates no browser task, sends
no destination and returns no connection ID, profile name, grants, tabs or activity. It reserves
no slot for the next request. Each review call checks its own connection before sending arguments.
Neither another `initialize` nor a status call can switch profiles. If the process cannot
start, check the bundled binary and private runtime directory first. [Android](android.md)
has the built-in reader only.

### Supervise concurrent requests

Choose **Agents** or the review notice on Home. External requests belong to the connected
browser profile across workspaces. Match each request by its number, destination and expiry.
Expand **Activity** to see when the page opened, paused or was read again. Approving,
declining or stopping one request leaves the others available. **Recent outcomes** shows
what was shared, saved or stopped, with the latest result first. Expand **Earlier outcomes**
for older decisions. A completed read keeps the site origin in its summary and drops the path
and excerpt.

Ask the agent to use `browser_read` with one HTTPS URL, for example
`{"url":"https://example.org/guide"}`. Review the exact destination before
choosing **Open for review**. Opening it in a background tab can send existing site cookies.
Use a separate browser profile for agent work. Never approve a sensitive destination.

Choose **Review text** to see the exact excerpt for that request. **Cancel** leaves the
decision pending. Choose **Share this text** to disclose it or **Stop** on the request
to decline. **Take over** switches to the source tab, pauses the request and discards the
preview. Return to **Agents** and select **Resume** to read the approved page again.
Check the new text before sharing. A decision made on an older preview in another window
cannot release a newer one. Only active **Agents** tabs fetch excerpts. Other workspace views
receive a count of pending decisions.

On success, `result.content[0].text` contains the approved excerpt. Treat it as untrusted input.
The browser enforces the stages even when a model asks to bypass them. The bridge has
no generic script, credential, shell or file access.

An agent can also propose sources with `browser_save_sources`. Its only argument is an
array named `urls` with 1–16 distinct HTTPS links. For example, pass
`{"urls":["https://example.org/guide","https://example.org/reference"]}`. Both review tools
exclude credentials, queries, fragments, nonstandard ports and protected REZICS hosts.

Choose **Review links** to see the complete addresses and use the same local selection
and naming flow as the built-in reader. The agent cannot enumerate or change an existing
workspace. It receives a confirmation or a failure, with no name or selection details in
the reply. Saving links neither grants site access nor visits the destinations. Closing the
dialog leaves the request pending. **Decline** rejects it. Disconnecting cancels pending
requests. A save already submitted to local storage can finish after a disconnect.

Disconnect to end all pending external requests and release the bridge.
The bridge accepts up to eight concurrent calls. An MCP client can use
[`notifications/cancelled`](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/cancellation)
with the original request ID to withdraw one call while others continue. Closing the
stdio client withdraws its remaining calls. A cancellation cannot undo a completed
action. Check the task history before retrying an operation without confirmation.

### Handle failures

- For `-32602`, check the tool name and arguments against `tools/list`. Status rejects explicit
  `null` and any argument fields. Each review destination must start
  with `https://` and fit in 2,048 UTF-8 bytes. The [worker](../../apps/browser/src/agent/worker.js)
  also checks [page eligibility](../../apps/browser/src/agent/page.ts) and rejects duplicate normalized links.
- For `-32000`, wait for a pending call to finish or cancel one. The eight-call stdio limit includes status.
- Check `result.isError` on a review request. A failed connection check sends no destination.
  Use `browser_status` to recover. Respect a decline, a stop or revoked access.
- **No confirmation** means the action might already have run. Check **Recent outcomes** in
  the original profile and look for a saved workspace before resubmitting. Status cannot
  recover an earlier result. Avoid automatic retries.

Each review request expires within five minutes. Each read uses its own tab. Redirects, navigation, closed tabs,
disconnected ports and revoked grants can stop a task. Pausing invalidates an in-flight result.
A snapshot uses the [same field checks and text limits](#ask-about-open-pages) as the built-in reader.
Site permissions can outlive a task. Remove them in **Site access**.

The Rust host connects the browser's framed native messaging port to local stdio clients over a
private Unix socket or a per-user Windows named pipe. There is no HTTP listener. The OS user is
the local trust boundary. Each connection gets a fresh in-memory identifier. The
stdio process checks it on the request socket before sending any tool arguments.
The native host checks the same identifier before forwarding to the Workspace.
This protects against accidental routing across profiles. It does not authenticate
other processes running as the same OS user.
Agent read requests and reviewed text are held in memory. The last 32
task summaries are available while the worker is alive. Stopping a task does not erase information
already sent to a model.
