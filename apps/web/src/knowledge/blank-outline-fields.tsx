import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId } from 'react';
import { Square } from 'lucide-react';
import { choosePrompt, type Outline } from './blank-outline';
import type { outlineCopy } from './blank-outline-copy';

export function OutlineFields({
  outline,
  copy,
  disabled,
  change,
}: {
  outline: Outline;
  copy: typeof outlineCopy.en;
  disabled: boolean;
  change: (next: Outline) => void;
}) {
  const promptId = useId();
  const choosing = outline.step === 'choose';
  return (
    <div className="divide-y divide-border">
      {outline.rows.map((row, index) => {
        if (!choosing && !row.selected) return null;
        const locked = row.parent !== undefined && !outline.rows[row.parent]!.selected;
        const caption = (
          <>
            <span className="text-xs text-muted-foreground">
              {row.level ? 'H' + row.level : copy.task} · {index + 1}
            </span>
            <bdi className={row.level ? 'font-semibold' : undefined}>{row.label}</bdi>
          </>
        );
        const style = { paddingInlineStart: Math.min(row.depth, 5) * 12 };
        return choosing ? (
          <label
            key={index}
            style={style}
            className="flex min-h-11 items-center gap-3 py-2 has-disabled:text-muted-foreground"
          >
            <Checkbox
              aria-labelledby={promptId + index}
              disabled={disabled || locked}
              checked={row.selected}
              onCheckedChange={(value) => change({ ...outline, rows: choosePrompt(outline.rows, index, !!value) })}
            />
            <span id={promptId + index} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              {caption}
            </span>
          </label>
        ) : (
          <label key={index} style={style} className="block space-y-1.5 py-2">
            <span className="flex flex-wrap items-baseline gap-x-2">
              {!row.level && <Square aria-hidden className="size-4 self-center" />}
              {caption}
            </span>
            <Textarea
              className="min-h-11"
              rows={1}
              autoComplete="off"
              placeholder={copy.answer}
              maxLength={4096}
              disabled={disabled}
              value={row.answer}
              onChange={(event) => {
                const rows = outline.rows.slice();
                rows[index] = { ...row, answer: event.currentTarget.value };
                change({ ...outline, rows });
              }}
            />
          </label>
        );
      })}
    </div>
  );
}
