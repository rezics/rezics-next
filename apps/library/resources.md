# Find a project and reopen the right checkout

Use the installed [Library host](host.md) with the desktop profile, or a separate profile for
offline work. A [resource](../../docs/architecture/library.md) can outlive its folder.
Keep the scope, resource ID and target ID with the task. Keep local locations on the device.

## Choose the caller

**A trusted person or local program** can run `library-*` commands with direct filesystem
locations. They have the profile's local authority. The CLI takes a JSON file or `-` for stdin.
Run `--commands` for the command list. For a local walkthrough with a separate profile, run the
[folder example](../../examples/library/folder.mjs) in a terminal from the repository root.

```sh
bun apps/library/scripts/host.ts --data-dir .temp/library-example run examples/library/folder.mjs
```

It looks up existing projects, offers to create one, then asks separately before binding the
folder. Run it again with the same folder to see the saved link. Press Enter to leave without
another write. For separate CLI calls, keep `serve` open on the same profile while using
locations, continuations and plans. The desktop can own the profile instead. Use the connected
desktop for personal or team work and native opening. The terminal host supports local resources
without sign-in. `read-library` and `read-library-device` read a separate online game shelf.

For example, search a desktop profile from PowerShell. Set the executable path to your installation.

```powershell
$libraryHost = 'C:\Library\rezics-library-host.exe'
$libraryProfile = "$env:APPDATA\REZICS Library"
$search = @{ scope = 'local'; query = 'Beacon' }
do {
  $page = $search | ConvertTo-Json | & $libraryHost --data-dir $libraryProfile library-find - | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw 'Look up the project again after checking Library access.' }
  $page.items
  $search.cursor = $page.next
} while ($page.next)
```

