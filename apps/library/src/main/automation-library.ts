import { LibraryRequestError } from '@rezics/client';
import {
  isLibraryId,
  isLibraryQuery,
  isLibraryScope,
  isLibraryWrite,
  libraryLink,
  newLibraryId,
  type LibraryRef,
  type LibraryResource,
} from '@rezics/library-contract';
import { randomUUID } from 'node:crypto';
import type { ResourceLibrary } from './resource-library';
import { choiceQuery } from './resource-requests';
import { record } from './rpc-values';
import type { AutomationResult } from './automation-types';
import { LibraryAccess, LibraryRefusal, expired, invalid, type Offer } from './automation-library-access';
import { type LibraryOperation, validLibraryArguments } from './automation-library-commands';
import { LibraryPlans } from './automation-library-plans';

export type LibraryReview = {
  active(): boolean;
  onHide?(withdraw: () => void): () => void;
  pick(kind: 'file' | 'folder'): Promise<string | null>;
  approve(message: string, details: string, action: string): Promise<boolean>;
};

type Resources = Pick<ResourceLibrary, 'session'>;
export type LibraryCall = {
  session: ReturnType<Resources['session']>;
  access: LibraryAccess;
  check(): void;
  approve(message: string, effect: string, proposal: unknown, action: string): Promise<void>;
};

const cancelled = new LibraryRefusal('cancelled', 'Respect the desktop decision. Ask before proposing again.');
const unavailable = new LibraryRefusal('unavailable', 'Check access and refresh the selection in Library.');
const changed = new LibraryRefusal('changed', 'Read the current definition and bindings before choosing again.');

function summary({ id, kind, name, revision }: LibraryResource) {
  return { id, kind, name, revision };
}

async function current(call: LibraryCall, ref: LibraryRef) {
  const resource = await call.session.reader.get(ref.scope, ref.resourceId);
  call.check();
  if (!resource) throw new LibraryRefusal('missing', 'Check the destination and current access.');
  if (
    (ref.revision && ref.revision !== resource.revision) ||
    (ref.targetId && !resource.targets.some((target) => target.id === ref.targetId))
  )
    throw changed;
  return resource;
}

