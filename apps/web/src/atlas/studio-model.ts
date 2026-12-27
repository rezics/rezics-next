import {
  atlasDefinitionBytes,
  atlasPeriod,
  unreachableAtlasItem,
  isAtlasDefinition,
  type AtlasBinding,
  type AtlasCommand,
  type AtlasDefinition,
  type AtlasDetail,
  type AtlasDraft,
  type AtlasEvent,
  type AtlasSheet,
  type AtlasReference,
  type AtlasSource,
  type AtlasWindow,
} from '@rezics/document/atlas';

export const maxDate = 1_000_000_000;
export const sheetLimit = 64;
export const eventLimit = 256;
export const targetPattern = /^[a-zA-Z0-9_-]{1,64}$/;

export type StudioOrigin = {
  view?: AtlasReference | undefined;
  atlas: AtlasDetail | null;
  copy: boolean;
  realmId: string | undefined;
  source: AtlasSource | undefined;
};

// A changed parent, date or branch can move a marker outside the incoming reading window.
export function studioDestination(
  definition: AtlasDefinition,
  active: { sheet?: string | undefined; marker?: string | undefined; event?: string | undefined },
  entry?: AtlasReference,
): Omit<AtlasReference, 'id'> {
  const { sheets, branches, initial, start, end } = definition;
  const index = new Map(sheets.map((sheet) => [sheet.key, sheet]));
  const sheet = active.sheet && index.get(active.sheet);
  if (!sheet) return {};
  // A scene is a place and a date. Keep the editor's event key out of the link, even for simultaneous events.
  const event = definition.events.find((item) => item.key === active.event && item.sheet === sheet.key);
  const marker = event ? event.marker : active.marker;
  const period = atlasPeriod(index, sheet, marker);
  if (!period) return {};
  const branch =
    event?.branch ?? period.branch ?? (entry?.branch && branches.includes(entry.branch) ? entry.branch : undefined);
  const at = Math.min(
    end,
    period.until,
    event?.until ?? end,
    Math.max(start, period.from, event?.from ?? start, event?.at ?? entry?.at ?? initial),
  );
  return {
    sheet: sheet.key,
    at,
    ...(branch ? { branch } : {}),
    ...(marker ? { marker } : {}),
    ...(!event && entry?.sheet === sheet.key && entry.layers && marker === entry.marker
      ? { layers: entry.layers }
      : {}),
  };
}

// Never spread a map response into an authored sheet, even when it includes a valid locator.
function locator({ postId, revisionId, occurrenceId }: AtlasSource): AtlasSource {
  return { postId, revisionId, occurrenceId };
}

export function newSheet(source: AtlasSource, key: string = crypto.randomUUID()): AtlasSheet {
  return { key, title: '', source: locator(source), bindings: [] };
}

export function startDraft({ atlas, source }: StudioOrigin, calendar: string): AtlasDraft {
  if (atlas) {
    const { title, description, subjectIds, definition } = atlas;
    return { title, description, subjectIds, definition };
  }
  return {
    title: '',
    description: '',
    subjectIds: [],
    definition: {
      format: 1,
      calendar,
      start: 1,
      end: 30,
      initial: 1,
      branches: [],
      sheets: source ? [newSheet(source, 'first')] : [],
      events: [],
    },
  };
}

export function draftCommand({ atlas, copy, realmId }: StudioOrigin, draft: AtlasDraft): AtlasCommand {
  if (atlas && !copy) return { action: 'edit', id: atlas.id, version: atlas.version, draft };
  const home = atlas ? atlas.realmId : realmId;
  return {
    action: 'create',
    draft,
    ...(home ? { realmId: home } : {}),
    ...(atlas ? { source: { id: atlas.id, revision: atlas.revision } } : {}),
  };
}

export function changeOptional<T extends object, K extends keyof T>(row: T, key: K, value: T[K] | undefined): T {
  const next = { ...row };
  if (value === undefined || value === '') delete next[key];
  else next[key] = value;
  return next;
}

export function updateBinding(sheet: AtlasSheet, next: AtlasBinding) {
  const bindings = sheet.bindings.filter(({ marker }) => marker !== next.marker);
  if (Object.keys(next).length > 1) bindings.push(next);
  return { ...sheet, bindings };
}

export function moveSheet(sheets: AtlasSheet[], index: number, offset: -1 | 1) {
  const target = index + offset;
  const a = sheets[index];
  const b = sheets[target];
  if (!a || !b || (target === 0 && a.parent) || (index === 0 && b.parent)) return sheets;
  const ordered = [...sheets];
  ordered[index] = b;
  ordered[target] = a;
  return ordered;
}

