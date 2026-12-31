# Inspect agent tools offline

Run the [audit](audit.ts) in a trusted checkout with the Bun workspace installed. It reads the
[client dispatcher](../../packages/client/src/agent/index.ts), [personal grant rules](../../packages/auth-contract/src/personal-agent.ts),
[skill index](../../apps/web/public/agents/index.json), local skill files and [OpenAPI contract](../../contracts/openapi.json).
It uses no credentials, CLI settings, saved work or network.

```sh
bun --no-env-file examples/agents/audit.ts
bun --no-env-file examples/agents/audit.ts --start year
bun --no-env-file examples/agents/audit.ts --topic reading
bun --no-env-file examples/agents/audit.ts --tool reading_choices
bun --no-env-file examples/agents/audit.ts --scope agent_collections:read
bun --no-env-file examples/agents/audit.ts --operation library_record.list
bun --no-env-file examples/agents/audit.ts --family conversation
bun --no-env-file examples/agents/audit.ts --json | jq '.unknown, .withoutLinks, .pairing.review'
```

The default report summarizes topics, tool names, pairing eligibility and families with unlinked
operations. Exact lookups return one JSON row. A missing lookup exits with a nonzero status.
Use `--json` for one complete JSON document.

## Preview a read-only connection

After [installation](personal.md#install-the-host), run `rezics-agent audit --start year`.
Substitute `memos`, `notes`, `shelf`, `ratings`, `lists`, `studio` or `feeds` for another
[Settings example](../../packages/client/src/agent-starts.ts). This prints a command without running it.

- `paths` lists the example inputs covered by the single read permission. For `year`, this includes
  completed or abandoned sessions. Comparing scores and inspecting owned copies each need more access.
- `privateTools` lists the private tools visible to a fresh host with those topics. Some tools
  accept further options that require more permissions. Inspect the options with `--tool NAME`.
- `grantOperations` lists the Kernel operations the grant covers, including the live catalogue.
  The server still checks account access, features and input. The grant can cover more records
  than you intend to share. [Limit the inputs](approval.md) before starting an assistant.
- A missing example tool or path produces a null `command`. Check the installed version and
  the grant details before connecting.

## Choose the narrowest grant for the job

1. Look up the tool and find your input in `pairing.paths`. Each path lists the scopes needed
   **together** for that selection. For a list with several filters, include the source and
   every matching condition. For example, a catalogue window in
   `reading_choices` needs Subject reads. Adding Library facts also needs Library and progress
   reads. Browsing Everything requires Collection reads as well. `library_books` can still inspect
   one exact Subject without the Everything grant.
2. Check `profiles.paired.access` and `readOnly`. The profile previews an active session with
   all personal scopes, publish-level host access, discard enabled and an approval callback
   that refuses every request. Only local descriptions are read. A change still needs exact
   [host approval](approval.md). Shared destinations may also require publish access. Discard
   needs an explicit host switch. The account, target, current revision and server gates still matter.
3. Use `--scope` to list paths that need a permission, including their other required scopes.
   `operations` lists direct operation grants. `extraActions` gives the full scope set needed
   for each optional action. For example, seeing progress in a private Collection facet needs
   Subject, Collection and progress reads together. Check the tool paths as well. A tool can
   require those permissions only for some input fields. An empty scope list on live catalogue
   discovery means any active pairing. [One-request grants](personal.md#check-the-request) can
   expire during a tool that reads multiple pages, checks a target or verifies a write.

For a read-only inventory, select paths from the paired preview. To find approved operations
without a corresponding host path, inspect `pairing.unlinked` separately.

```sh
bun --no-env-file examples/agents/audit.ts --json |
  jq '.tools[] | select(.profiles.paired.readOnly == true) | {name, paths: .pairing.paths}'
bun --no-env-file examples/agents/audit.ts --json |
  jq '.operations[] | select(.pairing and (.pairedTools | length == 0)) | {operationId, tools, pairing}'
```

## Check a specific selection

Start with the exact tool. Its `operations` list identifies requests that the selected branch can
send. Each `action` check gives the operation ID followed by the native actions required there.
`also` lists further checks that must hold together. A preview can check permission for a future
command without sending that command. Only request links appear in the reverse lookup.

```sh
bun --no-env-file examples/agents/audit.ts --tool library_yearly_goal
bun --no-env-file examples/agents/audit.ts --tool realm_discussions
bun --no-env-file examples/agents/audit.ts --operation library_yearly_goal.update
bun --no-env-file examples/agents/audit.ts --scope agent_tables:revise
```

| Selection | How to read the result |
| --- | --- |
| [New completions](rules.md) | The `completions` watch needs Library and progress reads. The incremental `read_next` recipe also checks the current series and private queue. A manual review of earlier completions uses the existing paged status and session readers. |
| [Reading history](../../docs/capabilities/library/reading-report.md#read-one-page-with-an-agent) | `reading_report` uses progress reads. On a read page, `match:"owned"` checks edition links only. Reading the owned or planned cohort adds Library reads. Score comparisons add rating reads independently. |
| [Private labels](labels.md) | Consolidation review, confirmation, execution, retry and cancellation need Library reads and label writes. Reading the retained result needs Library reads. Checks on a nonpublic Subject can also require Subject reads on each call. |
| [Ratings](ratings.md) | Subject reads cover public rating evidence. Protected Realm questions, populations and results add community reads. Rating reads cover your own votes. Rating writes cover only personal questions and answers. A shared question can count even a hidden vote. |
| [Discussion discovery](../../apps/web/public/agents/skills/rezics-community/SKILL.md#find-a-discussion) | `author_discussions` uses community reads for openings and replies. `subject_discussions`, `subject_discussion_search` and the public directory in `realm_discussions` and `realm_discussion_search` also need Subject reads. Private classifications remain outside pairing. `discussion_post` rechecks the board and Realm both when locating the Post and when opening the page. |
| [Follow an author](personal.md#select-permissions) | With community reads, `follow_target` checks the handle's current public identity. Starting from an author ID calls the same operation twice. Reading a follow uses the returned Subject ID. Changing the follow needs community write and exact host approval. |
| [Saved Collection rules](../../apps/web/public/agents/skills/rezics-collections/SKILL.md#save-a-dynamic-rule) | Check every condition for rule creation, review or replacement. Paging members checks both the stored rule and the source population. Combine the permissions for all matching rows. Geographic rules require a separate client. |
| [Private Collection members](../../apps/web/public/agents/skills/rezics-collections/SKILL.md#find-the-list-and-the-exact-placement) | A private State list adds Library reads. Everything and an owner's private population also require progress reads. Check these even for unfiltered `collection_member_list`, `reading_choices` or `subject_facets`. Direct `subject_search` excludes private dynamic lists. |
| [Library operation review](../../apps/web/public/agents/skills/rezics-collections/SKILL.md#review-and-execute-a-bulk-change) | `library_operation_get` and `library_operation_outcomes` need Library and Collection reads. A holding filter uses the Library copy grant. Session filters and presence checks, including private Everything, also need progress reads on both routes. The audit cannot infer a stored selection from its ID. Private Liked and captures with unknown dependencies stay outside pairing. |
| [Related Books](watch.md) | `changes_check` with `related_books` uses `subject.links` for incoming links and `subject.get` to check current evidence. Editions and translations also use `subject.relations`. These and authored Books share `agent_subjects:read`, even with an exact language filter. A Subject revision watch uses `subject.list_revisions` separately. |
| [Published Book](watch.md) | `changes_check` reads the current publication. A selected chapter adds exact occurrence metadata. Both use `agent_progress:read`. The manuscript branch uses `agent_studio:read`. A paired `studio_placement` or `studio_languages` can inspect a publication. For a draft use `studio_outline` with Studio access. |
| [Passage bookmark](../../packages/client/src/agent/hosted-bookmarks.ts) | Directory and edition are alternative name lists. Opening or previewing a bookmark also checks the released chapter body. Progress read covers these checks. Preparing a save command also needs progress write. Saving verifies the result against the private list. |
| [Yearly goal](../../packages/client/src/agent/reading-goals.ts) | Reading a target or checking progress needs `agent_progress:read`. Preparing an actionable change also checks `agent_progress:write`. Only save and clear send the update. Both need readback and clear requires discard access. |
| [Prior Library status](library-entries.md#restore-a-prior-status) | A preview needs Library read. Restoring adds Library write. If the Subject requires private disclosure, review and restore each need `agent_subjects:read`. Independently, restoring a public status needs publish access and `publicChangeConfirmed:true`. Restoring a deleted entry uses a different operation outside pairing. |
| [Research table](../../packages/client/src/agent/knowledge-table.ts) | Listing and opening tables use `agent_tables:read`, even when showing stored references. Preparing a new table needs `agent_notes:read` to verify each cited record. Saving adds `agent_tables:create`. Preparing a revision needs note and table reads, and saving the full revision adds `agent_tables:revise`. |

Each cited record requires a current note. Both preparation and save check that evidence.
Choosing an earlier revision adds a call to the same `knowledge_document.private_read`
operation. Selecting a passage uses the returned text. Both choices keep the same permissions.
To see which tools actually read notes, use `--operation knowledge_document.private_read`.

## Interpret coverage

- `topics` joins registered topics, indexed guides and skill directories. A matched skill has
  one canonical manifest entry and a file with the corresponding front matter name. A guide
  may cover a different host. Each topic lists names discovered in isolation. `shared` lists
  tools available with no topics and `combinedOnly` requires multiple topics. The totals count
  unique names across sampled hosts.
- `guest` supplies only an invalid network origin. `account` adds a placeholder account,
  a refusing token provider, publish access, discard and Library export. `paired` uses the
  personal session interface with the same operation filter as the signed client. All
  transports refuse requests. Each profile's operation links are the union of possible calls.
- `pairing.eligible` lists tools with an eligible path for every audited selection.
  `partial` means only some selections qualify. For instance, a personal grant can inspect
  a Collection designation. Inspecting a catalogue designation or issuing or withdrawing
  either endorsement requires another channel. `outside` lists operations missing from
  the grant. A presence filter consults Library records, copies and reading sessions.
  Ordered shelves and FULL assignments by label need Library and progress reads.
  Looking up label names by public Subject or reading shelf totals needs only Library access.
  Ordering by personal score also needs `agent_ratings:read`. The native `rating:vote`
  action on that read cannot authorize a shared vote command.
  A guarded first reading checks progress history on start, completion and any journal update.
  The read approval for these checks must cover progress even if a feed also shows activity.
  `missingAction` identifies requirements no personal grant can satisfy. `withheldByHost`
  marks a path the dispatcher omits even with those operation grants. For example, a personal
  sidebar grant cannot change notification settings through the same preference endpoint.
- `pairing.unavailable` splits into `manualOnly` (observed only in the trusted account host)
  and `guestWithoutPairing` (a guest path exists). Public exposure on a route does not grant
  a personal session access. `local` tools need no Kernel call. `separateHosts` identifies
  known tools that need an independent selection or entry point. These names are excluded
  from the sampled counts. The audit never supplies a delegated publisher, venue or community
  approval, [approved shared vote](ratings.md), reviewed rule change, watch selection
  or active task. `acceptsPairing` indicates
  which channels support a personal session. An assigned [continuity](continuity.md) task
  follows its own shelf or collection read. A [watch](watch.md) needs the reads for its
  selected change or monitor. A [Read next change](../../packages/client/src/agent/rules.ts)
  requires the corresponding preview reads and a Collection write. A [delegated publisher](../../packages/client/src/agent/publishing.ts)
  needs the author's current grant to a separate account. The [reader sync host](reader-sync.ts)
  uses its own device selection. With pairing, status and preview need progress read. Step and
  retry require both progress permissions and draft access. Only the owner can approve a new value.
- `operations` records each method, path, declared action, exposure, additional requirements,
  mount, linked `tools`, eligible `pairedTools` and personal grant. A null `pairing` means
  the operation is outside the personal contract. `families` groups IDs before their first dot.
  An unlinked ID may have an SDK call, a specialized host or a workflow requiring another
  approval. Link counts cannot measure product completeness.
- `withoutLinks` lists nonlocal tools with no links. `unknown` lists linked IDs absent from
  OpenAPI. `pairing.actionMismatch` reports missing native actions. `pairing.review` calls
  out inconsistent or unresolved paths. Inspect the source before treating any as supported.

## Maintain the audit

[Path descriptions](audit-pairing.ts) separate alternative sources, supporting reads and
input-specific actions. Update them when changing those branches. For each exact operation the
audit removes one scope at a time from the full grant, checks that the remaining necessary
scopes suffice and compares the actions to OpenAPI. It asks the dispatcher whether the tool
appears for that scope set. It flags changed path links and unexpected scope alternatives
for review. This is a static inventory. It cannot validate every payload or resource condition.

For actual access, inspect the [configured host](README.md#configure-access-in-the-host) and its
current `rezics_capabilities`. Where supported, use `rezics_operations` or `rezics_operation`
for installed route metadata. Only the server can authorize a call against the current grant.
