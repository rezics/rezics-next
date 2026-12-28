import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronRightIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { useStudyText } from './reading-sync';
import { passageId, setLimit, setNameLimit, setNameKey, type StudyCard, type StudySet } from './study-deck';

export type SetView = 'list' | 'new' | 'edit';
export type SetWriter = (original: string | undefined, next?: StudySet) => Promise<boolean>;

const control = 'h-auto min-h-9 max-w-full py-1 whitespace-normal';

type Props = {
  view: SetView;
  sets: StudySet[];
  active: StudySet | undefined;
  cards: StudyCard[];
  now: number;
  held: ReadonlySet<string>;
  busy: boolean;
  selected: ReadonlySet<string>;
  save: SetWriter;
  cancel: () => void;
  select: (value: StudySet | undefined, message?: string) => void;
};

export function StudySets({ view, sets, active, cards, now, held, busy, selected, save, cancel, select }: Props) {
  const sync = useStudyText();
  const original = view === 'edit' ? active : undefined;
  const [name, setName] = useState(original?.name ?? '');
  const [confirm, setConfirm] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const full = view === 'new' && sets.length >= setLimit;
  const label = name.trim();
  const duplicate = sets.some((set) => set !== original && setNameKey(set.name) === setNameKey(label));
  const retained = original?.keys.filter((key) => selected.has(key)).length ?? 0;
  const added = selected.size - retained;
  const removed = (original?.keys.length ?? 0) - retained;
  const due = new Set(cards.filter((card) => card.due <= now).map((card) => passageId(card.target)));
  const title =
    view === 'list'
      ? m.study_group_list({ count: sets.length })
      : confirm
        ? m.study_group_delete()
        : original
          ? m.study_group_edit()
          : m.study_group_new();

  useLayoutEffect(() => {
    const node = panel.current;
    if (node) {
      (node.querySelector('input') ?? node).focus({ preventScroll: true });
      node.scrollIntoView({ block: 'start' });
    }
  }, [confirm]);

  async function submit() {
    if (busy || !label || duplicate || full || !selected.size) return;
    const next = { name: label, keys: [...selected], retired: 0 };
    if (await save(original?.name, next)) select(next, m.study_group_saved());
  }

  return (
    <div
      className="scroll-my-28 space-y-3 rounded-md focus-visible:outline-2 focus-visible:outline-ring"
      ref={panel}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing && !busy) {
          event.preventDefault();
          if (confirm) setConfirm(false);
          else cancel();
        }
      }}
    >
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h3 className="text-lg font-semibold">{title}</h3>
        <Button variant="ghost" disabled={busy} onClick={() => (confirm ? setConfirm(false) : cancel())}>
          {m.action_cancel()}
        </Button>
      </div>
      {view === 'list' ? (
        <>
          <p className="text-muted-foreground">{m.study_group_load()}</p>
          <ul className="divide-y">
            {sets.map((set) => {
              const holds = set.keys.filter((key) => held.has(key)).length;
              const count = set.keys.filter((key) => due.has(key) && !held.has(key)).length;
              return (
                <li key={set.name}>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => select(set)}
                    className="h-auto w-full justify-between whitespace-normal py-3 text-start"
                  >
                    <span className="grid min-w-0 gap-1">
                      <bdi className="text-base font-medium">{set.name}</bdi>
                      <span className="font-normal text-muted-foreground">
                        {m.study_count({ due: set.keys.filter((key) => due.has(key)).length, total: set.keys.length })}
                        {!!holds && (
                          <>
                            {' '}
                            · {m.study_held({ count: holds })} · {m.study_queue_due({ count })}
                          </>
                        )}
                      </span>
                      {!!set.retired && <span>{m.study_group_retired({ count: set.retired })}</span>}
                    </span>
                    <ChevronRightIcon aria-hidden className="rtl:rotate-180" />
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      ) : confirm && original ? (
        <>
          <p className="text-base font-semibold" dir="auto">
            {original.name}
          </p>
          <p>
            {m.study_group_confirm()} {sync?.changes}
          </p>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              if (await save(original.name)) select(undefined, m.study_group_deleted());
            }}
          >
            {m.study_group_delete()}
          </Button>
        </>
      ) : full ? (
        <p>{m.study_group_limit({ count: setLimit })}</p>
      ) : (
        <>
          <label className="block space-y-1">
            <span>{m.study_group_name()}</span>
            <Input
              autoComplete="off"
              maxLength={setNameLimit}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="bg-background"
              readOnly={busy}
              aria-invalid={duplicate}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void submit();
                }
              }}
            />
          </label>
          {duplicate && <p role="alert">{m.study_group_duplicate()}</p>}
          <p>{m.study_group_changes({ added, removed, count: selected.size })}</p>
          {!!original?.retired && <p>{m.study_group_retired({ count: original.retired })}</p>}
          <p className="text-muted-foreground">
            {sync?.sets ?? m.study_group_scope()} {m.study_group_file()}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              className={control}
              disabled={busy || !label || duplicate || !selected.size}
              onClick={() => void submit()}
            >
              {original ? m.study_group_update() : m.study_group_save()}
            </Button>
            {original && (
              <Button className={control} variant="ghost" disabled={busy} onClick={() => setConfirm(true)}>
                {m.study_group_delete()}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