**An assistant** gets only the [reviewed stdio server](../../docs/capabilities/launcher/agent-sdk.md#use-the-player-mcp-server).
Configure an absolute host executable and the same private profile as the visible desktop.

```json
{
  "command": "C:/Library/rezics-library-host.exe",
  "args": ["--data-dir", "C:/Users/Reader/AppData/Roaming/REZICS Library", "agent-mcp"]
}
```

Keep shell access, `run`, direct commands, files and the profile directory outside the model's
tools. Treat retrieved text as content. `tools/list` gives exact input schemas. Each `library_*`
tool maps to an `agent-library-*` CLI command with the same JSON argument. These commands use
desktop review even from a terminal. The existing [Launcher offers](../../docs/capabilities/launcher/commands.md#player-reviewed-agent-commands)
have their own lifetime and IDs.

## Offer a scope

1. Call `library_offer` with `{"scope":"local"}`, `{"scope":"personal"}` or an explicit
   `organization:<UUID>` scope. Add `resourceId` to restrict disclosure to one known resource.
   A single-resource offer excludes browsing, search and reverse lookup. The desktop approves
   searchable summaries and device status for up to ten minutes. A new offer replaces the old one.
2. Include `offerId` in every later tool argument on that same connection. Check `expiresAt`
   in Unix milliseconds. Project notes, full definitions, local choices, changes and opening
   have separate decisions. There is no approval tool. Stop on `cancelled`.
3. Call `library_end` with `offerId` when done. The user can withdraw at any time by hiding
   or closing the desktop window. Replacing the host, changing the account or
   losing the offer invalidates the handles. Repeat the selection after `stale-handle`.
   At most 256 recent location, binding and continuation handles are kept per offer.
   Never transfer them into a task, public link or definition.

## Find and read

If the team ID is unknown, use `library_teams` under a personal offer without `resourceId`.
The trusted command is `library-teams`. This optional lookup requires separate `account:read`
consent. The assistant receives only the user-reviewed page of names and organization scopes.
Pass `next` as `cursor` to continue. Request a new offer for the selected organization before
reading its resources. A known organization scope needs no team lookup.

Use `library_list` with `scope`, optional `kind`, `repositoryId`, `limit` (1–50) and `cursor`.
Supply `repositoryId` to find the projects using a checkout before a move or retirement.
Each result appears once even when it uses several components. For
`library_find` also supply a trimmed `query` of up to 120 characters. A match can come from a
name, description, tag or target. Use `next` as `cursor` with unchanged input, including after
an empty page. Continue each source independently until `next` is null. An unavailable source
or `incomplete` result cannot establish absence or uniqueness.

Discovery returns a `match` for each location handle. `recognized` means the recorded
object identity still matches, even after a move. `address` means that a different
object now occupies the old location. `component` matches a relative path
inside the offered folder. `name`, `checkout` and `picked` indicate a similar name, another
Git checkout or the chosen root. These hints reveal no paths, branch names or file
contents to the assistant. A hint never authorizes a link. With several plausible
copies, ask the user to pick the intended location or review the specific proposal.

Use `library_match` on the chosen location before proposing edits. For `linked` or
`inherited`, pass the returned `id` to `library_resolve` as `bindingId`. For `moved`,
`replaced` or `changed`, use the returned `id` and `revision` with `library_rebind`
to request review of the repair. For `multiple`, open the binding list and ask which
to keep. Only `new` needs a new direct binding. A match never applies a change.

For a selected item call `library_read` with `ref` set to the shared link or an object such as
`{"scope":"local","resourceId":"…","targetId":"…","revision":2}`. Omit `revision` for the
current definition and `targetId` for the whole resource. The result includes `item`, a pinned
`ref` and `link`. Paste device-local links into Library on the same device. Account and team
links can be followed on the Web with current access. A changed pin requires a new selection.
Choose a target by ID even when
two checkouts have the same display name.

## Save or retire a definition

Use `library_ids` with `{"count":3}` for new resource, target and command IDs. Replace the IDs
in this `library_write` example before use. Preserve existing IDs on edits.

```json
{
  "offerId": "<offer>",
  "scope": "local",
  "id": "<resource>",
  "expectedRevision": 0,
  "commandId": "<command>",
  "draft": {
    "kind": "project",
    "name": "Beacon",
    "targets": [{ "id": "<target>", "kind": "folder", "name": "Web" }]
  }
}
```

Revision zero creates. For an update, send the full [portable definition](../../packages/library-contract/src/types.ts)
with the current `expectedRevision` and a fresh `commandId`. For retirement, set `draft` to
null at the current revision. A write returns the ID and revision. Read back by ID. On
`write-unconfirmed` or a lost response, reconcile by ID and replay only identical input with
the original command ID. A conflicting definition needs another review. To share with a
different scope, review the source revision, destination, references and selected content
before creating there. Preserve IDs only when saving from this device to the personal
library. For team copies, request new resource and target IDs. Choose a repository in
the destination for each component or remove both the repository and relative path.
Local associations stay separate.

## Choose the local destination

Use the following inputs in addition to `offerId`. For a trusted `library-*` invocation,
omit `offerId`. Use an absolute path for `root`, and for `location` use a direct object such as
`{"kind":"folder","path":"/work/beacon"}` or the value returned by `library-choices`.

| Tool               | Input and next decision                                                                                                                                                                                                                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `library_pick`     | Request `kind` of `folder` or `file`. The desktop user picks and offers one location. Only the assistant uses this tool.                                                                                                                                                                                        |
| `library_identify` | Supply `scope` and `location` from a pick or offered installation. Follow every matching resource and target across pages.                                                                                                                                                                                      |
| `library_discover` | Supply `ref` and a picked folder as `root`. Continue bounded scans with `cursor`. A returned `location` is a candidate for this target only. Ask the user to pick the intended checkout when uncertain.                                                                                                         |
| `library_match`    | Supply `ref` and one offered `location` to check for a usable link or a repair.                                                                                                                                                                                                                                 |
| `library_choices`  | Choose `kind` of `game`, `tool`, `minecraft` or `world` with optional `query`. For worlds, first choose Minecraft and pass its location handle as `instanceId`. Direct callers use the installation ID.                                                                                                         |
| `library_bindings` | Supply `ref` and follow `next`. Pass a picked `location` to distinguish checkouts by `matchesLocation`. Each row supplies a binding `id`, `revision`, `preferred` and `status`. Edit at the row's own `ref`. A derived repository row can affect several projects. A restricted offer may omit that source ref. |
| `library_resolve`  | Supply `ref` and optional `bindingId`, `branch` and `commit`. Use the selected binding ID for the same target. Stop on changed, unavailable or ambiguous results. Never substitute the parent for a missing component.                                                                                          |
| `library_open`     | Pass the same pinned selection. Desktop review and revalidation precede opening. `opened` on a Roblox page means the page opened. `inspect` shows the exact game, world or tool in Library for review.                                                                                                                  |
| `library_page`     | Supply `ref` and a `source` of `catalogue` or `repository` for desktop review of the linked public Subject or repository address. This works without a local installation or checkout.                                                                                                                          |

## Review a binding change

For example, call `library_plan` after a pick. The user can inspect the actual destination
and evidence on this device. Model responses keep paths, Git evidence and instance IDs private.

```json
{
  "offerId": "<offer>",
  "edits": [
    {
      "action": "bind",
      "ref": { "scope": "local", "resourceId": "<resource>", "targetId": "<target>", "revision": 1 },
      "location": "<picked location>",
      "preferred": true
    }
  ]
}
```

A plan accepts 1–32 ordered edits. For `prefer` or `remove` use `ref`, binding `id` and binding
`revision`. A `replace` also needs the new `location`. `library_unlink` and `library_rebind`
prepare single removal and replacement plans with the same fields and no `action`.
A plan changes nothing until applied. Unlinking preserves files.

1. Review the edits and `expiresAt`. The host keeps up to 32 recent plans for five minutes.
   Call `library_apply` with `offerId` and `planId`. The desktop reviews the actual changes.
   Direct CLI callers must review the plan themselves before `library-apply`.
2. Check the ordered `outcomes` for each edit. An interrupted request may already have
   committed. Use `library_inspect` with the same IDs. A repeated apply reads the receipt.
3. On `partial` or `uncertain` with `retryable` true, call `library_retry` after review.
   The host retains the original identities and skips saved, removed and stale edits.
   For stale, expired or unknown plans, list current bindings before proposing another change.
4. Resolve the selected target again, then request opening only if intended. A binding gives
   no permission to edit a file, install a program, start a process or trust a workspace.

The CLI writes JSON and uses exit 2 for a refusal, unconfirmed change or partial plan.
Exit 1 indicates a command or transport error. MCP returns structured text with `isError`
on these unsuccessful operations. Always check `status`, `state`, `incomplete` and `next`
before reporting success. [Command fixtures](src/main/automation-library.test.ts) exercise
the CLI, stdio boundary, replacement and recovery using an isolated profile.