async function execute(
  call: LibraryCall,
  operation: LibraryOperation,
  args: Record<string, unknown>,
  plans: LibraryPlans,
): Promise<AutomationResult> {
  const { access, session, approve, check } = call;
  const { reader, bindings } = session;
  const agent = !!access.offer;
  switch (operation) {
    case 'teams': {
      if (access.offer && (access.offer.scope !== 'personal' || access.offer.resourceId)) throw invalid;
      if (!session.accountId) throw unavailable;
      const page = access.page(operation, args);
      async function readPage() {
        const { items, next } = await session.teams(page.cursor);
        return {
          items: items.map(({ id, displayName, handle }) => ({
            scope: `organization:${id}`,
            name: displayName ?? handle,
          })),
          next,
        };
      }
      const result = await readPage();
      if (!agent) return { value: result };
      await approve(
        'Share these teams with the assistant?',
        'Share the names and IDs on this page only. Access to a team’s resources needs a separate offer.',
        { teams: result.items },
        'Share this page',
      );
      const { items, next } = await readPage();
      if (JSON.stringify(items) !== JSON.stringify(result.items)) throw changed;
      return { value: { items, next: page.next(next) } };
    }
    case 'ids': {
      const { count } = args;
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 66) throw invalid;
      return { value: { ids: Array.from({ length: count }, () => newLibraryId()) } };
    }
    case 'list':
    case 'find': {
      const page = access.page(operation, args);
      const input = { ...args, ...(page.cursor && { cursor: page.cursor }) };
      if (!isLibraryQuery(input) || (operation === 'find' && !input.query)) throw invalid;
      access.scope(input.scope);
      const { items, next } = await reader.find(input);
      return { value: { items: items.map(summary), next: page.next(next) } };
    }
    case 'read': {
      const ref = access.ref(args.ref);
      const item = await current(call, ref);
      const pinned = { ...ref, revision: item.revision };
      await approve(
        'Share this definition with the assistant?',
        'This includes its notes, tags, destinations and project details.',
        { ref: pinned, item },
        'Share definition',
      );
      if (agent) await current(call, pinned);
      return { value: { item, ref: pinned, link: libraryLink(pinned) } };
    }
    case 'write': {
      if (!isLibraryWrite(args)) throw invalid;
      access.scope(args.scope, args.id);
      const retire = args.draft === null;
      const previous = agent && args.expectedRevision > 0 ? await reader.get(args.scope, args.id) : null;
      await approve(
        retire ? 'Retire this resource?' : 'Save this definition?',
        retire
          ? 'This permanently retires the resource ID. Local files stay in place.'
          : 'This saves the full definition in the selected scope. Organization members with access can read team resources.',
        { previous: previous && summary(previous), request: args },
        retire ? 'Retire resource' : 'Save definition',
      );
      check();
      try {
        const { id, revision } = await reader.save(args);
        return { value: { id, revision, commandId: args.commandId } };
      } catch (error) {
        if (error instanceof LibraryRequestError) {
          if (error.status === 409 || error.status === 412) throw changed;
          if (error.status === 400 || error.status === 422) throw invalid;
          if (error.status === 401 || error.status === 403) throw unavailable;
        }
        throw new LibraryRefusal(
          'write-unconfirmed',
          'Read by ID. Replay only identical input with the same commandId. Review conflicts before editing.',
        );
      }
    }
    case 'choices': {
      const { kind } = args;
      const { cursor, next } = access.page(operation, args);
      const instance = kind === 'world' && agent ? await access.location(args.instanceId) : undefined;
      if (instance && instance.kind !== 'minecraft') throw invalid;
      const query = { ...args, ...(instance && { instanceId: instance.instanceId }), ...(cursor && { cursor }) };
      if (!choiceQuery(query)) throw invalid;
      const choices = await session.choices(query);
      if (!agent) return { value: choices };
      await approve(
        'Share these local choices?',
        'The assistant receives the listed names and temporary selection handles.',
        { kind, names: choices.items.map((item) => item.name) },
        'Share names',
      );
      const items = await Promise.all(
        choices.items.map(async ({ name, location }) => ({
          name,
          kind: location.kind,
          location: await access.offerLocation(location),
        })),
      );
      return { value: { items, next: next(choices.next), incomplete: !!choices.incomplete } };
    }
    case 'identify': {
      const scope = access.scope(args.scope);
      const page = access.page(operation, args);
      const location = await access.location(args.location);
      check();
      const { items, next, incomplete } = await bindings.identify(scope, location, page.cursor);
      return { value: { items, next: page.next(next), incomplete: !!incomplete } };
    }
    case 'discover': {
      const ref = access.ref(args.ref);
      const page = access.page(operation, args);
      const root = await access.location(agent ? args.root : { kind: 'folder', path: args.root }, undefined, true);
      if (root.kind !== 'folder') throw invalid;
      check();
      const result = await bindings.discover(ref, root.path, page.cursor);
      if (!agent) return { value: result };
      check();
      await access.location(args.root, undefined, true);
      const items = await Promise.all(
        result.items.map(async ({ location, match, association }) => ({
          kind: location.kind,
          match,
          ...(association && { association }),
          location: await access.offerLocation(location, false, ref),
        })),
      );
      return { value: { items, next: page.next(result.next), incomplete: !!result.incomplete } };
    }
    case 'match': {
      const ref = access.ref(args.ref);
      const location = await access.location(args.location, ref);
      check();
      const result = await bindings.match(ref, location);
      check();
      if (agent) await access.location(args.location, ref);
      return { value: access.association(result, ref) };
    }
    case 'bindings': {
      const ref = access.ref(args.ref);
      const page = access.page(operation, args);
      const selected = args.location === undefined ? undefined : await access.location(args.location, ref);
      check();
      const { items, next, incomplete } = await bindings.list(ref, page.cursor);
      return {
        value: {
          items: items.map((view) => access.binding(view, ref, selected)),
          next: page.next(next),
          incomplete: !!incomplete,
        },
      };
    }
    case 'page': {
      const { source } = args;
      if (source !== 'catalogue' && source !== 'repository') throw invalid;
      const ref = access.ref(args.ref);
      const item = await current(call, ref);
      const pinned = { ...ref, revision: item.revision };
      const result = await session.page(pinned, source, check);
      return { value: { status: result.status, ref: pinned, source }, partial: result.status !== 'opened' };
    }
    case 'resolve':
    case 'open': {
      const { selection, expected } = access.selection(args);
      const item = await current(call, selection.ref);
      const ref = { ...selection.ref, revision: item.revision };
      const resolved = await bindings.resolve({ ...selection, ref });
      if (resolved.status !== 'ready')
        return { value: { status: resolved.status, ref }, partial: operation === 'open' };
      const { binding, location } = resolved;
      if (expected !== undefined && expected !== binding?.revision) throw changed;
      if (operation === 'resolve') {
        if (!agent) return { value: { ...resolved, ref } };
        return {
          value: {
            status: 'ready',
            ref,
            kind: location.kind,
            ...(binding && { binding: access.binding(binding, ref) }),
          },
        };
      }
      check();
      // The common open adapter owns native confirmation and the final authority and identity checks.
      const result = await session.open({ ...selection, ref, ...(binding && { bindingId: binding.id }) }, check);
      return {
        value: { ...(agent ? { status: result.status } : result), ref, kind: location.kind },
        partial: result.status !== 'opened' && result.status !== 'inspect',
      };
    }
    case 'plan':
      if (!Array.isArray(args.edits)) throw invalid;
      return plans.plan(call, args.edits);
    case 'unlink':
    case 'rebind':
      return plans.plan(call, [{ ...args, action: operation === 'unlink' ? 'remove' : 'replace' }]);
    case 'inspect':
    case 'retry':
    case 'apply':
      return plans.use(call, operation, args.planId);
    default:
      throw invalid;
  }
}

