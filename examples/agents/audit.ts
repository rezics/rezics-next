import { readdir } from 'node:fs/promises';
import { agentTopics, rezicsAgent } from '@rezics/client/agent';
import manifest from '../../apps/web/public/agents/index.json';

type Topic = (typeof agentTopics)[number];
type Profile = 'guest' | 'account';
type Policy = { access: string; operations: string[] };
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
  'Offline host declarations against contracts/openapi.json. Exact host approvals are absent. Installation and authorization are unknown.';
const registered = new Set<string>(agentTopics);
// Continuity selects its operation by opening an active assignment. Never open or invent a task for reporting.
const offlineTopics = agentTopics.filter((topic: string) => topic !== 'continuity');
const byName = (a: string, b: string) => a.localeCompare(b, 'en');
const sorted = (values: Iterable<string>) => [...new Set(values)].sort(byName);
const offline = async (): Promise<never> => {
  throw new Error('The offline audit cannot request credentials, guides or network data.');
};

// Inspect only dispatcher metadata. No CLI environment, approved selection or persisted checkpoint is loaded.
async function describe(topics: readonly Topic[], profile: Profile) {
  const account = profile === 'account';
  const options = {
    origin: 'https://kernel.invalid',
    topics,
    guides: manifest.skills.map((entry) => ({ ...entry, read: offline })),
    fetch: offline as typeof fetch,
    ...(account && {
      accountId: '00000000-0000-7000-8000-000000000001',
      token: offline,
      access: 'publish' as const,
      allowDiscard: true,
      allowLibraryExport: topics.some((topic) => topic === 'library'),
    }),
  };
  const host = rezicsAgent(options);
  const tools = new Map<string, Policy>();
  for (const { name, access } of host.permissions) {
    const descriptor = (await host.call('rezics_capabilities', { tool: name })) as { operations?: string[] };
    tools.set(name, { access, operations: sorted(descriptor.operations ?? []) });
  }
  return tools;
}

async function registry() {
  const tools = new Map<string, Tool>();
  const shared = new Set<string>();
  const selections = new Map<string, Record<Profile, string[]>>();
  for (const profile of ['guest', 'account'] as const) {
    const common = await describe([], profile);
    const combined = await describe(offlineTopics, profile);
    const add = (name: string, policy: Policy) => {
      const tool: Tool = tools.get(name) ?? { name, profiles: {} };
      const previous = tool.profiles[profile];
      if (previous && previous.access !== policy.access) throw new Error('Ambiguous host access for ' + name);
      tool.profiles[profile] = {
        access: policy.access,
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
      const names: Record<Profile, string[]> = selections.get(topic) ?? { guest: [], account: [] };
      names[profile] = sorted([...entries.keys()].filter((name) => !common.has(name)));
      selections.set(topic, names);
      for (const [name, policy] of entries) add(name, policy);
    }
    // Some workflows need more than one enabled topic, for example a Subject query with Library facts.
    for (const [name, policy] of combined) add(name, policy);
  }
  const single = new Set([...selections.values()].flatMap(({ guest, account }) => [...guest, ...account]));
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

async function audit() {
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
  const summary = {
    topics: registered.size,
    sampledTopics: selections.size,
    topicsWithSkill: topics.filter((row) => row.registered && row.skill === 'matched').length,
    tools: tools.length,
    localTools: local.length,
    nonlocalToolsWithoutLinks: withoutLinks.length,
    operations: operations.length,
    linked,
    unlinked: operations.length - linked,
    unknownIds: unknown.length,
  };
  return { scope, summary, topics, tools, shared, combinedOnly, local, withoutLinks, operations, families, unknown };
}

type Report = Awaited<ReturnType<typeof audit>>;

function overview(report: Report) {
  const { scope, summary, topics, families, unknown, withoutLinks } = report;
  console.log(scope);
  console.log(JSON.stringify(summary, null, 2));
  console.log('\nTopic\tSkill\tGuest\tAccount\tSkipped');
  for (const row of topics)
    console.log([row.topic, row.skill, row.guest?.length ?? '-', row.account?.length ?? '-', row.skipped ?? ''].join('\t'));
  console.log('\nShared tools', report.shared.join(', '));
  if (report.combinedOnly.length) console.log('Combined topics only', report.combinedOnly.join(', '));
  console.log('\nFamilies with unlinked operations (unlinked / declared)');
  for (const row of families) if (row.unlinked.length) console.log(row.family, row.unlinked.length, '/', row.count);
  if (withoutLinks.length) console.log('\nNonlocal tools without links\n' + withoutLinks.join('\n'));
  if (unknown.length) console.log('\nLinks outside the contract\n' + JSON.stringify(unknown, null, 2));
  console.log('\nUse --json for all rows or --topic, --tool, --operation or --family with an exact name.');
}

function select(report: Report, flag: string, name: string) {
  if (flag === '--topic') return report.topics.find((row) => row.topic === name);
  if (flag === '--tool') return report.tools.find((row) => row.name === name);
  if (flag === '--family') return report.families.find((row) => row.family === name);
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
      console.error('Expected --json or one exact --topic, --tool, --operation or --family name.');
      process.exitCode = 1;
    }
  }
}
