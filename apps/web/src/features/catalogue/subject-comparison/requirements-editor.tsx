import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { ListChecks } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Pair } from './model';
import { requirementChoices } from './requirements';

type Props = {
  pair: Pair;
  locale: string;
  needs: string | undefined;
  input: string;
  apply: (value: string) => void;
};

export function RequirementsEditor(props: Props) {
  const { needs, input, locale, pair } = props;
  if (!needs && !pair.left.fields && !pair.right.fields) return null;
  const o = { locale: locale as never };
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            type="button"
            id={needs ? input : undefined}
            variant={needs ? 'default' : 'outline'}
            className="ui-control-sm"
          />
        }
      >
        <ListChecks aria-hidden />
        {needs ? m.subject_compare_need_edit({}, o) : m.subject_compare_needs({}, o)}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[92dvh] grid-rows-[auto_minmax(0,1fr)_auto] p-4 sm:max-w-xl sm:p-6"
      >
        <Draft {...props} />
      </DialogContent>
    </Dialog>
  );
}

function Draft({ pair, needs, locale, apply }: Props) {
  const o = { locale: locale as never };
  const [choices] = useState(() => requirementChoices(pair, locale, needs));
  const [draft, edit] = useState(() =>
    Object.fromEntries(choices.map(({ code, selectedValue }) => [code, selectedValue ?? 'skip'])),
  );
  const selection = choices.flatMap(({ code }) => {
    const value = draft[code];
    return value === 'skip' ? [] : [value ? code + '.' + value : code];
  });
  return (
    <>
      <div className="space-y-2">
        <DialogTitle>{m.subject_compare_needs({}, o)}</DialogTitle>
        <DialogDescription>{m.subject_compare_need_help({}, o)}</DialogDescription>
      </div>
      <div className="grid min-h-0 gap-3 overflow-y-auto p-1">
        {choices.map(({ code, label, options, selectedValue, row }) => (
          <div key={code} className="grid min-w-0 items-center gap-1 sm:grid-cols-[2fr_3fr]">
            <span lang={label.lang} className="text-sm font-medium wrap-anywhere">
              {label.text}
              {!options.length && (
                <span className="ms-2 font-normal text-muted-foreground">{m.subject_compare_need_unknown({}, o)}</span>
              )}
            </span>
            <ChoiceField
              aria-label={label.text}
              wrap
              items={[
                { value: 'skip', label: m.subject_compare_need_skip({}, o) },
                {
                  value: '',
                  label: m.subject_compare_need_show({}, o),
                },
                ...(selectedValue && !row.requirement.key
                  ? [{ value: selectedValue, label: m.subject_compare_need_gone({}, o) }]
                  : []),
                ...options,
              ]}
              value={draft[code]}
              onValueChange={(value) => edit((previous) => ({ ...previous, [code]: value }))}
            />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <DialogClose render={<Button type="button" variant="outline" className="ui-control" />}>
          {m.action_cancel({}, o)}
        </DialogClose>
        <DialogClose
          disabled={!selection.length}
          render={<Button type="button" className="ui-control" />}
          onClick={() => apply(selection.join('-'))}
        >
          {m.subject_compare_title({}, o)}
        </DialogClose>
      </div>
    </>
  );
}