// The command registry supplies the caller class. A tool argument cannot promote a model to the direct host.
export function createLibraryAutomation(resources: Resources, review?: LibraryReview) {
  const plans = new LibraryPlans();
  let active: Offer | undefined;
  let stopWatching: (() => void) | undefined;
  let busy = false;

  function withdraw() {
    stopWatching?.();
    stopWatching = undefined;
    if (active) plans.forget(active.id);
    active = undefined;
  }

  async function invoke(
    operation: LibraryOperation,
    agent: boolean,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<AutomationResult> {
    const { offerId, ...args } = record(input);
    if (!validLibraryArguments(operation, args) || (offerId !== undefined && (!agent || operation === 'offer')))
      throw invalid;
    if (agent && !review?.active())
      throw new LibraryRefusal('desktop-required', 'Open the Library desktop for review.');
    const session = resources.session();
    plans.expire(session.epoch);
    if (active && (active.epoch !== session.epoch || active.expiresAt <= Date.now())) withdraw();
    const offer = agent && operation !== 'offer' ? active : undefined;
    if (agent && operation !== 'offer' && (!offer || offerId !== offer.id)) throw expired;
    function check() {
      signal?.throwIfAborted();
      if (resources.session().epoch !== session.epoch) throw changed;
      if (agent && (!review?.active() || (offer && (offer !== active || offer.expiresAt <= Date.now())))) throw expired;
    }

    async function approve(message: string, effect: string, proposal: unknown, action: string) {
      check();
      if (!agent) return;
      const groups = Array.isArray(proposal) ? proposal : [proposal];
      const details = groups
        .map((group) =>
          Object.entries(record(group))
            .filter(([, value]) => value != null)
            .map(([key, value]) => {
              const label = key.replace(/([A-Z])/gu, ' $1').toLowerCase();
              return label[0]!.toUpperCase() + label.slice(1) + '  ' + JSON.stringify(value);
            })
            .join('\n'),
        )
        .join('\n\n')
        .replace(/[\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu, (char) => '\\u' + char.charCodeAt(0).toString(16));
      const account = session.accountId ? 'Account ' + session.accountId : 'Offline profile';
      if (!(await review!.approve(message, [account, effect, details].join('\n\n'), action))) throw cancelled;
      check();
    }

    check();
    if (agent && operation === 'offer') {
      const { scope, resourceId } = args;
      if (!isLibraryScope(scope) || (resourceId !== undefined && !isLibraryId(resourceId))) throw invalid;
      if (scope !== 'local' && !session.accountId) throw unavailable;
      await approve(
        'Share Library access with the connected assistant?',
        (resourceId ? 'For this resource' : 'For all resources in this scope') +
          ', share searchable names, kinds, IDs, revisions and binding status for ten minutes. Searches can match notes and tags. Changes and full definitions need separate approval. This replaces the previous offer. Hide Library to withdraw.',
        args,
        'Share for 10 minutes',
      );
      // Check membership in the requested scope before issuing even a narrowly scoped handle.
      if (scope !== 'local') await session.reader.find({ scope, limit: 1 });
      check();
      withdraw();
      stopWatching = review?.onHide?.(withdraw);
      active = {
        id: randomUUID(),
        epoch: session.epoch,
        scope,
        ...(resourceId && { resourceId }),
        expiresAt: Date.now() + 600_000,
        items: new Map(),
      };
      return { value: { offerId: active.id, expiresAt: active.expiresAt, ...args } };
    }

    const access = new LibraryAccess(offer);
    if (offer && operation === 'end') {
      withdraw();
      return { value: { state: 'withdrawn' } };
    }
    if (offer && offer.scope !== 'local' && (operation === 'pick' || operation === 'choices' || operation === 'ids')) {
      await session.reader.find({ scope: offer.scope, limit: 1 });
      check();
    }
    if (offer && operation === 'pick') {
      const { kind } = args;
      if (kind !== 'folder' && kind !== 'file') throw invalid;
      const path = await review!.pick(kind);
      if (!path) throw cancelled;
      check();
      const location = await access.offerLocation({ kind, path }, true);
      await approve(
        'Offer this selection to the assistant?',
        'The assistant can find resources, propose a link and search inside this folder if you chose one. It sees temporary handles and match reasons such as a previously linked object or a similar name. File contents and paths stay private.',
        { scope: offer.scope, resourceId: offer.resourceId, path },
        'Offer selection',
      );
      return { value: { location, kind } };
    }
    const result = await execute({ session, access, check, approve }, operation, args, plans);
    check();
    return result;
  }

  return async (
    operation: LibraryOperation,
    agent: boolean,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<AutomationResult> => {
    const exclusive = agent && operation !== 'end';
    if (exclusive && busy)
      return { value: { state: 'busy', next: 'Finish the pending desktop request.' }, partial: true };
    if (exclusive) busy = true;
    try {
      return await invoke(operation, agent, input, signal);
    } catch (error) {
      // Never reflect private service errors, raw input, filesystem details or an account identifier.
      const { state, next } = error instanceof LibraryRefusal ? error : unavailable;
      return { value: { state, next }, partial: true };
    } finally {
      if (exclusive) busy = false;
    }
  };
}
