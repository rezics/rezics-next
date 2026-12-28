import { atlasIndex } from './reader-model';
import { planSheetChange, undoSheetChange } from './studio-sheet-change';
import { canRecheck, readerSettings } from './studio-compare-model';
import { subjectChronology } from './studio-chronology';
import { publicationChanges } from './publication-model';
import { expect, test } from 'bun:test';
import {
  atlasTarget,
  isAtlasDefinition,
  type AtlasDetail,
  type AtlasDraft,
  type AtlasSheet,
  type AtlasSource,
} from '@rezics/document/atlas';
import {
  shareMarkers,
  branchTaken,
  draftCommand,
  moveSheet,
  newEvent,
  newSheet,
  parentChoices,
  prepareDraft,
  renameBranch,
  startDraft,
  studioDestination,
  updateBinding,
  usedBranches,
  type StudioOrigin,
} from './studio-model';

const source: AtlasSource = {
  postId: '019323bb-1156-749d-a908-ef61b9afaa8a',
  revisionId: '019323bb-1156-749d-a908-ef61b9afaa8b',
  occurrenceId: 'section/1:quay',
};
const other = { ...source, revisionId: '019323bb-1156-749d-a908-ef61b9afaa8c' };
const origin: StudioOrigin = { atlas: null, realmId: undefined, copy: false, source };

function sheet(key: string, parent?: string): AtlasSheet {
  return { ...newSheet(source, key), title: key, ...(parent ? { parent } : {}) };
}

function journey(): AtlasDraft {
  const draft = startDraft(origin, '夜');
  const port = updateBinding(sheet('port'), { marker: 'door', target: 'station', to: 'hall', from: 0, branch: 'snow' });
  const hall = updateBinding(sheet('hall', 'port'), { marker: 'exit', target: 'station', to: 'port' });
  const attic = { ...sheet('attic', 'hall'), branch: 'snow', floor: '屋頂' };
  return {
    ...draft,
    title: '渡輪',
    definition: {
      ...draft.definition,
      start: -2,
      end: 9,
      initial: 0,
      branches: ['snow', 'sun'],
      sheets: [port, hall, attic],
      events: [
        { key: 'a', title: 'Dawn', sheet: 'port', at: 0 },
        { key: 'b', title: 'Dusk', sheet: 'hall', marker: 'exit', branch: 'snow', at: 3, choice: 'ride', chapter: 4 },
      ],
    },
  };
}

test('preview and save follow the selected event without carrying an unrelated marker, event key or revealed layer', () => {
  const { definition } = journey();
  const entry = { id: source.postId, sheet: 'hall', at: 9, marker: 'stairs', layers: ['secret'], branch: 'sun' };
  expect(studioDestination(definition, { sheet: 'hall', event: 'b', marker: 'stairs' }, entry)).toEqual({
    sheet: 'hall',
    marker: 'exit',
    at: 3,
    branch: 'snow',
  });
  expect(studioDestination(definition, { sheet: 'port', event: 'a', marker: 'door' }, entry)).toEqual({
    sheet: 'port',
    at: 0,
    branch: 'sun',
  });
  const undated = { ...definition, events: [{ ...definition.events[1]!, at: null, until: 2 }] };
  expect(studioDestination(undated, { sheet: 'hall', event: 'b' }, entry)).toEqual({
    sheet: 'hall',
    marker: 'exit',
    at: 2,
    branch: 'snow',
  });
});

test('a shared entrance and its alias conflict only with distinct places on a compatible route', () => {
  const { definition } = journey();
  const sighting = { title: 'A disputed account', subjectId: source.postId, at: 0 };
  definition.events = [
    { ...sighting, key: 'entrance', sheet: 'port', marker: 'door' },
    { ...sighting, key: 'alias', sheet: 'hall', marker: 'exit', branch: 'snow' },
    { ...sighting, key: 'other', sheet: 'attic', marker: 'exit' },
    { ...sighting, key: 'alternate', sheet: 'port', marker: 'exit', branch: 'sun' },
    { ...sighting, key: 'unknown', sheet: 'hall', marker: 'steps', at: null, from: 0, until: 0 },
    { ...sighting, key: 'general', sheet: 'hall' },
    { ...sighting, key: 'namesake', at: -1, sheet: 'port', marker: 'quay', subjectId: source.revisionId },
  ];
  const rows = subjectChronology(definition, source.postId);
  // The earlier namesake still occupies the first position on the port sheet.
  expect(rows.map((row) => row.number)).toEqual([2, 1, 1, 3, 2, 3]);
  expect(rows.map((row) => [row.event.key, row.peers().map((peer) => peer.event.key)])).toEqual([
    ['entrance', ['other']],
    ['alias', ['other']],
    ['other', ['entrance', 'alias']],
    ['alternate', []],
    ['general', []],
    ['unknown', []],
  ]);
});

