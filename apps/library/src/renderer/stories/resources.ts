import {
  matchesLibraryQuery,
  type BindingLocation,
  type BindingView,
  type LibraryDesktopApi,
  type LibraryRef,
  type LibraryResource,
} from '@rezics/library-contract';
import type { ResourceBridge } from '../../shared/resource-api';

function id(n: number) {
  return '018943aa-abcd-7abc-9abc-' + String(n).padStart(12, '0');
}

export const project: LibraryRef = { scope: 'local', resourceId: id(1) };
export const worlds = [
  { id: 'ridge', name: 'North Ridge' },
  { id: 'marsh', name: 'Salt Marsh' },
];

const examples: LibraryResource[] = [
  {
    id: project.resourceId,
    revision: 1,
    kind: 'project',
    name: 'REZICS Next',
    description: 'Web client and services',
    targets: [
      { id: id(2), kind: 'folder', name: 'Web' },
      { id: id(3), kind: 'folder', name: 'Kernel' },
    ],
  },
  {
    id: id(4),
    revision: 1,
    kind: 'game',
    name: 'River Valley',
    targets: [
      { id: id(5), kind: 'minecraft', name: 'Friends server' },
      { id: id(6), kind: 'world', name: 'Salt Marsh' },
    ],
  },
];

function local(scope: string) {
  if (scope !== 'local') throw new Error('This canvas only contains local resources.');
}

function binding(ref: LibraryRef): BindingView | undefined {
  local(ref.scope);
  const instanceId = 'game-river';
  const location: BindingLocation | undefined =
    ref.resourceId === id(4) && ref.targetId === id(6)
      ? { kind: 'world', instanceId, world: 'marsh' }
      : ref.resourceId === id(4) && ref.targetId === id(5)
        ? { kind: 'minecraft', instanceId }
        : ref.resourceId === id(1) && ref.targetId === id(2)
          ? { kind: 'folder', path: '/home/olivia/rezics/apps/web' }
          : undefined;
  if (location) {
    const key = location.kind === 'world' ? 7 : location.kind === 'minecraft' ? 8 : 9;
    return { id: id(key), ref, location, preferred: true, status: 'ready', revision: 1 };
  }
}

// This canvas owns an isolated, local Library. Inspecting an installation only navigates within the renderer.
export function resourceFixture(populated = false): ResourceBridge {
  const records = new Map((populated ? examples : []).map((resource) => [resource.id, resource]));
  const commands: Partial<LibraryDesktopApi> = {
    async teams() {
      return { items: [], next: null };
    },
    async find(query) {
      local(query.scope);
      const offset = Number(query.cursor ?? 0);
      const rows = Array.from(records.values()).filter((row) => matchesLibraryQuery(row, query));
      const items = rows.slice(offset, offset + (query.limit ?? 24));
      return { items, next: offset + items.length < rows.length ? String(offset + items.length) : null };
    },
    async shelf(query) {
      const page =
        'resourceId' in query
          ? { items: [...records.values()].filter((item) => item.id === query.resourceId), next: null }
          : await commands.find!(query);
      return {
        next: page.next,
        items: page.items.map((item) => {
          if (item.targets.length > 1)
            return {
              item,
              preview: {
                status: 'targets' as const,
                linked: item.targets
                  .filter((target) => binding({ scope: query.scope, resourceId: item.id, targetId: target.id }))
                  .map((target) => target.id),
              },
            };
          const target = item.targets[0];
          if (!target || target.kind === 'link' || target.kind === 'roblox') return { item };
          const link = binding({ scope: query.scope, resourceId: item.id, targetId: target.id });
          return {
            item,
            preview: link
              ? { status: 'linked' as const, bindingId: link.id, location: link.location }
              : { status: 'unbound' as const },
          };
        }),
      };
    },
    async get(scope, resourceId) {
      local(scope);
      return records.get(resourceId) ?? null;
    },
    async save({ scope, id, draft, expectedRevision }) {
      local(scope);
      if ((records.get(id)?.revision ?? 0) !== expectedRevision) throw new Error('Review the latest version.');
      const revision = expectedRevision + 1;
      if (draft) records.set(id, { id, revision, ...draft });
      else records.delete(id);
      return { id, revision };
    },
    async list(ref) {
      const item = binding(ref);
      return { items: item ? [item] : [], next: null };
    },
    async resolve({ ref }) {
      const item = binding(ref);
      return item ? { status: 'ready', location: item.location, binding: item } : { status: 'unbound' };
    },
    async open({ ref }) {
      const item = binding(ref);
      return item && 'instanceId' in item.location
        ? { status: 'inspect', location: item.location }
        : { status: 'cancelled' };
    },
    async pick() {
      return null;
    },
  };
  return bridgeFor(commands);
}

export function bridgeFor(commands: Partial<LibraryDesktopApi>): ResourceBridge {
  return {
    async resourceCall(_, command, args) {
      const action = commands[command];
      if (!action) throw new Error('This action requires the desktop host.');
      return structuredClone(await Reflect.apply(action, commands, args));
    },
  };
}
