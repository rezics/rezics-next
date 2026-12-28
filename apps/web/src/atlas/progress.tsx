import type { ExplorationRun } from '@rezics/document/atlas';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId, useMemo, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { DeleteRun, links, PrivateNote, RunEditor, runLabel, type RunProps } from './progress-fields';
import { useMapDrafts } from './progress-drafts';
import { activeRun, emptyRun, markTarget, runKey, saveRun, selectRun } from './progress-model';
import { useProgressSession } from './progress-session';
import { ProgressStatus, storageLabel, SyncControls } from './progress-sync';

export { postExplorationId } from './progress-model';

function Playthroughs({ run, session }: RunProps) {
  const id = useId();
  const { store, book } = session;
  const runs = book.local.runs.filter((item) => item.atlasId === run.atlasId);
  const saved = runs.some((item) => item.id === run.id);
  if (!runs.some((item) => item.id === 'default')) runs.push(emptyRun(run.atlasId));
  const options = runs.map((item) => ({ value: item.id, label: runLabel(item, runs) }));
  function select(value: string | null) {
    const next = runs.find((item) => item.id === value);
    if (next) store.edit(book, selectRun(book, next));
  }
  return (
    <div className="min-w-0 text-start">
      <NativeDisclosure
        label={
          <>
            <bdi>{runLabel(run, runs)}</bdi> · {storageLabel(session)}
          </>
        }
      >
        <div className="grid min-w-0 gap-3">
          <Field className="gap-1">
            <FieldLabel htmlFor={id}>{m.atlas_progress_run()}</FieldLabel>
            <Select value={run.id} items={options} onValueChange={select}>
              <SelectTrigger id={id} className="w-full min-w-0 max-w-md">
                <SelectValue className="truncate" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {options.map((item) => (
                    <SelectItem value={item.value} key={item.value}>
                      <bdi className="whitespace-normal wrap-anywhere">{item.label}</bdi>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <div className="flex min-w-0 flex-wrap items-center gap-2" key={run.id}>
            <RunEditor run={run} session={session} create />
            <RunEditor run={run} session={session} />
            {saved ? <DeleteRun run={run} session={session} /> : null}
            {store.account ? (
              <a className={links} href={localizeHref('/library/exploration')}>
                {m.atlas_entry_exploration()}
              </a>
            ) : null}
          </div>
          <SyncControls session={session} />
        </div>
      </NativeDisclosure>
      <ProgressStatus {...session} />
    </div>
  );
}

export type ExplorationControls = {
  visited: ReadonlySet<string>;
  notes: ReadonlyMap<string, string>;
  toggle: (target: string) => void;
  controls: ReactNode;
  note: (target: string, place?: string) => ReactNode;
  hasDraft: (place: string) => boolean;
};

function checks(run: ExplorationRun | null) {
  const visited = new Set<string>();
  const notes = new Map<string, string>();
  for (const mark of run?.targets ?? []) {
    if (mark.visited) visited.add(mark.target);
    if (mark.note) notes.set(mark.target, mark.note);
  }
  return { visited, notes };
}

/** Previews pass null. The caller owns spoiler visibility and maps marker keys to stable objectives. */
export function useExploration(atlasId: string | null): ExplorationControls {
  const session = useProgressSession(!!atlasId);
  const run = atlasId && session ? activeRun(session.book, atlasId) : null;
  const drafts = useMapDrafts(session, run);
  const marks = useMemo(() => checks(run), [run]);
  if (!session || !run)
    return { ...marks, toggle: () => {}, controls: null, note: () => null, hasDraft: () => false };
  const { book, store, identity } = session;
  return {
    ...marks,
    toggle: (target) => {
      store.edit(book, saveRun(book, markTarget(run, target, 'toggle')));
    },
    controls: <Playthroughs key={JSON.stringify([identity, atlasId])} run={run} session={session} />,
    hasDraft: drafts.has,
    note: (target, place = target) => (
      <PrivateNote
        key={JSON.stringify([identity, runKey(run), place])}
        run={run}
        session={session}
        target={target}
        edit={drafts.edit(place)}
      />
    ),
  };
}
