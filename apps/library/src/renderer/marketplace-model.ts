import {
  loaderRoots,
  extensionActivation,
  type ExtensionManifest,
  type WorkbenchExtension,
  type WorkbenchState,
} from '@rezics/launcher-contract';

export const categories = [
  'All',
  'Library',
  'Games',
  'Servers',
  'Mod loaders',
  'Commands',
  'Views',
  'Surfaces',
  'Resources',
  'Favorites',
  'Blocked',
] as const;
export type MarketplaceFilter = { query: string; category: (typeof categories)[number] };
export const allExtensions: MarketplaceFilter = { query: '', category: 'All' };

export function extensionStatus(extension: WorkbenchExtension, safeMode: boolean) {
  if (extension.revocation) return 'Revoked';
  return { disabled: 'Disabled', paused: 'Paused', blocked: 'Blocked', enabled: 'Enabled' }[
    extensionActivation(extension, safeMode)
  ];
}

// Derive the runtime from the validated provider. Changing languages does not grant new permissions.
export function extensionProviders({ id, contributes }: ExtensionManifest) {
  const commands = (contributes.commands ?? []).map((item) => ({ ...item, kind: 'Command' }));
  const loaders = (contributes.loaders ?? []).flatMap((item) =>
    item.strategy === 'script' ? [{ ...item, kind: 'Mod loader' }] : [],
  );
  return [...commands, ...loaders].map((item) => ({
    target: id + '/' + item.id,
    title: item.title,
    kind: item.kind,
    game: item.game ?? 'Library',
    runtime: typeof item.script === 'string' ? 'JavaScript' : 'WebAssembly',
  }));
}

export function describeExtension(manifest: ExtensionManifest) {
  const { games, libraries, loaders, commands, views, surfaces, resources, servers } = manifest.contributes;
  const kinds: string[] = [];
  if (libraries || games?.some((game) => game.collection) || views?.some((view) => view.location === 'library'))
    kinds.push('Library');
  if (games) kinds.push('Games');
  if (servers) kinds.push('Servers');
  if (loaders) kinds.push('Mod loaders');
  if (commands) kinds.push('Commands');
  if (views) kinds.push('Views');
  if (surfaces) kinds.push('Surfaces');
  if (resources) kinds.push('Resources');

  const targets = new Set<string>();
  for (const entry of [
    ...(loaders ?? []),
    ...(commands ?? []),
    ...(views ?? []),
    ...(surfaces ?? []),
    ...(resources ?? []),
  ])
    if (entry.game) targets.add(entry.game);

  const terms = [
    manifest.name,
    manifest.id,
    manifest.description,
    manifest.version,
    ...kinds,
    ...targets,
    ...extensionProviders(manifest).map(({ runtime }) =>
      runtime === 'WebAssembly' ? 'WebAssembly wasm' : 'JavaScript',
    ),
    ...(manifest.dependencies?.flatMap(({ id, version, github }) => [id, version, github]) ?? []),
    ...Object.values(manifest.contributes).flatMap((entries) => entries.flatMap((entry) => [entry.title, entry.id])),
    ...(servers?.flatMap(({ address, gameTitle, gameId, region, version }) => [
      address,
      gameTitle,
      gameId,
      region,
      version,
    ]) ?? []),
    ...(games?.flatMap((game) => [
      game.executable,
      game.collection ? 'collection' : '',
      ...(game.evidence ?? []),
      ...(game.saveDirectories ?? []),
    ]) ?? []),
    ...(loaders?.flatMap(loaderRoots).flatMap((root) => [root.directory, ...root.extensions]) ?? []),
    ...(resources?.flatMap((item) => [item.modId, item.folder, '.' + item.format, 'models']) ?? []),
    ...(views?.map((view) => view.location) ?? []),
    ...(surfaces?.flatMap((surface) => [
      surface.mode,
      surface.slot,
      ...surface.blocks.flatMap((block) => (block.kind === 'widget' ? [block.id] : [])),
    ]) ?? []),
  ];
  return { kinds, targets: [...targets], terms };
}

export function matchesExtension(
  filter: MarketplaceFilter,
  manifest: ExtensionManifest,
  favorites: string[],
  installed?: WorkbenchExtension,
) {
  const { kinds, terms } = describeExtension(manifest);
  const { category } = filter;
  if (category === 'Blocked') {
    if (!installed?.enabled || !installed.dependencyPlan?.blocked) return false;
  } else if (category === 'Favorites') {
    if (!favorites.includes(manifest.id)) return false;
  } else if (category !== 'All' && !kinds.includes(category)) return false;
  const source = installed?.source;
  if (source?.kind === 'github') terms.push('github', source.repository, source.asset, source.tag);
  else terms.push(source ? 'local file' : 'included example');
  if (source?.kind === 'github' && source.catalogue) terms.push('rezics', source.catalogue.publisher);
  const text = terms.join(' ').toLowerCase();
  return filter.query
    .trim()
    .toLowerCase()
    .split(/\s+/u)
    .every((word) => text.includes(word));
}

export function missingTargets(manifest: ExtensionManifest, state: WorkbenchState) {
  const available = new Set<string>();
  function addGames(owner: ExtensionManifest) {
    for (const game of owner.contributes.games ?? []) available.add(owner.id + '/' + game.id);
  }
  addGames(manifest);
  for (const extension of state.extensions)
    if (extension.enabled && !extension.dependencyPlan?.blocked && extension.manifest.id !== manifest.id)
      addGames(extension.manifest);
  return describeExtension(manifest).targets.filter((target) => target.includes('/') && !available.has(target));
}