// Include the deepest descendant when moving a whole subtree to a different floor.
export function parentChoices(sheets: AtlasSheet[], current: AtlasSheet): AtlasSheet[] {
  if (sheets[0] === current) return [];
  const parents = new Map(sheets.map(({ key, parent }) => [key, parent]));
  const depth = (sheet: AtlasSheet) => {
    let level = 1;
    let key: string | undefined = sheet.key;
    while (key && key !== current.key && level <= 8 && parents.get(key)) {
      key = parents.get(key);
      level++;
    }
    return { descendant: key === current.key, level };
  };
  const levels = sheets.map(depth);
  const height = Math.max(1, ...levels.filter((x) => x.descendant).map((x) => x.level));
  return sheets.filter((_, i) => !levels[i]!.descendant && levels[i]!.level + height <= 8);
}

export function removeSheet(definition: AtlasDefinition, removed: AtlasSheet): AtlasDefinition {
  const sheets = definition.sheets
    .filter((sheet) => sheet.key !== removed.key)
    .map((item) => {
      const sheet = item.parent === removed.key ? changeOptional(item, 'parent', removed.parent) : item;
      const bindings = sheet.bindings.flatMap((binding) => {
        if (binding.to !== removed.key) return [binding];
        const next = changeOptional(binding, 'to', undefined);
        return Object.keys(next).length > 1 ? [next] : [];
      });
      return { ...sheet, bindings };
    });
  // A child may precede its parent in the independent reading order.
  const root = sheets.findIndex((sheet) => !sheet.parent);
  if (root > 0) sheets.unshift(...sheets.splice(root, 1));
  return { ...definition, sheets, events: definition.events.filter((event) => event.sheet !== removed.key) };
}

export function sameSource(a: AtlasSource, b: AtlasSource) {
  return a.postId === b.postId && a.revisionId === b.revisionId && a.occurrenceId === b.occurrenceId;
}

// A marker key and its default progress are local to the drawing. Replacing a drawing must not
// silently reattach either to a different location that happens to have the same key.
export function replaceSource(
  definition: AtlasDefinition,
  old: AtlasSheet,
  source: AtlasSource,
  key: string,
): AtlasDefinition {
  if (sameSource(old.source, source)) return definition;
  const sheets = definition.sheets.map((sheet) => {
    if (sheet.key === old.key) return { ...sheet, ...newSheet(source, key), title: sheet.title };
    return {
      ...sheet,
      ...(sheet.parent === old.key ? { parent: key } : {}),
      bindings: sheet.bindings.map((binding) => (binding.to === old.key ? { ...binding, to: key } : binding)),
    };
  });
  const events = definition.events.map((event) =>
    event.sheet === old.key ? changeOptional({ ...event, sheet: key }, 'marker', undefined) : event,
  );
  return { ...definition, sheets, events };
}

export function branchTaken(branches: string[], editing: string | null, name: string) {
  const normalized = name.trim().normalize();
  return branches.some((branch) => branch !== editing && branch.trim().normalize() === normalized);
}

export function renameBranch(definition: AtlasDefinition, old: string, name: string): AtlasDefinition {
  const rename = <T extends AtlasWindow>(item: T): T => (item.branch === old ? { ...item, branch: name } : item);
  return {
    ...definition,
    branches: definition.branches.map((branch) => (branch === old ? name : branch)),
    sheets: definition.sheets.map((sheet) => ({ ...rename(sheet), bindings: sheet.bindings.map(rename) })),
    events: definition.events.map(rename),
  };
}

export function usedBranches({ sheets, events }: AtlasDefinition) {
  return new Set([
    ...sheets.flatMap((sheet) => [sheet.branch, ...sheet.bindings.map((binding) => binding.branch)]),
    ...events.map((event) => event.branch),
  ]);
}

// Join the chosen marker's existing group. When linking two independent markers, mint their first shared key.
export function shareMarkers(
  sheets: AtlasSheet[],
  active: { sheet: string; marker: string },
  other: { sheet: string; marker: string },
  create: () => string = () => crypto.randomUUID(),
) {
  const from = sheets.find((item) => item.key === active.sheet);
  const to = sheets.find((item) => item.key === other.sheet);
  if (!from || !to || (from === to && active.marker === other.marker)) return sheets;
  const first = from.bindings.find((item) => item.marker === active.marker);
  const second = to.bindings.find((item) => item.marker === other.marker);
  if (first?.target && first.target === second?.target) return sheets;
  const target = second?.target ?? first?.target ?? create();
  return sheets.map((sheet) => {
    let next = sheet;
    if (sheet === from && first?.target !== target)
      next = updateBinding(next, { ...first, marker: active.marker, target });
    if (sheet === to && second?.target !== target)
      next = updateBinding(next, { ...second, marker: other.marker, target });
    return next;
  });
}