test('release review follows authored changes by key even when titles stay the same', () => {
  const prior = journey();
  const next = structuredClone(prior);
  next.definition.events[1]!.note = 'Published with the atlas';
  delete next.definition.events[1]!.choice;
  next.definition.sheets[0]!.bindings[0]!.target = 'new';
  next.definition.sheets[1]!.source = other;
  const changes = publicationChanges(next, prior);
  expect(changes.map((row) => [row.kind, row.fields.map((item) => item.field)])).toEqual([
    ['marker', ['target']],
    ['sheet', ['source']],
    ['event', ['note', 'choice']],
  ]);
  expect(publicationChanges(prior, prior)).toEqual([]);
});

test('a promoted map seeds only an exact locator and leaves both titles for the author', () => {
  const response = { ...source, title: 'Restricted title', markers: [{ label: 'Vault' }], upload: 'file' };
  const draft = startDraft({ ...origin, source: response }, 'Day');
  expect(draft.title).toBe('');
  expect(draft.definition.sheets).toEqual([{ key: 'first', title: '', source, bindings: [] }]);
  expect(startDraft({ ...origin, source: undefined }, '日').definition.sheets).toEqual([]);
  expect(prepareDraft({ ...draft, title: 'Atlas' })).toEqual({ issue: { sheet: 'first', reason: 'sheet' } });
});

test('copy pins the selected revision and home while a historical edit uses the original head version', () => {
  const draft = journey();
  const atlas = {
    ...draft,
    id: '019323bb-1156-749d-a908-ef61b9afaa8d',
    ownerId: '019323bb-1156-749d-a908-ef61b9afaa8e',
    realmId: '019323bb-1156-749d-a908-ef61b9afaa8f',
    version: 10,
    revision: 2,
    latest: 7,
    published: 4,
    retired: false,
    editable: true,
    visibility: 'realm',
    history: [],
    nextHistory: null,
    updatedAt: '',
    source: null,
  } satisfies AtlasDetail;
  const edit = { ...origin, atlas, realmId: 'different' };
  const copy = { ...edit, copy: true };
  expect(startDraft(copy, 'Year')).toEqual(draft);
  expect(draftCommand(copy, draft)).toEqual({
    action: 'create',
    source: { id: atlas.id, revision: 2 },
    realmId: atlas.realmId,
    draft,
  });
  expect(draftCommand({ ...copy, atlas: { ...atlas, realmId: null } }, draft)).not.toHaveProperty('realmId');
  expect(draftCommand(edit, draft)).toEqual({ action: 'edit', id: atlas.id, version: 10, draft });
});

test('reordering preserves identities, the first root and an eight-level limit including descendants', () => {
  const chain = Array.from({ length: 7 }, (_, i) => sheet('s' + i, i ? 's' + (i - 1) : undefined));
  const top = sheet('top');
  const child = sheet('child', 'top');
  const sheets = [...chain, top, child];
  expect(moveSheet(sheets, 1, -1)).toBe(sheets);
  const moved = moveSheet(sheets, 7, 1);
  expect(moved[7]).toBe(child);
  expect(moved[8]).toBe(top);
  expect(parentChoices(sheets, top)).toEqual(chain.slice(0, 6));
  expect(parentChoices(sheets, child)).toContain(chain[6]!);
  expect(parentChoices(sheets, sheets[0]!)).toEqual([]);
});

test('removing a sheet drops only its events and incoming portals and retains unrelated progress and visibility', () => {
  const { definition } = journey();
  definition.sheets[1]!.chapter = 5;
  const next = planSheetChange(definition, definition.sheets[1]!).after;
  expect(next.sheets[1]?.chapter).toBe(5);
  expect(next.sheets[1]?.parent).toBe('port');
  expect(next.events).toEqual([definition.events[0]!]);
  expect(next.sheets[0]?.bindings).toEqual([{ marker: 'door', target: 'station', from: 0, branch: 'snow' }]);
  expect(isAtlasDefinition(next)).toBe(true);
  expect(definition.sheets[0]?.bindings[0]?.to).toBe('hall');
  const reordered = { ...definition, sheets: moveSheet(definition.sheets, 2, -1) };
  expect(planSheetChange(reordered, reordered.sheets[0]!).after.sheets[0]?.key).toBe('hall');
});

