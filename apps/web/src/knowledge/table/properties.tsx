import { useLayoutEffect, useRef, useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import { knowledgeControl } from '../workspace';
import type { TableCopy } from './copy';
import { describeView } from './controls';
import { useTableDeparture } from './editor';
import {
  distinct,
  keys,
  lengths,
  maxOptions,
  maxViews,
  removeProperty,
  type Property,
  type ResearchTable,
  type View,
} from './records';

type Props = {
  copy: TableCopy;
  table: ResearchTable;
  view: View;
  cancel: () => void;
  commit: (next: ResearchTable, view: View, message: string) => void;
};

export function PropertyEditor({
  copy,
  table,
  view,
  initial,
  cancel,
  commit,
}: Props & { initial: Property | undefined }) {
  const properties = table.properties ?? [];
  const key = initial?.key ?? keys.find((key) => !properties.some((p) => p.key === key))!;
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<Property['type']>(initial?.type ?? 'text');
  const original = initial?.type === 'choice' ? initial.options.join('\n') : '';
  const [lines, setLines] = useState(original);
  const [deleting, setDeleting] = useState(false);
  const cancelDeletion = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  function reviewDeletion(next: boolean) {
    setDeleting(next);
    requestAnimationFrame(() => (next ? cancelDeletion : deleteButton).current?.focus());
  }
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    input.current?.focus();
  }, []);
  const dirty = name !== (initial?.name ?? '') || lines !== original || type !== (initial?.type ?? 'text');
  useTableDeparture(dirty, copy);
  const options = lines
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const views = table.views ?? [];
  const linked = views.filter(({ view }) => view.group === key || view.sort === key || view.where[key] !== undefined);
  const values = table.rows.map((row) => row.answers?.[key]).filter((value) => value !== undefined);
  const used = [...values, view.where[key], ...views.map((v) => v.view.where[key])];
  function validationError() {
    const others = properties.filter((p) => p.key !== key).map((p) => p.name);
    if (!distinct([...others, name.trim()])) return copy.unique;
    if (type !== 'choice') return;
    if (!distinct(options)) return copy.unique;
    if (used.some((value) => typeof value === 'string' && !options.includes(value))) return copy.inUse;
    if (options.length < 2 || options.length > maxOptions || options.some((o) => o.length > lengths.option))
      return copy.options;
  }
  const error = validationError();
  const types = { text: m.tpl_gallery_text(), count: copy.count, choice: m.tpl_gallery_choice() };
  function save() {
    if (!dirty || error || !name.trim() || deleting) return;
    const next: Property =
      type === 'choice' ? { key, name: name.trim(), type, options } : { key, name: name.trim(), type };
    commit(
      { ...table, properties: initial ? properties.map((p) => (p.key === key ? next : p)) : [...properties, next] },
      view,
      next.name,
    );
  }
  return (
    <form
      autoComplete="off"
      className="max-w-xl space-y-4 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <h2 className="text-xl font-semibold">
        {initial ? copy.properties : copy.addProperty} · {properties.length} / {keys.length}
      </h2>
      <label className="grid gap-1.5">
        {m.catalogue_create_label()}
        <Input
          ref={input}
          dir="auto"
          className="ui-control"
          required
          maxLength={lengths.name}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {initial ? (
        <p>
          {m.catalogue_create_type()} · {types[type]}
        </p>
      ) : (
        <ChoiceField<Property['type']>
          wrap
          label={m.catalogue_create_type()}
          value={type}
          items={(['text', 'count', 'choice'] as const).map((value) => ({ value, label: types[value] }))}
          onValueChange={setType}
        />
      )}
      {type === 'choice' && (
        <label className="grid gap-1.5">
          {copy.options}
          <Textarea
            className="min-h-28 text-base"
            rows={4}
            dir="auto"
            value={lines}
            maxLength={maxOptions * (lengths.option + 1)}
            onChange={(event) => setLines(event.target.value)}
          />
        </label>
      )}
      {error && error !== copy.options && <p role="alert">{error}</p>}
      {initial && linked.length > 0 && (
        <p className="text-muted-foreground">
          {copy.deleteProperty} · {copy.usedView} · {linked.map((v) => v.name).join(' · ')}
        </p>
      )}
      {deleting && initial ? (
        <div className="space-y-2">
          <p role="alert">
            {copy.deleteProperty} · <bdi>{initial.name}</bdi> · {copy.records} {values.length}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className={knowledgeControl}
              variant="outline"
              ref={cancelDeletion}
              onClick={() => reviewDeletion(false)}
            >
              {m.editor_cancel()}
            </Button>
            <Button
              type="button"
              className={knowledgeControl}
              variant="destructive"
              onClick={() => {
                const where = { ...view.where };
                delete where[key];
                commit(
                  removeProperty(table, key),
                  {
                    ...view,
                    where,
                    group: view.group === key ? 'status' : view.group,
                    sort: view.sort === key ? '' : view.sort,
                  },
                  copy.deleteProperty + ' · ' + initial.name,
                );
              }}
            >
              {copy.deleteProperty}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className={knowledgeControl} disabled={!dirty || !!error || !name.trim()}>
            {initial ? m.editor_apply() : copy.addProperty}
          </Button>
          <Button type="button" className={knowledgeControl} variant="outline" onClick={cancel}>
            {dirty ? copy.discard : m.editor_cancel()}
          </Button>
          {initial && !linked.length && (
            <Button
              type="button"
              className={knowledgeControl}
              variant="ghost"
              ref={deleteButton}
              onClick={() => reviewDeletion(true)}
            >
              {copy.deleteProperty}
            </Button>
          )}
        </div>
      )}
    </form>
  );
}

