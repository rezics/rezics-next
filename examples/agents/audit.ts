import { readdir } from 'node:fs/promises';
import { agentTopics, rezicsAgent } from '@rezics/client/agent';
import { personalAgentStarts } from '@rezics/client/agent-starts';
import { PERSONAL_AGENT_CLIENT_ID, PERSONAL_AGENT_SCOPES, personalAgentAllows } from '@rezics/client/personal-agent';
import manifest from '../../apps/web/public/agents/index.json';
import { operationGrant, toolPairing, type Scopes } from './audit-pairing.ts';

type Topic = (typeof agentTopics)[number];
type Profile = 'guest' | 'account' | 'paired';
type Policy = { access: string; operations: string[]; readOnly: boolean };
type Tool = { name: string; profiles: Partial<Record<Profile, Policy>> };
type Family = { family: string; count: number; unlinked: string[] };
type Definition = {
  operationId: string;
  'x-action'?: string;
  'x-exposure'?: string;
  'x-required-actions'?: string[];
  'x-required-exposures'?: string[];
  'x-requires-mount'?: string;
};

const scope =
  'Offline host declarations and personal grant eligibility. No requests, exact approvals, installed features or live permissions verified.';
const registered = new Set<string>(agentTopics);
// Continuity selects its operation by opening an active assignment. Never open or invent a task for reporting.
const offlineTopics = agentTopics.filter((topic: string) => topic !== 'continuity');
const byName = (a: string, b: string) => a.localeCompare(b, 'en');
const sorted = (values: Iterable<string>) => [...new Set(values)].sort(byName);
const offline = async (): Promise<never> => {
  throw new Error('The offline audit cannot request credentials, guides or network data.');
};

const accountId = '00000000-0000-7000-8000-000000000001';
const origin = 'https://kernel.invalid';

function build(topics: readonly Topic[], profile: Profile | 'start', scopes: Scopes = PERSONAL_AGENT_SCOPES) {
  const common = {
    topics,
    guides: manifest.skills.map((entry) => ({ ...entry, read: offline })),
  };
  const elevated = { access: 'publish' as const, allowDiscard: true };
  if (profile === 'paired' || profile === 'start')
    return rezicsAgent({
      ...common,
      // Approval discovery can see changes. A fresh read-only connection cannot.
      ...(profile === 'start' ? { access: 'read' as const } : { ...elevated, host: { authorize: () => false } }),
      personalSession: {
        origin,
        accountId,
        clientId: PERSONAL_AGENT_CLIENT_ID,
        sessionId: 'offline',
        expiresAt: Number.MAX_SAFE_INTEGER,
        scopes,
        isActive: () => true,
        allows: (id) => personalAgentAllows(scopes, id),
        fetch: offline as typeof fetch,
      },
    });
  return rezicsAgent({
    ...common,
    origin,
    fetch: offline as typeof fetch,
    ...(profile === 'account' && {
      ...elevated,
      host: { authorize: () => false },
      accountId,
      token: offline,
      allowLibraryExport: topics.some((topic) => topic === 'library'),
    }),
  });
}

// Inspect only dispatcher metadata. No CLI environment, approved selection or persisted checkpoint is loaded.
async function describe(topics: readonly Topic[], profile: Profile) {
  const host = build(topics, profile);
  const tools = new Map<string, Policy>();
  for (const { name, access } of host.permissions) {
    const descriptor = (await host.call('rezics_capabilities', { tool: name })) as {
      operations?: string[];
      annotations: { readOnlyHint: boolean };
    };
    tools.set(name, {
      access,
      operations: sorted(descriptor.operations ?? []),
      readOnly: descriptor.annotations.readOnlyHint,
    });
  }
  return tools;
}