function progressTarget(sheet: AtlasSheet, marker: string) {
  return atlasTarget(
    sheet.key,
    marker,
    sheet.bindings.find((binding) => binding.marker === marker),
  );
}

test('replacing an exact map rekeys inbound references without binding old marker progress to a reused key', () => {
  const { definition } = journey();
  const original = definition.sheets[1]!;
  const oldTarget = progressTarget(original, 'exit');
  expect(planSheetChange(definition, original, source, 'unused').after).toBe(definition);
  const plan = planSheetChange(definition, original, other, 'station2');
  const replaced = plan.after;
  expect(undoSheetChange(plan, replaced)).toBe(definition);
  expect(replaced.sheets[1]).toEqual({ ...original, key: 'station2', source: other, bindings: [] });
  expect(replaced.sheets[0]?.bindings[0]?.to).toBe('station2');
  expect(replaced.sheets[2]?.parent).toBe('station2');
  expect(replaced.events[1]).toEqual({
    key: 'b',
    sheet: 'station2',
    at: 3,
    branch: 'snow',
    title: 'Dusk',
    chapter: 4,
    choice: 'ride',
  });
  expect(progressTarget(replaced.sheets[1]!, 'exit')).not.toBe(oldTarget);
  expect(isAtlasDefinition(replaced)).toBe(true);

  const before = readerSettings({ at: 3, through: 3, branch: 'snow', chapter: undefined, rehearsal: false });
  const kept = {
    before,
    after: { ...before, chapter: 5 },
    tab: 'markers',
    sheet: original.key,
    query: 'exit',
    changes: false,
  };
  expect(canRecheck(definition, kept)).toBe(true);
  expect(canRecheck(replaced, kept)).toBe(false);
  expect(canRecheck(replaced, { ...kept, tab: 'events', sheet: undefined, target: 'b' })).toBe(true);
});

test('a detached marker keeps the chapter gate but only limits undated events to its opening hours', () => {
  const { definition } = journey();
  const hall = definition.sheets[1]!;
  hall.bindings = [{ marker: 'exit', from: 2, until: 3, chapter: 5 }];
  definition.events.push({ key: 'c', title: 'Dusk', sheet: 'hall', marker: 'exit', at: null, from: 3 });
  const change = planSheetChange(definition, hall, other, 'new');
  const index = (at: number, chapter: number) =>
    atlasIndex(change.after, { at, branch: 'snow' }, { revealed: new Set(), choices: new Set(['ride']), chapter });
  expect(index(3, 4).events.map((item) => item.key)).toEqual(['a']);
  expect(index(3, 5).events.map((item) => item.key)).toEqual(['a', 'b', 'c']);
  expect(index(6, 5).events.map((item) => item.key)).toEqual(['a', 'b']);
  expect(change.after.events[2]).toMatchObject({ from: 3, until: 3 });
  hall.bindings[0]!.choice = 'walk';
  expect(planSheetChange(definition, hall, other).conflicts.has(definition.events[1]!)).toBe(true);
});

test('undoing a drawing replacement keeps later prose and refuses to overwrite a new event rule', () => {
  const { definition } = journey();
  const change = planSheetChange(definition, definition.sheets[1]!, other, 'new');
  const events = change.after.events.map((event) => ({ ...event, note: 'Revised ' + event.key }));
  const current = { ...change.after, events };
  expect(undoSheetChange(change, current)?.events).toEqual(
    definition.events.map((event) => ({ ...event, note: 'Revised ' + event.key })),
  );
  events[1]!.spoiler = true;
  expect(undoSheetChange(change, current)).toBeUndefined();
});

