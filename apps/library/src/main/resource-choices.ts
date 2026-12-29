import type { Launcher } from '@rezics/launcher-core';
import type { BindingLocation, BindingPage, LibraryChoice, LibraryChoiceQuery } from '@rezics/library-contract';
import { randomUUID } from 'node:crypto';

export type InstalledResources = Pick<
  Launcher,
  'listInstances' | 'installationIdentity' | 'listMinecraftWorlds' | 'catalogueSubjectUrl'
> & {
  creativeTools: Pick<Launcher['creativeTools'], 'list'>;
};

export async function installedIdentity(core: InstalledResources, location: BindingLocation) {
  if ('path' in location) return false;
  const { instanceId } = location;
  if (location.kind === 'tool') {
    return (await core.creativeTools.list()).find((tool) => tool.id === instanceId)?.revision ?? false;
  }
  return core.installationIdentity(
    instanceId,
    location.kind !== 'game',
    location.kind === 'world' ? location.world : undefined,
  );
}

type Snapshot = {
  query: string;
  expiresAt: number;
  items: LibraryChoice[];
  positions: Map<string, number>;
};

async function installedChoices(
  core: InstalledResources,
  { kind, instanceId }: LibraryChoiceQuery,
): Promise<LibraryChoice[]> {
  if (kind === 'world') {
    if (!instanceId) throw new Error('Choose a Minecraft instance first.');
    const worlds = await core.listMinecraftWorlds(instanceId);
    return worlds.map(({ id: world, name }) => ({
      name,
      detail: instanceId,
      location: { kind, instanceId, world },
    }));
  }
  if (kind === 'tool') {
    const tools = await core.creativeTools.list();
    return tools.map(({ id, name }) => ({ name, detail: id, location: { kind, instanceId: id } }));
  }
  const instances = await core.listInstances();
  return instances
    .filter((instance) => kind === 'game' || instance.kind === 'minecraft')
    .map(({ id, name, kind: source, minecraft }) => ({
      name,
      detail: [minecraft ? 'Minecraft ' + minecraft.version : source, id].join(' · '),
      location: { kind, instanceId: id },
    }));
}

/** Capture the launcher's active profile once per chooser. Recheck the exact installation on binding and use. */
export function resourceChoices(core: InstalledResources, assertCurrent: () => void) {
  const snapshots = new Set<Snapshot>();
  return async (query: LibraryChoiceQuery): Promise<BindingPage<LibraryChoice>> => {
    assertCurrent();
    const term = query.query?.trim().toLowerCase() ?? '';
    const key = JSON.stringify([query.kind, query.instanceId, term]);
    const { cursor } = query;
    let snapshot: Snapshot;
    let offset = 0;
    if (cursor !== undefined) {
      const next = [...snapshots].find((item) => item.positions.has(cursor));
      if (!next || next.query !== key || next.expiresAt <= Date.now())
        throw new Error('The device choices expired. Start this search again.');
      snapshot = next;
      offset = next.positions.get(cursor)!;
    } else {
      const all = await installedChoices(core, query);
      assertCurrent();
      const items = term
        ? all.filter((item) => item.name.toLowerCase().includes(term) || item.detail?.toLowerCase().includes(term))
        : all;
      snapshot = { items, positions: new Map(), expiresAt: Date.now() + 120_000, query: key };
    }
    const items = snapshot.items.slice(offset, offset + 24);
    offset += items.length;
    if (offset >= snapshot.items.length) return { items, next: null };
    // Keep one item array per open search. Reusing a page must not advance a second reader.
    if (!snapshots.has(snapshot)) {
      if (snapshots.size >= 4) snapshots.delete(snapshots.values().next().value!);
      snapshots.add(snapshot);
    }
    for (const [id, position] of snapshot.positions) if (position === offset) return { items, next: id };
    if (snapshot.positions.size >= 32) snapshot.positions.delete(snapshot.positions.keys().next().value!);
    const next = randomUUID();
    snapshot.positions.set(next, offset);
    return { items, next };
  };
}
