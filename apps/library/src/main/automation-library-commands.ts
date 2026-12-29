import { resourceKinds, targetKinds } from '@rezics/library-contract';
import type { RegisteredAutomationHandler } from './automation-types';

const id = { type: 'string', format: 'uuid' };
const text = { type: 'string', minLength: 1 };
const name = { ...text, maxLength: 160 };
const query = { ...text, maxLength: 120 };
const scope = { ...text, description: 'local, personal or organization:<UUID>' };
const revision = { type: 'integer', minimum: 1 };
const kind = { enum: resourceKinds };
const cursor = { ...id, description: 'The previous next handle for this exact operation.' };
const location = { ...id, description: 'Location handle from pick, choices or discover. Keep the same offer.' };

function object(properties: Record<string, unknown>, required = Object.keys(properties)) {
  return { type: 'object', properties, required, additionalProperties: false };
}

const ref = {
  oneOf: [
    object({ scope, resourceId: id, targetId: id, revision }, ['scope', 'resourceId']),
    { ...text, description: 'A shared Library link.' },
  ],
};
const target = object(
  {
    id,
    name,
    kind: { enum: targetKinds },
    repositoryId: id,
    relativePath: text,
    url: { ...text, format: 'uri' },
  },
  ['id', 'name', 'kind'],
);
const draft = object(
  {
    kind,
    name,
    description: { type: 'string', maxLength: 2048 },
    tags: { type: 'array', maxItems: 32, items: { ...text, maxLength: 64 } },
    subjectId: id,
    targets: { type: 'array', maxItems: 64, items: target },
  },
  ['kind', 'name', 'targets'],
);
const listing = {
  scope,
  kind,
  repositoryId: { ...id, description: 'Show resources that use this repository in the same scope.' },
  cursor,
  limit: { type: 'integer', minimum: 1, maximum: 50 },
};
const selection = {
  ref,
  bindingId: id,
  branch: { ...text, maxLength: 512 },
  commit: { ...text, pattern: '^(?:[0-9a-fA-F]{40}|[0-9a-fA-F]{64})$' },
};
const existing = { ref, id, revision };
const edits = {
  type: 'array',
  minItems: 1,
  maxItems: 32,
  items: {
    oneOf: [
      object({ action: { const: 'bind' }, ref, location, preferred: { type: 'boolean' } }, [
        'action',
        'ref',
        'location',
      ]),
      object({ action: { const: 'replace' }, ...existing, location }),
      object({ action: { enum: ['remove', 'prefer'] }, ...existing }),
    ],
  },
};

function operation(description: string, properties: Record<string, unknown>, required?: string[]) {
  return { description, ...object(properties, required) };
}

// Only these schemas cross stdio. The trusted CLI accepts physical locations in place of handles.
const operations = {
  offer: operation(
    'Ask the desktop to share searchable summaries and binding status for ten minutes. Limit to one resourceId when known. Replaces the previous offer.',
    { scope, resourceId: id },
    ['scope'],
  ),
  end: operation('Withdraw this offer and its pending handles.', {}),
  teams: operation(
    'Request review of one page of team names and scopes. Requires an unrestricted personal offer. Request a new team offer before using a scope.',
    { cursor },
    [],
  ),
  ids: operation('Allocate up to 66 new resource, target or command IDs. No write.', {
    count: { type: 'integer', minimum: 1, maximum: 66 },
  }),
  list: operation('Page through resource summaries in one offered scope. Continue while next is present.', listing, [
    'scope',
  ]),
  find: operation(
    'Search the offered scope by name, description, tag or target name. Continue even after empty pages.',
    { ...listing, query },
    ['scope', 'query'],
  ),
  read: operation('Read one approved definition and its pinned link. A stale revision needs a fresh selection.', {
    ref,
  }),
  write: operation(
    'Request review of a full definition. Revision zero creates. A null draft retires. Replay uncertain writes with identical input and commandId.',
    {
      scope,
      id,
      commandId: id,
      expectedRevision: { type: 'integer', minimum: 0 },
      draft: { oneOf: [draft, { type: 'null' }] },
    },
  ),
  pick: operation('Ask the user to select a folder or file. Only a picked folder can be a discovery root.', {
    kind: { enum: ['folder', 'file'] },
  }),
  choices: operation(
    'Review local installations or worlds. For worlds, supply the minecraft location handle as instanceId.',
    {
      kind: { enum: ['game', 'tool', 'minecraft', 'world'] },
      instanceId: id,
      query,
      cursor,
    },
    ['kind'],
  ),
  identify: operation(
    'Find all authorized references for an offered location in one scope. Follow next and check incomplete.',
    { scope, location, cursor },
    ['scope', 'location'],
  ),
  discover: operation(
    'Find candidates under a picked root. A recognized object can move. An address match means another object replaced it. Call library_match before proposing edits. Follow next and check incomplete.',
    { ref, root: location, cursor },
    ['ref', 'root'],
  ),
  match: operation(
    'Check an offered location for one target. Select linked or inherited by bindingId. Review moved, replaced or changed with rebind. Use plan for new. Inspect bindings for multiple.',
    { ref, location },
  ),
  bindings: operation(
    'List device associations. Pass an offered location to mark matching ready choices. Edit using each returned ref.',
    { ref, location, cursor },
    ['ref'],
  ),
  resolve: operation(
    'Resolve one target without opening it. Pass a selected bindingId from bindings for an exact choice.',
    selection,
    ['ref'],
  ),
  plan: operation(
    'Prepare ordered device edits for review. Use the exact target ref and binding revision. No file changes.',
    { edits },
  ),
  unlink: operation('Plan removal of this binding only. Files stay in place. Follow with apply.', existing),
  rebind: operation('Plan a replacement at the reviewed binding revision. Follow with apply.', {
    ...existing,
    location,
  }),
  inspect: operation('Read the current plan, ordered outcomes and retry state after a lost reply.', { planId: id }),
  apply: operation(
    'Apply this plan after desktop approval. Inspect each outcome. Replays return the recorded result.',
    { planId: id },
  ),
  retry: operation('Retry failed edits only, with fresh approval. Replan stale edits from current bindings.', {
    planId: id,
  }),
  open: operation(
    'Ask the desktop to open a revalidated file, folder or page. Games and tools return inspect for a separate Launcher decision.',
    selection,
    ['ref'],
  ),
  page: operation(
    'Request desktop review of the linked Catalogue Subject or repository page. No local checkout is required.',
    { ref, source: { enum: ['catalogue', 'repository'] } },
  ),
};

