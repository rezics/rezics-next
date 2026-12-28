import { useLayoutEffect, useState } from 'react';
import * as v from 'valibot';
import { subjectId } from '../subject-comparison/address';
import { fileStream } from '../software-releases/file-model';
import type { ReleaseChoice } from '../software-releases/navigation';
import type { Needs } from './finder';

export const capacity = 4;
const slot = 'rezics:software-shortlist';
const id = v.pipe(v.string(), v.regex(subjectId));
const term = v.pipe(v.string(), v.maxLength(128));
const revision = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
const saved = v.object({
  owner: v.string(),
  ids: v.pipe(v.array(id), v.minLength(1), v.maxLength(capacity)),
  needs: v.object({ text: v.pipe(v.string(), v.maxLength(512)), system: term, cpu: term, license: term }),
  chosen: v.optional(
    v.object({
      release: id,
      membership: id,
      version: id,
      id,
      statement: id,
      requirementsChanged: v.optional(v.literal(true)),
      revisions: v.optional(v.object({ release: revision, file: revision })),
      cursor: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(32768), v.regex(/^[^\u0000-\u001f\u007f]+$/u))),
      page: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
      reading: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
    }),
  ),
});

export type List = Omit<v.InferOutput<typeof saved>, 'owner'>;
export type Picked = NonNullable<List['chosen']>;
export type Build = NonNullable<ReleaseChoice['file']>;

// Changing any requirement withdraws confirmation. Keep the position without retaining old search text.
export function applyRequirements(list: List, draft: List['needs']): List {
  const needs = {
    text: draft.text.trim(),
    system: draft.system.trim(),
    cpu: draft.cpu.trim(),
    license: draft.license.trim(),
  };
  if (
    needs.text === list.needs.text &&
    needs.system === list.needs.system &&
    needs.cpu === list.needs.cpu &&
    needs.license === list.needs.license
  )
    return list;
  return { ...list, needs, chosen: list.chosen && { ...list.chosen, requirementsChanged: true } };
}

// Only resume one position. Never persist results, citations, file metadata or the reader's credentials.
export function resume({ id, statement, cursor, reading, page }: Picked): Build {
  return {
    id,
    statement,
    resume: {
      group: 'relations',
      stream: fileStream,
      index: 0,
      history: [{ ...(cursor && { cursor }), reading, page }],
    },
  };
}

function read(owner: string) {
  const raw = sessionStorage.getItem(slot);
  if (!raw || raw.length > 65536) return;
  const result = v.safeParse(saved, JSON.parse(raw));
  if (!result.success) return;
  const list = result.output;
  if (
    list.owner !== owner ||
    new Set(list.ids).size !== list.ids.length ||
    (list.chosen && !list.ids.includes(list.chosen.release))
  )
    return;
  return list;
}

export function useShortlist(owner: string, current: () => boolean) {
  const [list, setList] = useState<List>();
  const [temporary, warn] = useState(false);
  useLayoutEffect(() => {
    try {
      setList(read(owner));
    } catch {
      warn(true);
    }
  }, [owner]);

  function save(next: List | undefined) {
    if (!current()) return;
    setList(next);
    try {
      sessionStorage.removeItem(slot);
      if (next) sessionStorage.setItem(slot, JSON.stringify({ ...next, owner }));
      warn(false);
    } catch {
      warn(true);
    }
  }

  function remove(id: string) {
    if (!list) return;
    const ids = list.ids.filter((item) => item !== id);
    save(ids.length ? { ...list, ids, chosen: list.chosen?.release === id ? undefined : list.chosen } : undefined);
  }

  function keep(id: string, { text, system, license }: Omit<Needs, 'store'> = { text: '', system: '', license: '' }) {
    if (list?.ids.includes(id) || list?.ids.length === capacity || !subjectId.test(id)) return;
    save(list ? { ...list, ids: [...list.ids, id] } : { ids: [id], needs: { text, system, cpu: '', license } });
  }

  return { list, temporary, save, keep, remove };
}

export type Shortlist = ReturnType<typeof useShortlist>;
