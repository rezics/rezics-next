# Inspect agent tools offline

Run the [audit](audit.ts) in a trusted checkout with the Bun workspace installed. It reads the
[client dispatcher](../../packages/client/src/agent/index.ts), [personal grant rules](../../packages/auth-contract/src/personal-agent.ts),
[skill index](../../apps/web/public/agents/index.json), local skill files and [OpenAPI contract](../../contracts/openapi.json).
It uses no credentials, CLI settings, saved work or network.

```sh
bun --no-env-file examples/agents/audit.ts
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

## Choose the narrowest grant for the job

1. Look up the tool and find your input in `pairing.paths`. Each path lists the scopes needed
   **together** for that selection. Choose one path. For example, a catalogue window in
   `reading_choices` needs Subject reads. Adding Library facts also needs Library and progress
   reads. Browsing Everything requires Collection reads as well. `library_books` can still inspect
   one exact Subject without the Everything grant.
2. Check `profiles.paired.access` and `readOnly`. The profile previews an active session with
   all personal scopes, publish-level host access, discard enabled and an approval callback
   that refuses every request. Only local descriptions are read. A change still needs exact
   [host approval](approval.md). Shared destinations may also require publish access. Discard
   needs an explicit host switch. The account, target, current revision and server gates still matter.
3. Use `--scope` to list paths that need a permission, including their other required scopes.
   `operations` lists direct operation grants. `extraActions` lists extra native actions enabled
   on top of other grants, for example to resolve Subject links on private memos. A tool can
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
  the grant. An `action` array names the operation followed by the native actions this input
  requires. A presence filter consults Library records, copies and reading sessions.
  Ordered shelves and FULL assignments by label need Library and progress reads.
  Looking up label names by Subject or reading shelf totals needs only Library access.
  Ordering by personal score also needs `rating:vote`, which personal grants exclude.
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
  approval, reviewed rule change, watch selection or active task. `acceptsPairing` indicates
  which channels support a personal session. An assigned [continuity](continuity.md) task
  follows its own shelf or collection read. A [watch](watch.md) needs the reads for its
  selected change or monitor. A [Read next change](../../packages/client/src/agent/rules.ts)
  requires the corresponding preview reads and a Collection write. A [delegated publisher](../../packages/client/src/agent/publishing.ts)
  needs the author's current grant to a separate account.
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
