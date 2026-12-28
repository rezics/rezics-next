import { boardItemLimit, type DocumentSnapshot } from '@rezics/document';
import {
  instantiateTemplate,
  templateBoards,
  templateInputSchema,
  type TemplateDefinition,
  type TemplateField,
} from '@rezics/document/templates';
import type { DocumentExtensionOccurrence } from '@rezics/editor/reader';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { BoardLayout } from '../threads/subject-boards/layout';
import { readInput } from '../threads/subject-boards/editor-input';
import { Preview } from '../threads/subject-boards/preview';
import { PreviewScope, usePreviews } from '../threads/subject-boards/preview-scope';
import { SubjectSelection } from './fields';
import { readTemplateAnswers } from '../threads/template-application';
import { actionClass } from './visit';

type Inputs = Record<string, unknown>;
type Props = {
  definition: TemplateDefinition;
  onChange: (body: DocumentSnapshot | null) => void;
  onInputs?: ((inputs: Inputs) => void) | undefined;
  disabled?: boolean;
  guided?: boolean;
  reviewOnly?: boolean;
  initial?: Inputs | undefined;
};

/** Review only. No reply, export, disclosure registration or links which could discard the current writing. */
function PreviewContent({ occurrence }: { occurrence: DocumentExtensionOccurrence }) {
  const input = readInput(occurrence);
  const data = input && !('markers' in input) ? input : null;
  const ids = data
    ? 'items' in data
      ? data.items.flatMap((item) => (item.subjectId ? [item.subjectId] : []))
      : [data.subjectId]
    : [];
  const previews = usePreviews(ids);
  if (!data) return occurrence.fallback;
  const retry = ids.some(previews.error) ? (
    <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={() => previews.retry()}>
      {m.board_directory_retry()}
    </Button>
  ) : null;
  if (!('items' in data))
    return retry ?? <Preview entry={data} placement={occurrence.context} record={previews.get(data.subjectId)} />;
  return (
    <>
      {retry}
      <BoardLayout
        board={data}
        renderItem={(entry) => (
          <Preview entry={entry} defaults={data.style} placement={data.kind} record={previews.get(entry.subjectId)} />
        )}
      />
    </>
  );
}

