import {
  pageClassificationLimits as limits,
  validatePageClassification,
  type PageClassification,
  type PageField,
  type PageOption,
} from '@rezics/blog';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import { FieldEditor, summary } from './field-editor';
import { clean, OptionEditor } from './option-editor';
import { optionText } from './options';

type Props = {
  policy: PageClassification;
  onSave: (next: PageClassification) => Promise<void>;
  disabled?: boolean;
};

function put<T extends { id: string }>(items: T[], value: T) {
  return items.some((item) => item.id === value.id)
    ? items.map((item) => (item.id === value.id ? value : item))
    : [...items, value];
}

function count(fields: PageField[]) {
  return fields.reduce((total, field) => total + field.options.length, 0);
}

export function PageFieldSettings({ policy, onSave, disabled = false }: Props) {
  const [editing, setEditing] = useState<{ base: PageClassification; field: PageField }>();
  const [option, setOption] = useState<PageOption>();
  const [review, setReview] = useState<'save' | 'remove'>();
  const [pending, setPending] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const focus = useRef(false);
  const phase = !editing ? 'list' : option ? 'option' : review ? 'review' : 'field';
  useLayoutEffect(() => {
    if (focus.current) heading.current?.focus();
    focus.current = true;
  }, [phase]);

  const saved = editing?.base.fields.find((field) => field.id === editing.field.id);
  const dirty =
    !!editing && (!!option || review === 'remove' || JSON.stringify(saved) !== JSON.stringify(editing.field));
  useAuthoringDeparture(dirty, pending, JSON.stringify([editing, option, review]), undefined, undefined, undefined, {
    title: m.blog_webfields_title(),
    unsaved: m.benchmark_leave_unsaved(),
    pending: m.rfm_pending(),
  });
  const locked = disabled || pending;
  function close() {
    setEditing(undefined);
    setOption(undefined);
    setReview(undefined);
  }

  if (!editing) {
    const total = count(policy.fields);
    const edit = (field: PageField) => {
      setConfirmed(false);
      setEditing({ base: policy, field });
    };
    return (
      <section className="grid min-w-0 gap-3">
        <h2 tabIndex={-1} ref={heading} className="font-semibold">
          {m.blog_webfields_title()}
        </h2>
        {confirmed && (
          <p role="status" className="text-sm">
            {m.settings_saved()}
          </p>
        )}
        <p className="max-w-prose text-sm text-muted-foreground">{m.blog_webfields_intro()}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {m.rfm_usage({ fields: policy.fields.length, options: total })}
          </p>
          <Button
            type="button"
            className="ui-control"
            disabled={locked || policy.fields.length >= limits.fields || total >= limits.options}
            onClick={() => edit({ id: crypto.randomUUID(), name: '', required: false, maximum: 1, options: [] })}
          >
            {m.rfm_add_field()}
          </Button>
        </div>
        <ul>
          {policy.fields.map((field) => (
            <ListRow key={field.id} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1 basis-40">
                <h3 className="font-medium wrap-anywhere">
                  <bdi>{field.name}</bdi>
                </h3>
                <p className="text-sm text-muted-foreground">{summary(field)}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={locked}
                aria-label={m.rfm_edit_named({ name: field.name })}
                onClick={() => edit(field)}
              >
                {m.rfm_edit()}
              </Button>
            </ListRow>
          ))}
        </ul>
      </section>
    );
  }

  const { base, field } = editing;
  const conflict = base.revision !== policy.revision && !pending;
  const cleanField = { ...field, name: clean(field.name) };
  const removing = review === 'remove';
  const next: PageClassification = {
    revision: base.revision,
    fields: removing ? base.fields.filter((item) => item.id !== field.id) : put(base.fields, cleanField),
  };
  const ready = dirty && !validatePageClassification(next);
  const duplicate = base.fields.some((item) => item.id !== field.id && item.name === cleanField.name);
  const change = (patch: Partial<PageField>) => setEditing({ ...editing, field: { ...field, ...patch } });
  const removed =
    saved?.options.filter((item) => removing || !field.options.some((candidate) => candidate.id === item.id)) ?? [];
  const existing = field.options.find((item) => item.id === option?.id);
  const optionTitle = existing ? m.rfm_edit_named({ name: existing.label }) : m.rfm_add_option();
  return (
    <section className="grid min-w-0 gap-4">
      <h2 tabIndex={-1} ref={heading} className="font-semibold wrap-anywhere">
        {option
          ? optionTitle
          : review
            ? m.rfm_review()
            : saved
              ? m.rfm_edit_named({ name: saved.name })
              : m.rfm_add_field()}
      </h2>
      {conflict && (
        <div className="space-y-2">
          <p role="alert" className="text-sm">
            {m.rfm_conflict()}
          </p>
          <Button type="button" className="ui-control" variant="outline" onClick={close}>
            {m.rfm_reload()}
          </Button>
        </div>
      )}
      {option ? (
        <OptionEditor
          field={field}
          option={option}
          update={setOption}
          finish={(result) => {
            if (result) change({ options: put(field.options, result) });
            setOption(undefined);
          }}
        />
      ) : review ? (
        <div className="grid min-w-0 gap-3">
          <h3 className="font-medium wrap-anywhere">
            <bdi>{removing ? saved?.name : cleanField.name}</bdi>
          </h3>
          {!removing && (
            <>
              <p className="text-sm text-muted-foreground">{summary(cleanField)}</p>
              {saved && field.maximum < saved.maximum && <p className="text-sm">{m.blog_webfields_lower()}</p>}
              <ul className="space-y-2 text-sm">
                {field.options.map((item) => (
                  <li key={item.id}>{optionText(field, item, true)}</li>
                ))}
              </ul>
            </>
          )}
          {saved && removed.length > 0 && (
            <div className="space-y-2 text-sm">
              <p className="font-medium text-destructive">{m.blog_webfields_retire()}</p>
              <ul className="space-y-2">
                {removed.map((item) => (
                  <li key={item.id}>{optionText(saved, item, true)}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="ui-control"
              disabled={locked || conflict || !ready}
              variant={removed.length ? 'destructive' : 'default'}
              onClick={async () => {
                setPending(true);
                try {
                  await onSave(next);
                  setConfirmed(true);
                  close();
                } catch {
                  // The desk reports transport failures. Keep this exact review available for retry.
                } finally {
                  setPending(false);
                }
              }}
            >
              {m.rfm_confirm()}
            </Button>
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              disabled={locked}
              onClick={() => setReview(undefined)}
            >
              {m.rfm_back()}
            </Button>
          </div>
        </div>
      ) : (
        <FieldEditor
          field={field}
          total={count(next.fields)}
          duplicate={duplicate}
          saved={!!saved}
          ready={ready && !conflict && !locked}
          change={change}
          edit={setOption}
          review={(remove) => setReview(remove ? 'remove' : 'save')}
          cancel={close}
        />
      )}
    </section>
  );
}