async function registry() {
  const tools = new Map<string, Tool>();
  const shared = new Set<string>();
  const selections = new Map<string, Record<Profile, string[]>>();
  for (const profile of ['guest', 'account', 'paired'] as const) {
    const common = await describe([], profile);
    const combined = await describe(offlineTopics, profile);
    const add = (name: string, policy: Policy) => {
      const tool: Tool = tools.get(name) ?? { name, profiles: {} };
      const previous = tool.profiles[profile];
      if (previous && (previous.access !== policy.access || previous.readOnly !== policy.readOnly))
        throw new Error('Ambiguous host access for ' + name);
      tool.profiles[profile] = {
        access: policy.access,
        readOnly: policy.readOnly,
        operations: sorted([...(previous?.operations ?? []), ...policy.operations]),
      };
      tools.set(name, tool);
    };
    for (const [name, policy] of common) {
      shared.add(name);
      add(name, policy);
    }
    for (const topic of offlineTopics) {
      const entries = await describe([topic], profile);
      const names: Record<Profile, string[]> = selections.get(topic) ?? { guest: [], account: [], paired: [] };
      names[profile] = sorted([...entries.keys()].filter((name) => !common.has(name)));
      selections.set(topic, names);
      for (const [name, policy] of entries) add(name, policy);
    }
    // Some workflows need more than one enabled topic, for example a Subject query with Library facts.
    for (const [name, policy] of combined) add(name, policy);
  }
  const single = new Set([...selections.values()].flatMap((row) => Object.values(row).flat()));
  const names = sorted(tools.keys());
  return {
    tools: names.map((name) => tools.get(name)!),
    shared: sorted(shared),
    combinedOnly: names.filter((name) => !single.has(name) && !shared.has(name)),
    selections,
  };
}

async function topicRows(selections: Map<string, Record<Profile, string[]>>) {
  const directory = new URL('../../apps/web/public/agents/skills/', import.meta.url);
  const folders = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('rezics-'))
    .map((entry) => entry.name.slice('rezics-'.length));
  const topics = sorted([...registered, ...manifest.skills.map((skill) => skill.topic), ...folders]);
  return Promise.all(
    topics.map(async (topic) => {
      const name = 'rezics-' + topic;
      const indexed = manifest.skills.filter((entry) => entry.topic === topic);
      const href = '/agents/skills/' + name + '/SKILL.md';
      const canonical = indexed.length === 1 && indexed[0]?.name === name && indexed[0]?.href === href;
      // Only open files within enumerated skill folders. Manifest values are never paths to follow.
      const file = folders.includes(topic) ? Bun.file(new URL(name + '/SKILL.md', directory)) : undefined;
      const source = file && (await file.exists()) ? await file.text() : undefined;
      let skill = 'matched';
      if (!indexed.length) skill = 'unindexed';
      else if (!canonical) skill = 'invalid-index';
      else if (source === undefined) skill = 'missing';
      else if (/^---\r?\nname:\s*(\S+)/.exec(source)?.[1] !== name) skill = 'wrong-name';
      return {
        topic,
        registered: registered.has(topic),
        skipped: registered.has(topic) && !selections.has(topic) ? 'Requires an active host assignment' : undefined,
        skill,
        file: source === undefined ? null : href,
        ...selections.get(topic),
      };
    }),
  );
}

// These paths have independent owner selections. Keep them outside sampled host and link counts.
const separateHosts = [
  { tools: ['publishing_scope', 'discussion_publish'], channel: 'Delegated publisher', acceptsPairing: false },
  { tools: ['opening_apply'], channel: 'Reviewed opening selection', acceptsPairing: false },
  { tools: ['discussion_publish_own', 'club_apply'], channel: 'Reviewed community selection', acceptsPairing: false },
  {
    tools: ['rating_vote_edit', 'rating_vote_clear'],
    channel: 'Account host with one approved change to an existing shared vote',
    acceptsPairing: false,
  },
  { tools: ['rule_apply'], channel: 'Exact Read next selection and session', acceptsPairing: true },
  {
    tools: ['continuity_status', 'continuity_outcomes', 'continuity_step', 'continuity_propose', 'continuity_pause'],
    channel: 'Current owner-assigned task and local checkpoint',
    acceptsPairing: true,
  },
  { tools: ['watch_digest'], channel: 'Watch host with current owner-selected sources', acceptsPairing: true },
  {
    tools: ['reader_sync_status', 'reader_sync_preview', 'reader_sync_step', 'reader_sync_retry'],
    channel: 'Reader sync host with an approved device, edition and reading session',
    acceptsPairing: true,
  },
  {
    tools: ['collection_review_status', 'collection_review_step', 'collection_review_propose'],
    channel: 'Personal Collection review with a fixed request and private checkpoint',
    acceptsPairing: true,
  },
];