function Field({
  field,
  value,
  capacity,
  change,
}: {
  field: TemplateField;
  value: unknown;
  capacity: number;
  change: (value: string | string[]) => void;
}) {
  const label = field.label + (field.required ? ' · ' + m.tpl_gallery_required() : '');
  const current = typeof value === 'string' ? value : '';
  if (field.type === 'text')
    return (
      <label className="grid min-w-0 gap-1 text-sm">
        {label}
        <Textarea
          className="max-h-60"
          value={current}
          maxLength={2000}
          rows={2}
          aria-required={field.required}
          onChange={(e) => change(e.currentTarget.value)}
        />
      </label>
    );
  if (field.type === 'choice') {
    const items = field.options.map((option) => ({ value: option, label: option }));
    return (
      <div className="grid min-w-0 gap-1 text-sm">
        <span>{label}</span>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Select
            items={items}
            value={current || null}
            onValueChange={(value) => {
              if (value !== null) change(value);
            }}
          >
            <SelectTrigger aria-label={label} className="max-w-full">
              <SelectValue placeholder={m.tpl_gallery_choose()} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {!field.required && current ? (
            <Button className="ui-control-sm" type="button" size="sm" variant="ghost" onClick={() => change('')}>
              {m.library_remove()}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }
  return (
    <fieldset className="grid min-w-0 gap-1 text-sm">
      <legend className="mb-1">{label}</legend>
      <SubjectSelection
        ids={Array.isArray(value) ? value : current ? [current] : []}
        limit={field.type === 'subject' ? 1 : capacity}
        update={(ids) => change(field.type === 'subject' ? (ids[0] ?? '') : ids)}
      />
    </fieldset>
  );
}

function AnswerImport({ definition, apply }: { definition: TemplateDefinition; apply: (values: Inputs) => void }) {
  const [source, edit] = useState('');
  const [failed, fail] = useState(false);
  const [expanded, open] = useState(false);
  return (
    <details open={expanded} onToggle={(event) => open(event.currentTarget.open)}>
      <NativeDisclosureSummary className="cursor-pointer text-sm font-medium">
        {m.tpl_post_fill_json()}
      </NativeDisclosureSummary>
      {expanded ? (
        <div className="mt-2 grid min-w-0 gap-2">
          <label className="grid min-w-0 gap-1 text-sm">
            {m.tpl_post_input_schema()}
            <Textarea
              spellCheck={false}
              readOnly
              rows={4}
              className="max-h-44 font-mono"
              onFocus={(event) => event.currentTarget.select()}
              value={JSON.stringify(templateInputSchema(definition), null, 2)}
            />
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            {m.tpl_post_paste_answers()}
            <Textarea
              className="max-h-48 font-mono"
              rows={4}
              maxLength={512 * 1024}
              spellCheck={false}
              value={source}
              onChange={(event) => {
                edit(event.currentTarget.value);
                fail(false);
              }}
            />
          </label>
          {failed ? (
            <p role="alert" className="text-sm text-destructive">
              {m.tpl_post_invalid_answers()}
            </p>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className={actionClass + ' justify-self-start'}
            disabled={!source.trim()}
            onClick={() => {
              const inputs = readTemplateAnswers(definition, source);
              if (inputs) {
                apply(inputs);
                edit('');
                open(false);
              } else fail(true);
            }}
          >
            {m.authored_preview_step()}
          </Button>
        </div>
      ) : null}
    </details>
  );
}

function preview(definition: TemplateDefinition, inputs: Inputs) {
  try {
    return instantiateTemplate(definition, inputs);
  } catch {
    return null;
  }
}

export function TemplateFill({ definition, initial, disabled, guided, reviewOnly, onChange, onInputs }: Props) {
  const [inputs, change] = useState<Inputs>(() => initial ?? {});
  const deferred = useDeferredValue(inputs);
  const snapshot = useMemo(() => preview(definition, deferred), [definition, deferred]);
  const pending = deferred !== inputs;
  const missing = definition.fields.find((field) => {
    const answer = Object.hasOwn(inputs, field.key) ? inputs[field.key] : field.default;
    return field.required && !(Array.isArray(answer) ? answer.length : typeof answer === 'string' && answer.trim());
  });
  const showFields = definition.fields.length && !(reviewOnly && snapshot);
  const fields = useRef<HTMLFieldSetElement>(null);
  const wasReviewing = useRef(reviewOnly);
  useLayoutEffect(() => {
    if (wasReviewing.current && !reviewOnly)
      fields.current?.querySelector<HTMLElement>('textarea, input, button')?.focus();
    wasReviewing.current = reviewOnly;
  }, [reviewOnly]);
  const latest = useRef({ onChange, onInputs });
  latest.current = { onChange, onInputs };
  useEffect(() => {
    latest.current.onChange(pending ? null : snapshot);
    latest.current.onInputs?.(inputs);
  }, [inputs, snapshot, pending]);
  const capacities = useMemo(
    () => new Map(templateBoards(definition.body).map(({ id, board }) => [id, boardItemLimit - board.items.length])),
    [definition],
  );
  return (
    <PreviewScope>
      <div
        className={
          'grid min-w-0 items-start gap-5 wrap-anywhere' + (showFields && !capacities.size ? ' md:grid-cols-2' : '')
        }
      >
        {showFields ? (
          <fieldset ref={fields} disabled={disabled} className="grid min-w-0 gap-3">
            {definition.fields.map((field) => (
              <Field
                key={field.key}
                field={field}
                value={Object.hasOwn(inputs, field.key) ? inputs[field.key] : field.default}
                capacity={field.type === 'subjects' ? (capacities.get(field.boardId) ?? 0) : 0}
                change={(value) => change({ ...inputs, [field.key]: value })}
              />
            ))}
            <AnswerImport definition={definition} apply={change} />
          </fieldset>
        ) : null}
        <section className="grid min-w-0 gap-2 md:sticky md:top-20" aria-busy={pending}>
          {guided ? (
            <h2 className="text-sm font-semibold">{m.authored_preview_step()}</h2>
          ) : (
            <h3 className="text-sm font-medium">{m.authored_preview_step()}</h3>
          )}
          {!pending && !snapshot ? (
            <p role="status" className="text-sm text-muted-foreground">
              {guided && missing ? m.tpl_post_next_answer({ question: missing.label }) : m.tpl_post_fill_required()}
            </p>
          ) : null}
          {(snapshot || !guided) && (
            <div className="max-h-[42dvh] min-w-0 overflow-auto rounded-xl border p-3">
              <DocumentBody
                document={snapshot ?? definition.body}
                renderExtension={(occurrence) => <PreviewContent occurrence={occurrence} />}
              />
            </div>
          )}
        </section>
      </div>
    </PreviewScope>
  );
}