export type LibraryOperation = keyof typeof operations;
export function validLibraryArguments(key: LibraryOperation, args: Record<string, unknown>) {
  const { properties, required } = operations[key];
  return (
    required.every((field) => Object.hasOwn(args, field)) &&
    Object.keys(args).every((field) => Object.hasOwn(properties, field))
  );
}

type Direct = Exclude<LibraryOperation, 'offer' | 'end' | 'pick'>;
type Command = `library-${Direct}` | `agent-library-${LibraryOperation}`;
const keys = Object.keys(operations) as LibraryOperation[];

const directDescriptions = {
  teams: 'List one page of team names and scopes with separate account consent. Continue with cursor.',
  ids: 'Allocate count new IDs for resources, targets and commands. No write.',
  list: 'List a page by scope with optional kind, repositoryId, limit and cursor.',
  find: 'Search a scope by query with optional kind, repositoryId, limit and cursor. Follow next through empty pages.',
  read: 'Read a resource by ref object or shared link. Returns the definition and pinned link.',
  write:
    'Save a LibraryWrite. Use expectedRevision 0 to create, draft null to retire, and the same commandId for replay.',
  choices: 'List available installations or worlds by kind with optional query and cursor. Worlds require instanceId.',
  identify: 'Find all references for a physical location in one scope. Continue with cursor.',
  discover: 'Discover candidates for ref under an absolute folder root. Follow next and check incomplete.',
  match: 'Check ref at one physical location. Returns the previous association and revision for an explicit repair.',
  bindings: 'List private bindings for ref. Pass location to mark matches. Follow next with cursor.',
  resolve: 'Resolve ref with optional bindingId, branch and commit. Returns a private location when ready.',
  plan: 'Prepare up to 32 binding edits with physical locations. Review the result before applying.',
  unlink: 'Plan removal by ref, id and binding revision. Applying leaves files in place.',
  rebind: 'Plan replacement by ref, id, binding revision and location. Review before applying.',
  inspect: 'Read the stored plan and outcomes by planId before deciding whether to retry.',
  apply: 'Apply one reviewed planId. Replays return its recorded outcomes.',
  retry: 'Retry unfinished changes by planId against the originally reviewed identities.',
  open: 'Request desktop review of ref and optional bindingId, branch and commit. Games and tools return inspect.',
  page: 'Open the reviewed catalogue or repository page for ref. Specify source as catalogue or repository.',
} satisfies Record<Direct, string>;

export const libraryTools = keys.map((key) => {
  const { description, required, properties } = operations[key];
  const inputSchema =
    key === 'offer' ? object(properties, required) : object({ offerId: id, ...properties }, ['offerId', ...required]);
  return {
    command: `agent-library-${key}` as const,
    tool: { name: `library_${key}`, description, inputSchema },
  };
});

function entry(key: LibraryOperation, agent: boolean): RegisteredAutomationHandler {
  const running =
    agent ||
    [
      'discover',
      'match',
      'identify',
      'bindings',
      'plan',
      'unlink',
      'rebind',
      'apply',
      'inspect',
      'retry',
      'open',
      'page',
      'choices',
      'teams',
    ].includes(key);
  const description = agent ? operations[key].description : directDescriptions[key as Direct];
  return {
    input: 'json',
    description,
    ...(running && { runningHost: true }),
    run(_core, argument, signal, { library }) {
      return library(key, agent, argument, signal);
    },
  };
}

export const libraryCommands = Object.fromEntries(
  keys.flatMap((key) => {
    const commands = [[`agent-library-${key}`, entry(key, true)]];
    if (key !== 'offer' && key !== 'end' && key !== 'pick') commands.push([`library-${key}`, entry(key, false)]);
    return commands;
  }),
) as Record<Command, RegisteredAutomationHandler>;