function pairedPreview() {
  const selected = new Map<string, Set<string>>();
  return (name: string, scopes: Scopes) => {
    const key = scopes.join(' ');
    let names = selected.get(key);
    if (!names) {
      // Every valid pairing has at least one scope, including catalogue-only discovery.
      const host = build(offlineTopics, 'paired', scopes.length ? scopes : PERSONAL_AGENT_SCOPES);
      names = new Set(host.permissions.map((entry) => entry.name));
      selected.set(key, names);
    }
    return names.has(name);
  };
}

export async function audit() {
  const { tools, selections, shared, combinedOnly } = await registry();
  const topics = await topicRows(selections);
  const links = new Map<string, string[]>();
  const local: string[] = [];
  const withoutLinks: string[] = [];
  for (const tool of tools) {
    const policies = Object.values(tool.profiles);
    const operations = sorted(policies.flatMap((policy) => policy.operations));
    if (policies.every((policy) => policy.access === 'local')) local.push(tool.name);
    else if (!operations.length) withoutLinks.push(tool.name);
    for (const id of operations) links.set(id, [...(links.get(id) ?? []), tool.name]);
  }
  const contract: { paths: Record<string, Record<string, Definition>> } = await Bun.file(
    new URL('../../contracts/openapi.json', import.meta.url),
  ).json();
  const ids = new Set<string>();
  const operations = [];
  const grants = new Map<string, ReturnType<typeof operationGrant>>();
  const groups = new Map<string, Family>();
  for (const [path, methods] of Object.entries(contract.paths)) {
    for (const [method, definition] of Object.entries(methods)) {
      if (!/^(get|post|put|patch|delete|head|options|trace)$/.test(method)) continue;
      const { operationId } = definition;
      if (!operationId || ids.has(operationId)) throw new Error('Missing or duplicate operation ID at ' + path);
      ids.add(operationId);
      const family = operationId.split('.', 1)[0]!;
      const group: Family = groups.get(family) ?? { family, count: 0, unlinked: [] };
      group.count++;
      const names = links.get(operationId) ?? [];
      if (!names.length) group.unlinked.push(operationId);
      groups.set(family, group);
      const grant = operationGrant({
        operationId,
        action: definition['x-action'],
        requiredActions: definition['x-required-actions'],
      });
      grants.set(operationId, grant);
      operations.push({
        operationId,
        method: method.toUpperCase(),
        path,
        action: definition['x-action'],
        exposure: definition['x-exposure'],
        requiredActions: definition['x-required-actions'],
        requiredExposures: definition['x-required-exposures'],
        mount: definition['x-requires-mount'],
        tools: names,
        pairing: grant,
      });
    }
  }
  operations.sort((a, b) => byName(a.operationId, b.operationId));
  const families = sorted(groups.keys()).map((key) => {
    const { family, count, unlinked } = groups.get(key)!;
    return { family, count, linked: count - unlinked.length, unlinked: unlinked.sort(byName) };
  });
  const unknown = sorted(links.keys())
    .filter((id) => !ids.has(id))
    .map((operationId) => ({ operationId, tools: links.get(operationId)! }));
  const linked = operations.filter((op) => op.tools.length).length;
  const visible = pairedPreview();
  const rows = tools.map(({ name, profiles }) => {
    const links = sorted(Object.values(profiles).flatMap((profile) => profile.operations));
    const pairing = local.includes(name)
      ? { status: 'local', paths: [] }
      : !links.length
        ? { status: 'review', paths: [] }
        : toolPairing(name, links, grants, (scopes) => visible(name, scopes), profiles.paired?.operations);
    return { name, profiles, pairing };
  });
  const pairedLinks = new Map<string, Set<string>>();
  for (const { name, pairing } of rows) {
    for (const path of pairing.paths) {
      if (!path.scopes) continue;
      for (const id of path.operations) {
        const callers = pairedLinks.get(id) ?? new Set();
        callers.add(name);
        pairedLinks.set(id, callers);
      }
    }
  }
  const reverse = operations.map((op) => ({ ...op, pairedTools: sorted(pairedLinks.get(op.operationId) ?? []) }));
  const supported = reverse.filter((op) => op.pairing && !op.pairing.missing);
  const unavailable = rows.filter((row) => row.pairing.status === 'unavailable');
  const pairing = {
    eligible: rows.filter(({ pairing }) => pairing.status === 'eligible').map(({ name }) => name),
    partial: rows.filter(({ pairing }) => pairing.status === 'partial').map(({ name }) => name),
    unavailable: unavailable.map(({ name }) => name),
    manualOnly: unavailable.filter((row) => !row.profiles.guest && row.profiles.account).map((row) => row.name),
    guestWithoutPairing: unavailable.filter((row) => row.profiles.guest).map((row) => row.name),
    review: rows.filter(({ pairing }) => pairing.status === 'review').map(({ name }) => name),
    unlinked: supported.filter((op) => !op.pairedTools.length).map((op) => op.operationId),
    actionMismatch: reverse.filter((op) => op.pairing?.missing).map((op) => op.operationId),
  };
  const scopes = PERSONAL_AGENT_SCOPES.map((scope) => ({
    scope,
    paths: rows.flatMap(({ name, pairing }) =>
      pairing.paths.flatMap((path) =>
        path.scopes?.includes(scope) ? [{ name, selection: path.selection, scopes: path.scopes }] : [],
      ),
    ),
    operations: supported.filter((op) => op.pairing?.scopes.includes(scope)).map((op) => op.operationId),
    extraActions: supported.flatMap(({ operationId, pairing }) =>
      !pairing || pairing.scopes.includes(scope)
        ? []
        : (pairing.extraActions ?? []).flatMap((entry) =>
            entry.scopes.includes(scope) ? [{ operationId, ...entry }] : [],
          ),
    ),
  }));
  const starts = personalAgentStarts.map(({ command, ...start }) => {
    const host = build(['api', start.topic], 'start', start.scopes);
    const privateTools = sorted(
      host.permissions.filter((entry) => entry.access === 'private').map((entry) => entry.name),
    );
    const tool = rows.find((row) => row.name === start.tool);
    const paths =
      tool?.pairing.paths.filter((path) => path.scopes?.length === 1 && path.scopes[0] === start.scopes[0]) ?? [];
    const ready = privateTools.includes(start.tool) && tool?.profiles.paired?.readOnly && paths.length > 0;
    return {
      ...start,
      command: ready ? command : null,
      paths,
      privateTools,
      grantOperations: supported
        .filter(({ operationId }) => personalAgentAllows(start.scopes, operationId))
        .map(({ operationId }) => operationId),
      beforeConnecting: 'Install the host and set REZICS_AGENT_SESSION in a private directory. Check the grant.',
      beforeSharing: 'Limit inputs with an owner policy or review each call. This offline preview opens no connection.',
    };
  });
  const summary = {
    topics: registered.size,
    sampledTopics: selections.size,
    topicsWithSkill: topics.filter((row) => row.registered && row.skill === 'matched').length,
    tools: tools.length,
    localTools: local.length,
    pairing: {
      eligible: pairing.eligible.length,
      partial: pairing.partial.length,
      unavailable: pairing.unavailable.length,
      manualOnly: pairing.manualOnly.length,
      guestWithoutPairing: pairing.guestWithoutPairing.length,
      review: pairing.review.length,
      operations: supported.length,
      unlinked: pairing.unlinked.length,
      actionMismatch: pairing.actionMismatch.length,
    },
    nonlocalToolsWithoutLinks: withoutLinks.length,
    operations: operations.length,
    linked,
    unlinked: operations.length - linked,
    unknownIds: unknown.length,
  };
  return {
    scope,
    summary,
    topics,
    tools: rows,
    shared,
    combinedOnly,
    local,
    withoutLinks,
    operations: reverse,
    families,
    unknown,
    pairing,
    scopes,
    starts,
    separateHosts,
  };
}

