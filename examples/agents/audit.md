# Inspect agent tools offline

From a trusted checkout with the Bun workspace installed, run the [audit](audit.ts).
It reads the [client dispatcher](../../packages/client/src/agent/index.ts), the
[skill index](../../apps/web/public/agents/index.json), local skill files and the
[checked-in OpenAPI contract](../../contracts/openapi.json). It requires no server or credentials.

```sh
bun examples/agents/audit.ts
bun examples/agents/audit.ts --topic reading
bun examples/agents/audit.ts --tool reading_choices
bun examples/agents/audit.ts --operation progress_session.list
bun examples/agents/audit.ts --family conversation
bun examples/agents/audit.ts --json | jq '.unknown, .withoutLinks'
```

The default report shows totals, skill matches, tool counts and families with unlinked
operations. Exact lookups return one JSON row. A missing lookup exits with a nonzero status.
Use `--json` for one complete JSON document. For example, inspect the tools declaring an
account preference read and the actions each operation requires.

```sh
bun examples/agents/audit.ts --json |
  jq '.operations[] | select(.action == "account:read" and (.tools | index("feed_configuration_save")))'
```

## Read the results

- `topics` joins registered topics, indexed guides and skill directories. A matched skill
  has one canonical manifest entry and a file with the corresponding front matter name.
  A guide can describe work in another host. A matching file says nothing about execution.
- `guest` and `account` list named tools for each sampled topic in isolation. A `skipped`
  reason replaces those lists when a registered topic needs an active assignment.
  `shared` lists tools available with an empty topic selection. `combinedOnly` lists
  additional tools observed when all sampled topics are selected together.
  Totals count unique names across those hosts.
- `tools` records each name's access level and operation links per profile, combining links
  across topic selections. A link describes a possible call. For example, a public reading
  plan uses no account history. A signed-in reader can explicitly choose a private source.
  A multi-step command can also read its target before writing and confirm it afterward.
- `operations` contains the reverse lookup with method, path, declared action, exposure,
  any extra requirements and matching tool names. `families` groups operation IDs by the
  text before their first dot. Each `unlinked` list contains contract IDs without an
  observed tool link. SDK calls, specialized hosts and workflows requiring approval may
  still support them. This count cannot measure product completeness.
- `local` names tools that operate entirely in the host. `withoutLinks` names nonlocal
  tools with no operation links in either profile. `unknown` pairs a tool's referenced ID
  with its callers when the ID is absent from the checked-in contract. Review the source
  and any optional mount before deciding whether to correct a link or update the contract.

## What the host supplies

The audit asks only `rezics_capabilities` for descriptions. Both profiles use an invalid
network destination and reject any attempt to fetch. The account profile supplies a
placeholder account with a token provider that always refuses, publish-level host policy,
discard enabled and Library export enabled for the Library topic. The audit never opens
the operator's profile or reads CLI settings. Continuity chooses its operation from a
current owner-assigned task. The report counts its registration and guide separately
and skips tool discovery for that topic. Starting a task would read the selected source.

No author delegation, opening decision, rule or community approval is supplied. Tools
requiring those choices can be absent even with an installed guide. In particular, a host
without a selected publishing grant offers neither `publishing_scope` nor `discussion_publish`.
Review the [publishing path](../../packages/client/src/agent/publishing.ts) separately.
The [reader sync host](reader-sync.ts) and operator commands also have their own entry points.

For an actual account, use the [configured host](README.md#configure-access-in-the-host)
and inspect its current `rezics_capabilities`. Where supported, use `rezics_operations`
or `rezics_operation` for the current viewer's installed route metadata. Only the server can
authorize an actual call against the selected resource and current grant.