export function ViewEditor({ copy, table, view, cancel, commit }: Props) {
  const views = table.views ?? [];
  const [target, setTarget] = useState('');
  const full = views.length >= maxViews;
  const { summary } = describeView(view, table.properties ?? [], copy);
  const picker = useRef<HTMLButtonElement>(null);
  const [name, setName] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    (input.current ?? picker.current)?.focus();
  }, []);
  useTableDeparture(!!name, copy);
  const duplicate = !distinct([...views.map((v) => v.name), name.trim()]);
  const remaining = views.filter((v) => v.name !== target);
  const label = target || name.trim();
  return (
    <form
      autoComplete="off"
      className="max-w-xl space-y-4 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        const snapshot = { ...view };
        if (label && (target || (!full && !duplicate)))
          commit({ ...table, views: [{ name: label, view: snapshot }, ...remaining] }, snapshot, label);
      }}
    >
      <h2 className="text-xl font-semibold">
        {copy.saveView} · {views.length} / {maxViews}
      </h2>
      <p>{[view.board ? copy.board : m.editor_table(), view.text, summary].filter(Boolean).join(' · ')}</p>
      <p className="text-muted-foreground">{copy.reopen}</p>
      {!!views.length && (
        <ChoiceField
          ref={picker}
          wrap
          label={m.library_view()}
          items={[
            { value: '', label: copy.newView, disabled: full },
            ...views.map((v) => ({ value: v.name, label: v.name })),
          ]}
          value={target}
          onValueChange={setTarget}
        />
      )}
      {!target && !full && (
        <label className="grid gap-1.5">
          {m.catalogue_create_label()}
          <Input
            className="ui-control"
            ref={input}
            required
            dir="auto"
            maxLength={lengths.name}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
      )}
      {!target && duplicate && <p role="alert">{copy.unique}</p>}
      <div className="flex flex-wrap gap-2">
        <Button className={knowledgeControl} type="submit" disabled={!label || (!target && (full || duplicate))}>
          {target ? copy.updateView : copy.saveView}
        </Button>
        <Button type="button" className={knowledgeControl} variant="outline" onClick={cancel}>
          {name ? copy.discard : m.editor_cancel()}
        </Button>
        {target && (
          <Button
            type="button"
            variant="ghost"
            className={knowledgeControl}
            onClick={() => commit({ ...table, views: remaining }, view, copy.deleteView + ' · ' + target)}
          >
            {copy.deleteView}
          </Button>
        )}
      </div>
    </form>
  );
}