test('repeated locations can share one target and clearing a marker restores independent progress', () => {
  const { sheets } = journey().definition;
  const port = sheets[0]!;
  const hall = sheets[1]!;
  const door = port.bindings[0]!;
  const exit = hall.bindings[0]!;
  const added = shareMarkers(sheets, { sheet: port.key, marker: 'north' }, { sheet: hall.key, marker: exit.marker });
  expect(progressTarget(added[0]!, 'north')).toBe(progressTarget(hall, exit.marker));
  expect(added[1]).toBe(hall);
  const pair = shareMarkers(
    sheets,
    { sheet: port.key, marker: 'north' },
    { sheet: port.key, marker: 'south' },
    () => 'new-key',
  );
  expect(progressTarget(pair[0]!, 'north')).toBe('shared:new-key');
  expect(progressTarget(pair[0]!, 'south')).toBe('shared:new-key');
  expect(pair[0]!.bindings).toContainEqual(door);
  const shared = progressTarget(port, door.marker);
  expect(progressTarget(hall, exit.marker)).toBe(shared);
  const cleared = updateBinding(hall, { marker: exit.marker });
  expect(cleared.bindings).toEqual([]);
  expect(progressTarget(cleared, exit.marker)).not.toBe(shared);
});

test('branch renames follow exact links throughout the draft and reject canonically equivalent names', () => {
  const { definition } = journey();
  const renamed = renameBranch(definition, 'snow', 'Neige d’été');
  expect(usedBranches(renamed).has('snow')).toBe(false);
  expect(renamed.sheets[0]?.bindings[0]?.branch).toBe('Neige d’été');
  expect(renamed.sheets[2]?.branch).toBe('Neige d’été');
  expect(renamed.events[1]?.branch).toBe('Neige d’été');
  expect(branchTaken(renamed.branches, null, ' Neige d’e\u0301te\u0301 ')).toBe(true);
  expect(isAtlasDefinition(renamed)).toBe(true);
});

test('new events open inside the selected marker’s authored date range and story branch', () => {
  const sheet = journey().definition.sheets[0]!;
  const marker = newEvent(sheet, -2, 'door');
  expect(marker.at).toBe(0);
  expect(marker.branch).toBe('snow');
  const general = newEvent(sheet, -2);
  expect(general.at).toBe(-2);
  expect(general.branch).toBeUndefined();
});

test('preview and save validate inclusive zero dates, optional hints and event windows without changing the input', () => {
  const draft = journey();
  const event = {
    ...newEvent(draft.definition.sheets[0]!, 0, 'door'),
    title: ' Dawn ',
    from: 0,
    until: 0,
    spoiler: true,
  };
  const withEvent = { ...draft, definition: { ...draft.definition, events: [event] } };
  const valid = prepareDraft(withEvent);
  expect('draft' in valid && valid.draft.definition.events[0]).toEqual({ ...event, title: 'Dawn', at: 0 });
  expect(event.title).toBe(' Dawn ');
  for (const at of [NaN, -1, 0.5, 1]) {
    expect(prepareDraft({ ...draft, definition: { ...draft.definition, events: [{ ...event, at }] } })).toEqual({
      issue: { reason: 'event', event: event.key, sheet: 'port' },
    });
  }
  const bad = draft.definition.sheets[0]!.bindings[0]!;
  bad.chapter = 0;
  expect(prepareDraft(draft)).toEqual({ issue: { reason: 'chapter', sheet: 'port', marker: 'door' } });
  bad.chapter = 1;
  bad.target = 'invalid id';
  expect(prepareDraft(draft)).toEqual({ issue: { reason: 'target', sheet: 'port', marker: 'door' } });
});

test('the size warning uses UTF-8 bytes even when all individual notes fit', () => {
  const draft = journey();
  draft.definition.events = Array.from({ length: 200 }, (_, i) => ({
    key: 'event' + i,
    title: '舟',
    at: 0,
    sheet: 'port',
    note: '湖'.repeat(500),
  }));
  expect(prepareDraft(draft)).toEqual({ issue: { reason: 'size' } });
});

test('new events respect ancestor dates, while preview and publication reject an unreachable floor', () => {
  const input = journey();
  const { sheets } = input.definition;
  const port = { ...sheets[0]!, from: 2, branch: 'snow' };
  const floors = [port, sheets[1]!, sheets[2]!];
  expect(newEvent(floors[2]!, 0, undefined, floors)).toMatchObject({ at: 2, branch: 'snow' });
  const invalid = { ...input.definition, sheets: [port, { ...floors[1]!, branch: 'sun' }, floors[2]!], events: [] };
  expect(isAtlasDefinition(invalid)).toBe(false);
  expect(prepareDraft({ ...input, definition: invalid })).toEqual({ issue: { reason: 'unreachable', sheet: 'hall' } });
  const missed = { ...input.definition, sheets: floors };
  expect(prepareDraft({ ...input, definition: missed })).toEqual({
    issue: { reason: 'unreachable', sheet: 'port', event: 'a' },
  });
});
