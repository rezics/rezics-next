import type { AtlasSource, Exploration, ExplorationRun } from '@rezics/document/atlas';

export const fields = ['label', 'gameVersion', 'mod', 'save', 'profile'] as const;
export type RunField = (typeof fields)[number];
export type RunLabels = Pick<ExplorationRun, RunField>;
export type Baseline = { generation: number; exploration: Exploration };
export type Journal = { auto: boolean; local: Exploration; base: Baseline | null; selected: [string, string][] };

/** Export one visible copy. The last comparison copy can contain private notes already deleted locally. */
export function explorationExport({ runs }: Exploration) {
  return JSON.stringify({ format: 'rezics.exploration', version: 1, runs }, null, 2);
}

export function postExplorationId({ postId, revisionId, occurrenceId }: AtlasSource) {
  return 'post:' + JSON.stringify([postId, revisionId, occurrenceId]);
}

export function emptyRun(atlasId: string, id = 'default'): ExplorationRun {
  return { atlasId, id, label: '', gameVersion: '', mod: '', save: '', profile: '', targets: [] };
}

export function runKey({ atlasId, id }: ExplorationRun) {
  return JSON.stringify([atlasId, id]);
}

export function activeRun({ local, selected }: Journal, atlasId: string) {
  const id = selected.find(([scope]) => scope === atlasId)?.[1] ?? 'default';
  return local.runs.find((run) => run.atlasId === atlasId && run.id === id) ?? emptyRun(atlasId);
}

export function selectRun(book: Journal, run: ExplorationRun): Journal {
  const selected = book.selected.filter(([scope]) => scope !== run.atlasId);
  if (run.id !== 'default') selected.push([run.atlasId, run.id]);
  return { ...book, selected };
}

export function removeRun(book: Journal, run: ExplorationRun): Journal {
  const runs = book.local.runs.filter((item) => runKey(item) !== runKey(run));
  const selected = book.selected.filter(([scope, id]) => scope !== run.atlasId || id !== run.id);
  return { ...book, local: { runs }, selected };
}

export function saveRun(book: Journal, run: ExplorationRun): Journal {
  // An empty synced run records the last uncheck, distinct from deleting the whole playthrough.
  if (
    run.id === 'default' &&
    !run.targets.length &&
    fields.every((field) => !run[field]) &&
    !book.base?.exploration.runs.some((item) => runKey(item) === runKey(run))
  )
    return removeRun(book, run);
  const runs = book.local.runs.slice();
  const index = runs.findIndex((item) => runKey(item) === runKey(run));
  if (index < 0) runs.unshift(run);
  else runs[index] = run;
  return { ...book, local: { runs } };
}

/** The check and note can each be removed without deleting the other. */
export function markTarget(run: ExplorationRun, target: string, change: 'toggle' | { note: string }): ExplorationRun {
  const targets = run.targets.slice();
  const index = targets.findIndex((mark) => mark.target === target);
  const before = targets[index] ?? { target, visited: false, note: '' };
  const after = change === 'toggle' ? { ...before, visited: !before.visited } : { ...before, ...change };
  if (!after.note && !after.visited) {
    if (index >= 0) targets.splice(index, 1);
  } else if (index < 0) targets.push(after);
  else targets[index] = after;
  return { ...run, targets };
}

export function accepted(book: Journal, base: Baseline): Journal {
  const indices = new Set(base.exploration.runs.map(runKey));
  const selected = book.selected.filter((pair) => indices.has(JSON.stringify(pair)));
  return { ...book, local: base.exploration, base, selected };
}

function indexRuns({ runs }: Exploration) {
  return new Map(runs.map((run) => [runKey(run), run]));
}

function indexMarks(run: ExplorationRun | undefined) {
  return new Map(run?.targets.map((mark) => [mark.target, mark]));
}

function sameRun(a: ExplorationRun, b: ExplorationRun) {
  if (fields.some((field) => a[field] !== b[field]) || a.targets.length !== b.targets.length) return false;
  const marks = indexMarks(b);
  return a.targets.every(({ target, visited, note }) => {
    const mark = marks.get(target);
    return mark?.visited === visited && mark.note === note;
  });
}

export function sameExploration(a: Exploration, b: Exploration) {
  if (a.runs.length !== b.runs.length) return false;
  const other = indexRuns(b);
  return a.runs.every((run) => {
    const match = other.get(runKey(run));
    return match && sameRun(run, match);
  });
}

export type Side = 'device' | 'cloud';
export type Conflict = {
  run: ExplorationRun;
  field: RunField | 'note' | 'run';
  target?: string;
  device: string | ExplorationRun | null;
  cloud: string | ExplorationRun | null;
};

export function wasCleared({ base, local }: Journal, remote: Baseline) {
  if (!local.runs.length && !base) return false;
  return (
    (base?.generation ?? 0) !== remote.generation ||
    (!!base?.exploration.runs.length && !remote.exploration.runs.length)
  );
}

/** A generation change fences off the entire previous copy, even when new runs now live on the server. */
export function reconcile(book: Journal, remote: Baseline, choices: ReadonlyMap<number, Side>) {
  if (wasCleared(book, remote)) return null;
  const before = indexRuns(book.base?.exploration ?? { runs: [] });
  const device = indexRuns(book.local);
  const cloud = indexRuns(remote.exploration);
  const conflicts: Conflict[] = [];
  const runs: ExplorationRun[] = [];

  function resolve(conflict: Conflict) {
    const index = conflicts.push(conflict) - 1;
    return choices.get(index) === 'cloud';
  }

  for (const key of new Set([...device.keys(), ...cloud.keys()])) {
    const a = device.get(key);
    const b = cloud.get(key);
    const base = before.get(key);
    if (!a || !b) {
      const only = (a ?? b)!;
      if (!base) runs.push(only);
      else if (!sameRun(base, only)) {
        const useCloud = resolve({ field: 'run', run: only, device: a ?? null, cloud: b ?? null });
        const keep = useCloud ? b : a;
        if (keep) runs.push(keep);
      }
      continue;
    }
    const next = emptyRun(a.atlasId, a.id);
    for (const field of fields) {
      const previous = base?.[field] ?? '';
      next[field] = a[field];
      if (a[field] === b[field] || b[field] === previous) continue;
      if (a[field] === previous || resolve({ run: a, field, device: a[field], cloud: b[field] }))
        next[field] = b[field];
    }

    const original = indexMarks(base);
    const left = indexMarks(a);
    const right = indexMarks(b);
    for (const target of new Set([...left.keys(), ...right.keys()])) {
      const prior = original.get(target);
      const mark = left.get(target);
      const other = right.get(target);
      // Two independent edits of a boolean away from the base always agree.
      const checked = mark?.visited ?? false;
      const visited = checked === (prior?.visited ?? false) ? (other?.visited ?? false) : checked;
      const previous = prior?.note ?? '';
      const deviceNote = mark?.note ?? '';
      const cloudNote = other?.note ?? '';
      let note = deviceNote;
      if (deviceNote !== cloudNote && cloudNote !== previous) {
        if (deviceNote === previous || resolve({ run: a, field: 'note', target, device: deviceNote, cloud: cloudNote }))
          note = cloudNote;
      }
      if (visited || note) next.targets.push({ target, note, visited });
    }
    runs.push(next);
  }
  return { merged: { runs }, conflicts };
}
