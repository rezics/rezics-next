import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useState } from 'react';
import type { Labels } from './copy';
import {
  answers,
  emptyPath,
  limits,
  newEdition,
  questions,
  steps,
  type Candidate,
  type Guide,
  type Path,
} from './model';

export type Edit = 'new' | 'append' | 'correct';
export type Draft = Pick<Guide, 'release' | 'finished' | 'exhaustive'> & { edit: Edit; value: Path };

export function startEdit(row: Candidate, edit: Edit): Draft {
  const edition = edit === 'new' ? undefined : row.editions[row.active];
  const { release = '', finished = 'unknown', exhaustive = false } = edition?.guide ?? {};
  const value = edit === 'correct' && edition ? edition.guide.paths[edition.path]! : emptyPath();
  return { edit, release, finished, exhaustive, value };
}

function updated(row: Candidate, { edit, release, finished, exhaustive, value }: Draft): Candidate | undefined {
  release = release.trim();
  const path = { ...value, branch: value.branch.trim(), ending: value.ending.trim(), source: value.source.trim() };
  const editions = [...row.editions];
  const active = edit === 'new' ? editions.length : row.active;
  if (editions.some((e, index) => index !== active && e.guide.release === release)) return;
  const edition = editions[active];
  const paths = [...(edition?.guide.paths ?? [])];
  const done = [...(edition?.done ?? [])];
  const index = edit === 'correct' ? edition!.path : paths.length;
  if (paths.some((p, i) => i !== index && p.branch === path.branch && p.ending === path.ending)) return;
  const original = paths[index];
  if (!edition || edition.guide.release !== release) done.fill(0);
  if (
    !original ||
    original.choices !== path.choices ||
    original.branch !== path.branch ||
    original.ending !== path.ending ||
    original.prerequisites !== path.prerequisites
  )
    done[index] = 0;
  paths[index] = path;
  const guide: Guide = { release, finished, exhaustive, paths };
  editions[active] = { guide, path: index, done };
  return { ...row, active, editions };
}

export function importEdition(row: Candidate, guide: Guide) {
  const editions = [...row.editions];
  const existing = editions.findIndex((e) => e.guide.release === guide.release);
  const active = existing < 0 ? editions.length : existing;
  editions[active] = newEdition(guide);
  return { candidate: { ...row, active, editions }, replacing: existing >= 0 };
}

type Props = {
  t: Labels;
  row: Candidate;
  draft: Draft;
  change: (draft: Draft) => void;
  apply: (next: Candidate) => void;
  cancel: () => void;
};

export function Editor({ t, row, draft, change, apply, cancel }: Props) {
  const id = useId();
  const { value } = draft;
  const [duplicate, warn] = useState(false);
  const options = answers.map((value) => ({ value, label: t[value] }));
  const update = (patch: Partial<Path>) => change({ ...draft, value: { ...value, ...patch } });
  const count = steps(value).length;
  const valid =
    count <= limits.steps && [draft.release, value.branch, value.ending, value.source].every((text) => text.trim());
  return (
    <form
      className="min-w-0 space-y-4 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        const next = updated(row, draft);
        if (!next) warn(true);
        else if (valid) apply(next);
      }}
    >
      <label className="block space-y-1">
        <span>{t.release} *</span>
        <Input
          required
          readOnly={
            draft.edit !== 'new' && (draft.edit === 'append' || row.editions[row.active]!.guide.paths.length > 1)
          }
          maxLength={limits.scope}
          value={draft.release}
          onChange={(event) => change({ ...draft, release: event.target.value })}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <ChoiceField
          label={t.finished}
          items={options}
          value={draft.finished}
          onValueChange={(finished) => change({ ...draft, finished })}
          wrap
        />
        <label className="flex min-h-10 items-center gap-2 sm:self-end">
          <Checkbox checked={draft.exhaustive} onCheckedChange={(exhaustive) => change({ ...draft, exhaustive })} />
          {t.exhaustive}
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(['branch', 'ending'] as const).map((key) => (
          <label key={key} className="block space-y-1">
            <span>{t[key]} *</span>
            <Input
              required
              maxLength={limits.scope}
              value={value[key]}
              onChange={(event) => update({ [key]: event.target.value })}
            />
          </label>
        ))}
      </div>
      <label className="block space-y-1">
        <span>{t.author} *</span>
        <Textarea
          required
          maxLength={limits.note}
          value={value.source}
          onChange={(event) => update({ source: event.target.value })}
        />
      </label>
      <label className="block space-y-1">
        <span>{t.needs}</span>
        <Textarea
          maxLength={limits.note}
          value={value.prerequisites}
          onChange={(event) => update({ prerequisites: event.target.value })}
        />
      </label>
      <label className="block space-y-1">
        <span className={count > limits.steps ? 'text-destructive' : undefined}>
          {t.choices} · {count}/{limits.steps}
        </span>
        <Textarea
          aria-invalid={count > limits.steps}
          maxLength={limits.choices}
          value={value.choices}
          onChange={(event) => update({ choices: event.target.value })}
        />
      </label>
      <div className="divide-y border-y">
        {questions.map((key) => (
          <div key={key} className="grid grid-cols-[minmax(0,1fr)_42%] items-center gap-2 py-2">
            <label htmlFor={id + key}>{t[key]}</label>
            <ChoiceField
              id={id + key}
              wrap
              items={options}
              value={value.facts[key]}
              onValueChange={(answer) => update({ facts: { ...value.facts, [key]: answer } })}
            />
          </div>
        ))}
      </div>
      {draft.edit === 'correct' && <p className="text-muted-foreground">{t.reset}</p>}
      {duplicate && (
        <p role="alert" className="text-destructive">
          {t.duplicate}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" className="ui-control" variant="outline" onClick={cancel}>
          {t.cancel}
        </Button>
        <Button type="submit" className="ui-control" disabled={!valid}>
          {t.apply}
        </Button>
      </div>
    </form>
  );
}
