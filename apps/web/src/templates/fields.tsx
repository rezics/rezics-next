import { boardItemLimit } from '@rezics/document';
import { templateBoards, type TemplateDefinition, type TemplateField } from '@rezics/document/templates';
import type { EditorExtensionTools } from '@rezics/editor';
import { Menu } from '@rezics/ui/menu';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowDown, ArrowUp, Braces, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { boardNames } from '../threads/subject-boards/model';
import { PickSubject } from '../threads/subject-boards/picker';
import { SubjectName } from './common';
import { actionClass } from './visit';

export function SubjectSelection({
  ids,
  limit,
  update,
}: {
  ids: readonly string[];
  limit: number;
  update: (ids: string[]) => void;
}) {
  return (
    <div className="grid min-w-0 gap-2">
      {ids.length ? (
        <ul className="flex flex-wrap gap-1">
          {ids.map((id, index) => (
            <li key={index} className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted ps-2">
              <SubjectName id={id} />
              <Button
                type="button"
                size="icon-sm"
                className="pointer-coarse:size-11"
                variant="ghost"
                aria-label={m.board_layout_remove({ count: 1 })}
                onClick={() => update(ids.filter((_, i) => i !== index))}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {ids.length < limit ? (
        <PickSubject
          key={ids.length}
          choose={(id) => {
            if (!ids.includes(id)) update([...ids, id]);
          }}
        />
      ) : null}
    </div>
  );
}

type FieldType = TemplateField['type'];
function names(): Record<FieldType, string> {
  return {
    text: m.tpl_gallery_text(),
    choice: m.tpl_gallery_choice(),
    subject: m.home_card_kind_subject(),
    subjects: m.tpl_gallery_list(),
  };
}

function createField(definition: TemplateDefinition, type: FieldType): TemplateField {
  const used = new Set(definition.fields.map((f) => f.key));
  let number = 1;
  while (used.has('field' + number)) number++;
  const key = 'field' + number;
  const common = { key, label: names()[type] + ' ' + number, required: false };
  if (type === 'choice') return { ...common, type, options: ['', ''] };
  if (type === 'subjects') {
    const targets = new Set(definition.fields.flatMap((field) => (field.type === 'subjects' ? [field.boardId] : [])));
    return { ...common, type, boardId: templateBoards(definition.body).find(({ id }) => !targets.has(id))?.id ?? '' };
  }
  return { ...common, type };
}

export function FieldMenu({ definition, tools }: { definition: TemplateDefinition; tools: EditorExtensionTools }) {
  const [failed, setFailed] = useState(false);
  const fields = definition.fields.filter((f) => f.type !== 'subjects');
  if (!fields.length) return null;
  return (
    <>
      <Menu
        title={m.tpl_gallery_insert_field()}
        trigger={
          <Button type="button" size="sm" variant="ghost" className={actionClass}>
            <Braces aria-hidden />
            {m.tpl_gallery_insert_field()}
          </Button>
        }
        entries={fields.map((field) => ({
          type: 'item' as const,
          label: `${field.label} · {{${field.key}}}`,
          disabled: !/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(field.key),
          onSelect: () => setFailed(!tools.insertText(`{{${field.key}}}`)),
        }))}
      />
      {failed ? <span role="alert">{m.tpl_gallery_position()}</span> : null}
    </>
  );
}

function FieldSettings({
  field,
  boards,
  update,
}: {
  field: TemplateField;
  boards: ReturnType<typeof templateBoards>;
  update: (field: TemplateField) => void;
}) {
  const defaults = m.tpl_gallery_default();
  const options =
    field.type === 'choice'
      ? [...new Set(field.options.filter((option) => option.trim()))].map((value) => ({ value, label: value }))
      : [];
  const targets = boards.map(({ id, board }, index) => ({
    value: id,
    label: `${index + 1}. ${board.title.trim() || boardNames()[board.kind]}`,
  }));
  const clear = () => {
    const { default: _, ...rest } = field;
    update(rest);
  };
  return (
    <div className="grid min-w-0 gap-3 py-3 text-sm">
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1">
          {m.tpl_gallery_question()}
          <Input
            value={field.label}
            maxLength={120}
            onChange={(e) => update({ ...field, label: e.currentTarget.value })}
          />
        </label>
        <label className="grid min-w-0 gap-1">
          {m.tpl_gallery_key()}
          <Input
            value={field.key}
            maxLength={48}
            autoCapitalize="off"
            spellCheck={false}
            onChange={(e) => update({ ...field, key: e.currentTarget.value })}
          />
        </label>
      </div>
      <label className="inline-flex min-h-8 w-fit items-center gap-2 pointer-coarse:min-h-11">
        <Checkbox checked={field.required} onCheckedChange={(required) => update({ ...field, required })} />
        {m.tpl_gallery_required()}
      </label>
      {field.type === 'choice' ? (
        <>
          <label className="grid gap-1">
            {m.tpl_gallery_options()}
            <Textarea
              rows={3}
              value={field.options.join('\n')}
              maxLength={6050}
              onChange={(e) => update({ ...field, options: e.currentTarget.value.split('\n') })}
            />
          </label>
          {options.length ? (
            <div className="flex flex-wrap items-center gap-2">
              <Select
                items={options}
                value={field.default ?? null}
                onValueChange={(value) => {
                  if (value !== null) update({ ...field, default: value });
                }}
              >
                <SelectTrigger aria-label={defaults} className="max-w-full">
                  <SelectValue placeholder={defaults} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {options.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {field.default ? (
                <Button type="button" variant="ghost" onClick={clear}>
                  {m.library_remove()}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : field.type === 'text' ? (
        <label className="grid gap-1">
          {defaults}
          <Textarea
            rows={2}
            maxLength={2000}
            value={field.default ?? ''}
            onChange={(e) => (e.currentTarget.value ? update({ ...field, default: e.currentTarget.value }) : clear())}
          />
        </label>
      ) : field.type === 'subject' ? (
        <>
          <span>{defaults}</span>
          <SubjectSelection
            ids={field.default ? [field.default] : []}
            limit={1}
            update={(ids) => (ids[0] ? update({ ...field, default: ids[0] }) : clear())}
          />
        </>
      ) : (
        <>
          <Select
            items={targets}
            value={field.boardId || null}
            onValueChange={(value) => {
              if (value) update({ ...field, boardId: value });
            }}
          >
            <SelectTrigger aria-label={m.tpl_gallery_target()} className="max-w-full">
              <SelectValue placeholder={m.tpl_gallery_target()} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {targets.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <span>{defaults}</span>
          <SubjectSelection
            ids={field.default ?? []}
            limit={boardItemLimit - (boards.find(({ id }) => id === field.boardId)?.board.items.length ?? 0)}
            update={(ids) => (ids.length ? update({ ...field, default: ids }) : clear())}
          />
        </>
      )}
    </div>
  );
}

export function TemplateFields({
  definition,
  change,
}: {
  definition: TemplateDefinition;
  change: (fields: TemplateField[]) => void;
}) {
  const { fields } = definition;
  let boards: ReturnType<typeof templateBoards> = [];
  try {
    boards = templateBoards(definition.body);
  } catch {
    /* The editor shows the document size error. */
  }
  function move(index: number, step: number) {
    const next = fields.slice();
    next.splice(index, 1);
    next.splice(index + step, 0, fields[index]!);
    change(next);
  }
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {m.tpl_gallery_fields()} · {fields.length}/32
        </h3>
        <Menu
          title={m.tpl_gallery_add_field()}
          trigger={
            <Button type="button" variant="outline" size="sm" className={actionClass} disabled={fields.length >= 32}>
              <Plus aria-hidden />
              {m.tpl_gallery_add_field()}
            </Button>
          }
          entries={(Object.keys(names()) as FieldType[]).map((type) => ({
            type: 'item' as const,
            label: names()[type],
            disabled: type === 'subjects' && !boards.length,
            onSelect: () => change([...fields, createField(definition, type)]),
          }))}
        />
      </div>
      <p className="text-sm leading-6 text-muted-foreground">{m.tpl_gallery_fields_help({ example: '{{field1}}' })}</p>
      <div className="divide-y">
        {fields.map((field, index) => (
          <details key={index} open={index === fields.length - 1} className="py-1.5">
            <NativeDisclosureSummary className="cursor-pointer py-2 text-sm font-medium wrap-anywhere">
              {field.label} · {field.type === 'subjects' ? names().subjects : `{{${field.key}}}`}
            </NativeDisclosureSummary>
            <FieldSettings
              field={field}
              boards={boards}
              update={(next) => change(fields.map((value, i) => (i === index ? next : value)))}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                className="pointer-coarse:size-11"
                aria-label={m.editor_preferences_move_up()}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp aria-hidden />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                className="pointer-coarse:size-11"
                aria-label={m.editor_preferences_move_down()}
                disabled={index === fields.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown aria-hidden />
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className={actionClass}
                onClick={() => change(fields.filter((_, i) => i !== index))}
              >
                {m.library_remove()}
              </Button>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