export function newEvent(
  sheet: AtlasSheet,
  initial: number,
  marker?: string,
  sheets: AtlasSheet[] = [sheet],
): AtlasEvent {
  const period = atlasPeriod(new Map(sheets.map((part) => [part.key, part])), sheet, marker);
  const { from, until, branch } = period ?? { from: -maxDate, until: maxDate, branch: undefined };
  return {
    key: crypto.randomUUID(),
    sheet: sheet.key,
    title: '',
    at: Math.max(from, Math.min(until, initial)),
    ...(marker ? { marker } : {}),
    ...(branch ? { branch } : {}),
  };
}

export type StudioIssue = {
  reason:
    | 'title'
    | 'empty'
    | 'calendar'
    | 'sheet'
    | 'event'
    | 'window'
    | 'chapter'
    | 'target'
    | 'size'
    | 'invalid'
    | 'unreachable';
  sheet?: string;
  event?: string;
  marker?: string;
};

export function dateInRange(date: number, first = -maxDate, last = maxDate) {
  return Number.isInteger(date) && first <= date && date <= last;
}

function windowProblem(definition: AtlasDefinition, item: AtlasWindow): StudioIssue['reason'] | null {
  const { from = definition.start, until = definition.end, chapter } = item;
  if (!dateInRange(from, definition.start, definition.end) || !dateInRange(until, from, definition.end))
    return 'window';
  if (chapter !== undefined && !dateInRange(chapter, 1, 1_000_000)) return 'chapter';
  return null;
}

function cleanWindow<T extends AtlasWindow>(item: T): T {
  const clean = { ...item };
  if (item.choice?.trim()) clean.choice = item.choice.trim();
  else delete clean.choice;
  return clean;
}

function cleanSheet(sheet: AtlasSheet): AtlasSheet {
  const bindings = sheet.bindings.flatMap((binding) => {
    const clean = changeOptional(cleanWindow(binding), 'target', binding.target?.trim());
    return Object.keys(clean).length > 1 ? [clean] : [];
  });
  return { ...changeOptional(cleanWindow(sheet), 'floor', sheet.floor?.trim()), title: sheet.title.trim(), bindings };
}

// Keep partial input in the working draft. Preview and save always use the same checked snapshot.
export function prepareDraft(input: AtlasDraft): { draft: AtlasDraft } | { issue: StudioIssue } {
  const title = input.title.trim();
  if (!title || [...title].length > 100 || !title.isWellFormed() || title.includes('\0'))
    return { issue: { reason: 'title' } };
  if (
    [...input.description].length > 2000 ||
    !input.description.isWellFormed() ||
    input.description.includes('\0') ||
    input.subjectIds.length > 16 ||
    new Set(input.subjectIds).size !== input.subjectIds.length
  )
    return { issue: { reason: 'invalid' } };
  const { start, end, initial, sheets, events } = input.definition;
  if (!sheets.length) return { issue: { reason: 'empty' } };
  const calendar = input.definition.calendar.trim();
  if (!calendar || !dateInRange(start) || !dateInRange(end, start) || !dateInRange(initial, start, end)) {
    return { issue: { reason: 'calendar' } };
  }
  for (const sheet of sheets) {
    const reason = !sheet.title.trim() ? 'sheet' : windowProblem(input.definition, sheet);
    if (reason) return { issue: { reason, sheet: sheet.key } };
    for (const binding of sheet.bindings) {
      const target = binding.target?.trim();
      const reason = target && !targetPattern.test(target) ? 'target' : windowProblem(input.definition, binding);
      if (reason) return { issue: { reason, sheet: sheet.key, marker: binding.marker } };
    }
  }
  for (const event of events) {
    const reason =
      windowProblem(input.definition, event) ??
      (!event.title.trim() || (event.at !== null && !dateInRange(event.at, event.from ?? start, event.until ?? end))
        ? 'event'
        : null);
    if (reason) return { issue: { reason, sheet: event.sheet, event: event.key } };
  }
  const definition = {
    ...input.definition,
    calendar,
    sheets: sheets.map(cleanSheet),
    events: events.map((event) => ({
      ...changeOptional(cleanWindow(event), 'note', event.note?.trim()),
      title: event.title.trim(),
    })),
  };
  if (!isAtlasDefinition(definition)) {
    const unreachable = unreachableAtlasItem(definition);
    if (unreachable) return { issue: { reason: 'unreachable', ...unreachable } };
    const bytes = new TextEncoder().encode(JSON.stringify(definition)).byteLength;
    return { issue: { reason: bytes > atlasDefinitionBytes ? 'size' : 'invalid' } };
  }
  return { draft: { ...input, title, description: input.description.trim(), definition } };
}
