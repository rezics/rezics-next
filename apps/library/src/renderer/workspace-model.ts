import type { WorkspaceKey } from '@rezics/launcher-contract';

export const workspaceIcons = ['library', 'gamepad', 'briefcase', 'palette', 'book', 'music', 'code', 'star'] as const;
export const workspaceAccents = ['blue', 'teal', 'indigo', 'plum', 'amber', 'rose'] as const;
export const workspaceThemes = ['inherit', 'system', 'light', 'dark'] as const;
export const workspaceRules = ['all', 'games', 'tools', 'manual'] as const;

export type Workspace = {
  id: string;
  name: string;
  rule: (typeof workspaceRules)[number];
  icon: (typeof workspaceIcons)[number];
  accent: (typeof workspaceAccents)[number];
  theme: (typeof workspaceThemes)[number];
  layout: 'grid' | 'list';
  hidden: boolean;
  showExtensions: boolean;
  showRecent: boolean;
  included: WorkspaceKey[];
  excluded: WorkspaceKey[];
  pins: WorkspaceKey[];
  recent: WorkspaceKey[];
};

export type WorkspaceProfile = {
  all: Workspace[];
  current: string;
  startup: string | null;
};

export function newWorkspace(id: string): Workspace {
  return {
    id,
    name: '',
    rule: 'manual',
    icon: 'star',
    accent: 'plum',
    theme: 'inherit',
    layout: 'list',
    hidden: false,
    showExtensions: true,
    showRecent: true,
    included: [],
    excluded: [],
    pins: [],
    recent: [],
  };
}

const everything: Workspace = { ...newWorkspace('all'), name: 'All', rule: 'all', icon: 'library', accent: 'indigo' };
const defaults: WorkspaceProfile = {
  all: [
    everything,
    { ...newWorkspace('games'), name: 'Games', rule: 'games', icon: 'gamepad', accent: 'blue', layout: 'grid' },
    { ...newWorkspace('work'), name: 'Work', rule: 'tools', icon: 'briefcase', accent: 'teal', showExtensions: false },
  ],
  current: 'games',
  startup: null,
};

export function matchesRule(space: Workspace, key: WorkspaceKey) {
  return (
    space.rule === 'all' ||
    (space.rule === 'games' && key.startsWith('game:')) ||
    (space.rule === 'tools' && key.startsWith('tool:'))
  );
}

export function membershipOf(space: Workspace) {
  const included = new Set(space.included);
  const excluded = new Set(space.excluded);
  return (key: WorkspaceKey) => included.has(key) || (!excluded.has(key) && matchesRule(space, key));
}

// Store only exceptions to the current rule. Clearing an exception restores automatic membership.
export function withMembership(space: Workspace, keys: WorkspaceKey[], member: boolean): Workspace {
  if (space.id === 'all') return space;
  const included = new Set(space.included);
  const excluded = new Set(space.excluded);
  for (const key of keys) {
    included.delete(key);
    excluded.delete(key);
    if (member !== matchesRule(space, key)) (member ? included : excluded).add(key);
  }
  const next = { ...space, included: [...included], excluded: [...excluded] };
  const includes = membershipOf(next);
  return { ...next, pins: next.pins.filter(includes), recent: next.recent.filter(includes) };
}

export function rememberLaunch(space: Workspace, key: WorkspaceKey): Workspace {
  if (space.id === 'all' || space.rule === 'games' || !space.showRecent || !membershipOf(space)(key)) return space;
  return { ...space, recent: [key, ...space.recent.filter((item) => item !== key)].slice(0, 6) };
}

export function withPin(space: Workspace, key: WorkspaceKey, pinned: boolean): Workspace {
  if (pinned === space.pins.includes(key)) return space;
  if (!pinned) return { ...space, pins: space.pins.filter((item) => item !== key) };
  const next = membershipOf(space)(key) ? space : withMembership(space, [key], true);
  return { ...next, pins: [...space.pins, key] };
}

function itemKeys(value: unknown): WorkspaceKey[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.filter((key): key is WorkspaceKey => typeof key === 'string' && /^(game|tool):.+/.test(key))),
  ];
}

export function workspaceName(name: string) {
  return name.trim().normalize('NFKC').toLowerCase();
}

// A hidden or deleted target must never strand the player in an unreachable view.
export function visibleProfile(profile: WorkspaceProfile): WorkspaceProfile {
  const visible = (id: string) => profile.all.some((space) => space.id === id && !space.hidden);
  return {
    all: profile.all,
    current: visible(profile.current) ? profile.current : 'all',
    startup: profile.startup && !visible(profile.startup) ? 'all' : profile.startup,
  };
}

export function readProfile(value: unknown): WorkspaceProfile {
  if (!value || typeof value !== 'object' || !('all' in value) || !Array.isArray(value.all)) return defaults;
  const ids = new Set<string>();
  const fixedRow = value.all.find((space) => space?.id === 'all');
  const fixedName = (typeof fixedRow?.name === 'string' && fixedRow.name.trim()) || 'All';
  const names = new Set<string>([workspaceName(fixedName)]);
  const all: Workspace[] = [];
  for (const raw of value.all) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || ids.has(raw.id)) continue;
    const fixed = raw.id === 'all';
    const name = fixed ? fixedName : typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name || (!fixed && names.has(workspaceName(name)))) continue;
    ids.add(raw.id);
    names.add(workspaceName(name));
    const base = defaults.all.find((space) => space.id === raw.id) ?? newWorkspace(raw.id);
    const included = fixed ? [] : itemKeys(raw.included);
    const members = new Set(included);
    const space: Workspace = {
      id: raw.id,
      name,
      icon: workspaceIcons.find((icon) => icon === raw.icon) ?? base.icon,
      accent: workspaceAccents.find((accent) => accent === raw.accent) ?? base.accent,
      theme: workspaceThemes.find((theme) => theme === raw.theme) ?? base.theme,
      layout: raw.layout === 'list' || raw.layout === 'grid' ? raw.layout : base.layout,
      rule: fixed ? 'all' : (workspaceRules.find((rule) => rule === raw.rule) ?? base.rule),
      hidden: !fixed && raw.hidden === true,
      showExtensions: typeof raw.showExtensions === 'boolean' ? raw.showExtensions : base.showExtensions,
      showRecent: raw.showRecent !== false,
      included,
      excluded: fixed ? [] : itemKeys(raw.excluded).filter((key) => !members.has(key)),
      pins: [],
      recent: [],
    };
    const includes = membershipOf(space);
    space.pins = itemKeys(raw.pins).filter(includes);
    if (space.showRecent && !fixed) space.recent = itemKeys(raw.recent).filter(includes).slice(0, 6);
    all.push(space);
  }
  if (!all.length) return defaults;
  if (!ids.has('all')) all.unshift(everything);
  const startup = 'startup' in value && typeof value.startup === 'string' && value.startup ? value.startup : null;
  const last = 'current' in value && typeof value.current === 'string' ? value.current : defaults.current;
  return visibleProfile({ all, current: startup ?? last, startup });
}
