import {
  pageClassificationLimits as limits,
  pageOptionRestricted,
  type PageField,
  type PageOption,
} from '@rezics/blog';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { NameInput } from './option-editor';
import { optionText, Toggle } from './options';

export function summary(field: PageField) {
  return [
    field.required ? m.rfm_required() : m.rfm_optional(),
    field.maximum > field.options.length
      ? m.rfm_maximum() + ' ' + field.maximum
      : m.rfm_limit({ maximum: field.maximum, total: field.options.length }),
  ].join(' · ');
}

export function FieldEditor({
  field,
  total,
  duplicate,
  saved,
  ready,
  change,
  edit,
  review,
  cancel,
}: {
  field: PageField;
  total: number;
  duplicate: boolean;
  saved: boolean;
  ready: boolean;
  change: (patch: Partial<PageField>) => void;
  edit: (option: PageOption) => void;
  review: (remove: boolean) => void;
  cancel: () => void;
}) {
  const [blocked, setBlocked] = useState<string>();
  const needsOpen =
    field.required && field.options.length > 0 && field.options.every((item) => pageOptionRestricted(field, item));
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) review(false);
      }}
    >
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <NameInput
          label={m.rfm_name()}
          value={field.name}
          duplicate={duplicate}
          onChange={(name) => change({ name })}
        />
        <ChoiceField
          label={m.rfm_maximum()}
          value={String(field.maximum)}
          items={Array.from({ length: limits.maximum }, (_, index) => ({ value: String(index + 1), label: index + 1 }))}
          onValueChange={(next) => change({ maximum: Number(next) })}
        />
      </div>
      <Toggle checked={field.required} onChange={(required) => change({ required })}>
        {m.rfm_required()}
      </Toggle>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <h4 className="font-medium">
          {m.rfm_options()} · {field.options.length}
        </h4>
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={total >= limits.options}
          onClick={() => edit({ id: crypto.randomUUID(), label: '', managerOnly: false })}
        >
          {m.rfm_add_option()}
        </Button>
      </div>
      {total >= limits.options && (
        <p role="status" className="text-sm">
          {m.blog_webfields_full({ limit: limits.options })}
        </p>
      )}
      {needsOpen && (
        <p role="status" className="text-sm text-destructive">
          {m.rfm_open_choice()}
        </p>
      )}
      <ul>
        {field.options.map((item) => {
          const hasChildren = field.options.some((other) => other.parentId === item.id);
          return (
            <ListRow key={item.id} className="flex min-w-0 flex-wrap items-center gap-2 py-1.5">
              <div className="min-w-0 flex-1 basis-36 text-sm">
                {optionText(field, item, true)}
                {hasChildren && blocked === item.id && (
                  <p role="status" className="text-xs text-muted-foreground">
                    {m.blog_webfields_parent()}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control-sm"
                  aria-label={m.rfm_edit_named({ name: item.label })}
                  onClick={() => edit(item)}
                >
                  {m.rfm_edit()}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control-sm min-w-11 text-muted-foreground hover:text-destructive"
                  aria-label={m.rfm_remove_named({ name: item.label })}
                  aria-disabled={hasChildren}
                  aria-description={hasChildren ? m.blog_webfields_parent() : undefined}
                  onClick={() =>
                    hasChildren
                      ? setBlocked(item.id)
                      : change({ options: field.options.filter((option) => option.id !== item.id) })
                  }
                >
                  <Trash2Icon aria-hidden />
                </Button>
              </div>
            </ListRow>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="ui-control" disabled={!ready}>
          {m.rfm_review()}
        </Button>
        <Button type="button" className="ui-control" variant="outline" onClick={cancel}>
          {m.action_cancel()}
        </Button>
        {saved && (
          <Button
            type="button"
            className="ui-control ms-auto text-destructive"
            variant="ghost"
            onClick={() => review(true)}
          >
            {m.blog_webfields_remove()}
          </Button>
        )}
      </div>
    </form>
  );
}
