import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { downloadLocalBlob } from '../../../../shell/local-download';
import { Confirm, Remove } from './confirm';
import type { Labels } from './copy';
import { Editor, startEdit, type Draft, type Edit } from './editor';
import {
  compareEndings,
  limits,
  questions,
  routeResult,
  shareGuide,
  steps,
  type Candidate,
  type Edition,
  type Rule,
} from './model';

type Props = {
  row: Candidate;
  rule: Rule;
  t: Labels;
  title: ReactNode;
  current: () => boolean;
  put: (next: Candidate) => void;
  editing: (value: boolean) => void;
  find: boolean;
  changed: boolean;
};

export function GuideDialog(props: Props) {
  const { row, t, title, put, editing, current } = props;
  // Back and Forward can switch tasks while this same draft remains mounted.
  const task = props.find ? 'find' : 'routes';
  const [openFor, setOpenFor] = useState<typeof task>();
  const open = openFor === task;
  const [draft, setDraft] = useState<Draft>();
  const [dirty, setDirty] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [share, setShare] = useState(false);
  const [error, setError] = useState(false);
  const top = useRef<HTMLHeadingElement>(null);
  const edition = row.editions[row.active];
  useLayoutEffect(() => {
    if (!title || !open) {
      setOpenFor(undefined);
      setShare(false);
      setDiscard(false);
      return;
    }
    top.current?.focus();
  }, [open, draft?.edit, share, !!title]);

  function edit(action?: Edit) {
    setDraft(action ? startEdit(row, action) : undefined);
    setDirty(false);
    editing(false);
  }
  function close() {
    setOpenFor(undefined);
    setShare(false);
    edit();
  }
  if (!title) return null;
  return (
    <Dialog
      open={open || dirty}
      onOpenChange={(next) => {
        if (!current()) return;
        if (next) {
          if (!edition && !draft) edit('new');
          setOpenFor(task);
        } else if (dirty) setDiscard(true);
        else close();
      }}
    >
      <DialogTrigger
        render={
          <Button type="button" variant="outline" className="ui-control-sm h-auto max-w-full whitespace-normal" />
        }
      >
        {t.inspect}
      </DialogTrigger>
      <DialogContent
        className="max-h-[92dvh] min-w-0 gap-4 overflow-y-auto p-4 wrap-anywhere sm:max-w-2xl sm:p-6"
        showCloseButton={false}
        initialFocus={top}
      >
        <div className="flex min-w-0 items-start justify-between gap-3">
          <DialogTitle ref={top} tabIndex={-1} className="min-w-0 leading-snug outline-none">
            {title}
          </DialogTitle>
          <div className="flex shrink-0 items-center gap-1">
            {(props.changed || dirty) && <span className="text-xs text-muted-foreground">{t.unsaved}</span>}
            <DialogClose render={<Button className="ui-control-sm" variant="ghost" type="button" />}>
              {t.close}
            </DialogClose>
          </div>
        </div>
        {!open ? (
          dirty && (
            <Button type="button" className="ui-control h-auto whitespace-normal" onClick={() => setOpenFor(task)}>
              {t.inspect}
            </Button>
          )
        ) : draft ? (
          <Editor
            t={t}
            row={row}
            draft={draft}
            change={(value) => {
              setDraft(value);
              setDirty(true);
              editing(true);
            }}
            apply={(next) => {
              put(next);
              edit();
            }}
            cancel={() => (edition ? edit() : close())}
          />
        ) : (
          edition &&
          (share ? (
            <>
              <p>{t.share}</p>
              <div className="max-h-[48dvh] min-w-0 space-y-3 overflow-y-auto overscroll-contain border-y py-3">
                <p className="font-semibold">
                  <bdi>{edition.guide.release}</bdi>
                </p>
                <p>
                  {t.finished} · {t[edition.guide.finished]}
                  <br />
                  {t.exhaustive} · {edition.guide.exhaustive ? t.yes : t.unknown}
                </p>
                {edition.guide.paths.map((path, index) => (
                  <section key={index} className="space-y-2 border-t pt-3 whitespace-pre-wrap">
                    <h3 className="font-semibold">
                      <bdi>{path.branch}</bdi> · <bdi>{path.ending}</bdi>
                    </h3>
                    <p>
                      {t.source} · <bdi>{path.source}</bdi>
                    </p>
                    {path.prerequisites && (
                      <p className="whitespace-pre-wrap">
                        {t.needs} · <bdi>{path.prerequisites}</bdi>
                      </p>
                    )}
                    {path.choices && (
                      <p>
                        <bdi>{path.choices}</bdi>
                      </p>
                    )}
                    <ul className="text-muted-foreground">
                      {questions.map((key) => (
                        <li key={key}>
                          {t[key]} · {t[path.facts[key]]}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
              {error && <p role="alert">{t.error}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button className="ui-control" variant="outline" type="button" onClick={() => setShare(false)}>
                  {t.cancel}
                </Button>
                <Button
                  className="ui-control"
                  type="button"
                  onClick={() => {
                    if (!current()) return;
                    try {
                      downloadLocalBlob(
                        new Blob([shareGuide(row.id, edition.guide)], { type: 'application/json' }),
                        'rezics-ending-guide.json',
                      );
                      setShare(false);
                    } catch {
                      setError(true);
                    }
                  }}
                >
                  {t.download}
                </Button>
              </div>
            </>
          ) : (
            <Guide
              {...props}
              edition={edition}
              edit={edit}
              share={() => {
                setError(false);
                setShare(true);
              }}
              close={close}
            />
          ))
        )}
        {discard && (
          <Confirm
            title={t.unsaved}
            t={t}
            explanation={t.discard}
            action={t.discardButton}
            cancel={() => setDiscard(false)}
            confirm={() => {
              setDiscard(false);
              close();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Guide({
  row,
  edition,
  t,
  put,
  find,
  rule,
  edit,
  share,
  close,
}: Props & {
  edition: Edition;
  edit: (action: Edit) => void;
  share: () => void;
  close: () => void;
}) {
  const { guide, path, done } = edition;
  const selected = guide.paths[path]!;
  const completed = done[path]!;
  const choices = steps(selected);
  const result = routeResult(selected, rule);
  const checklist = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const list = checklist.current;
    if (list) list.scrollTop = (list.children[Math.max(0, completed - 1)] as HTMLElement | undefined)?.offsetTop ?? 0;
  }, [row.active, path, completed]);
  function update(next: Edition) {
    const editions = [...row.editions];
    editions[row.active] = next;
    put({ ...row, editions });
  }
  function remove() {
    if (guide.paths.length === 1) {
      const editions = row.editions.filter((_, index) => index !== row.active);
      put({ ...row, editions, active: 0 });
      close();
    } else {
      const paths = guide.paths.filter((_, index) => index !== path);
      update({
        guide: { ...guide, paths, exhaustive: false },
        path: 0,
        done: done.filter((_, index) => index !== path),
      });
    }
  }

  return (
    <>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <ChoiceField
          label={t.release}
          wrap
          items={row.editions.map(({ guide }, index) => ({ value: String(index), label: guide.release }))}
          value={String(row.active)}
          onValueChange={(value) => put({ ...row, active: Number(value) })}
        />
        <ChoiceField
          label={t.branch + ' · ' + t.ending}
          wrap
          items={guide.paths.map(({ branch, ending }, index) => ({
            value: String(index),
            label:
              branch +
              ' · ' +
              ending +
              (find && guide.finished === 'yes' ? ' · ' + t[routeResult(guide.paths[index]!, rule).verdict] : ''),
          }))}
          value={String(path)}
          onValueChange={(value) => update({ ...edition, path: Number(value) })}
        />
      </div>
      <div className="space-y-1 border-y py-3 text-sm">
        <p>
          {t.finished} · {t[guide.finished]}
        </p>
        <p>
          {t.exhaustive} · {guide.exhaustive ? t.yes : t.unknown}
        </p>
        {find && (
          <p className="font-medium">
            {t[rule.scope]} · {t[compareEndings(guide, rule, 'verdict').verdict]}
          </p>
        )}
      </div>
      <section className="min-w-0 space-y-2">
        <h3 className="font-medium">
          {t.guide}
          {choices.length > 0 && ' · ' + completed + '/' + choices.length}
        </h3>
        <p className="whitespace-pre-wrap">
          {t.needs} · <bdi>{selected.prerequisites || t.unknown}</bdi>
        </p>
        {choices.length ? (
          <ol ref={checklist} className="relative max-h-[34dvh] divide-y overflow-y-auto border-y">
            {choices.map((choice, index) => (
              <li key={index}>
                <label className="flex min-h-11 items-start gap-3 py-2.5">
                  <Checkbox
                    className="mt-0.5"
                    checked={index < completed}
                    disabled={index !== completed && index !== completed - 1}
                    onCheckedChange={(checked) => {
                      const next = [...done];
                      next[path] = index + Number(checked);
                      update({ ...edition, done: next });
                    }}
                  />
                  <span className={index < completed ? 'text-muted-foreground line-through' : undefined}>
                    {index + 1}. <bdi>{choice}</bdi>
                  </span>
                </label>
              </li>
            ))}
          </ol>
        ) : (
          <p>
            {t.steps} · {t.unknown}
          </p>
        )}
        <p className="whitespace-pre-wrap text-muted-foreground">
          {t.source} · <bdi>{selected.source}</bdi>
        </p>
      </section>
      <NativeDisclosure
        open={find}
        label={
          <>
            {t.ending} · <bdi>{selected.ending}</bdi>
          </>
        }
      >
        <dl className="divide-y">
          {result.conditions.map(({ key, need, result }) => (
            <div key={key} className="grid grid-cols-[minmax(0,1fr)_42%] gap-2 py-2">
              <dt>{t[key]}</dt>
              <dd>
                {t[selected.facts[key]]}
                {find && need !== 'ignore' && (
                  <span className="block text-muted-foreground">
                    {t[need]} · {t[result]}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        {find && rule.countOpen && <p className="text-muted-foreground">{t.countOpen}</p>}
      </NativeDisclosure>
      <div className="flex flex-wrap gap-2 border-t pt-3">
        <Button type="button" variant="outline" className="ui-control-sm" onClick={() => edit('correct')}>
          {t.edit}
        </Button>
        {guide.paths.length < limits.routes && (
          <Button type="button" variant="outline" className="ui-control-sm" onClick={() => edit('append')}>
            {t.addRoute}
          </Button>
        )}
        {row.editions.length < limits.editions && (
          <Button type="button" variant="outline" className="ui-control-sm" onClick={() => edit('new')}>
            {t.addRelease}
          </Button>
        )}
        <Button type="button" variant="outline" className="ui-control-sm" onClick={share}>
          {t.shareButton}
        </Button>
        <Remove title={guide.release + ' · ' + selected.branch + ' · ' + selected.ending} t={t} remove={remove} />
        <DialogClose render={<Button type="button" className="ui-control-sm ms-auto" />}>{t.done}</DialogClose>
      </div>
    </>
  );
}