type Report = Awaited<ReturnType<typeof audit>>;

function overview(report: Report) {
  const { scope, summary, topics, families, unknown, withoutLinks } = report;
  console.log(scope);
  console.log(JSON.stringify(summary, null, 2));
  console.log('\nTopic\tSkill\tGuest\tAccount\tPaired preview\tSkipped');
  for (const row of topics)
    console.log(
      [
        row.topic,
        row.skill,
        row.guest?.length ?? '-',
        row.account?.length ?? '-',
        row.paired?.length ?? '-',
        row.skipped ?? '',
      ].join('\t'),
    );
  console.log('\nOnly some paths eligible for pairing', report.pairing.partial.join(', '));
  console.log('\nManual account host only', report.pairing.manualOnly.join(', '));
  console.log('\nGuest path available outside pairing', report.pairing.guestWithoutPairing.join(', '));
  if (report.pairing.review.length) console.log('\nReview pairing paths', report.pairing.review.join(', '));
  if (report.pairing.actionMismatch.length)
    console.log('\nReview native actions', report.pairing.actionMismatch.join(', '));
  console.log('\nShared tools', report.shared.join(', '));
  if (report.combinedOnly.length) console.log('Combined topics only', report.combinedOnly.join(', '));
  console.log('\nFamilies with unlinked operations (unlinked / declared)');
  for (const row of families) if (row.unlinked.length) console.log(row.family, row.unlinked.length, '/', row.count);
  if (withoutLinks.length) console.log('\nNonlocal tools without links\n' + withoutLinks.join('\n'));
  if (unknown.length) console.log('\nLinks outside the contract\n' + JSON.stringify(unknown, null, 2));
  console.log('\nRead-only starts include ' + report.starts.map((start) => start.id).join(', ') + '.');
  console.log('Use --json or one exact --start, --topic, --tool, --operation, --scope or --family name.');
}

function select(report: Report, flag: string, name: string) {
  if (flag === '--start') return report.starts.find((row) => row.id === name);
  if (flag === '--topic') return report.topics.find((row) => row.topic === name);
  if (flag === '--tool')
    return (
      report.tools.find((row) => row.name === name) ?? report.separateHosts.find((row) => row.tools.includes(name))
    );
  if (flag === '--family') return report.families.find((row) => row.family === name);
  if (flag === '--scope') return report.scopes.find((row) => row.scope === name);
  if (flag === '--operation') return report.operations.find((row) => row.operationId === name);
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const [flag, name] = args;
  const report = await audit();
  if (!args.length) overview(report);
  else if (flag === '--json' && args.length === 1) console.log(JSON.stringify(report));
  else {
    const match = args.length === 2 && flag && name && select(report, flag, name);
    if (match) console.log(JSON.stringify(match, null, 2));
    else {
      console.error('Expected --json or one exact --start, --topic, --tool, --operation, --scope or --family name.');
      process.exitCode = 1;
    }
  }
}
