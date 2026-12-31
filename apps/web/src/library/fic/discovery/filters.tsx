import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Plus, X } from 'lucide-react';
import { FilterButton } from '@rezics/ui/filter-panel';
import { getLocale } from '../../../paraglide/runtime.js';
import { useState } from 'react';
import { readingStatuses } from '../model';
import type { Labels } from './copy';
import { clauseLimit, fields, initialFilter, validFilter, type Filter, type Clause } from './match';

const emptyClause: Clause = { field: 'fandom', mode: 'include', value: '' };

export function filterTerms(t: Labels, filter: Filter) {
  const { clauses, min, max, readingStatus, completion, warnings, ready } = filter;
  return [
    ...clauses.map((line) => t[line.mode] + ' · ' + t[line.field] + ' · ' + line.value),
    min && t.words + ' ≥ ' + min,
    max && t.words + ' ≤ ' + max,
    readingStatus && t.readingStatus + ' · ' + t[readingStatus],
    completion && t.completion + ' · ' + t[completion],
    warnings && (warnings === 'recorded' ? t.recorded : t.noWarnings),
    ready && t.boundary,
    !filter.review && t.only,
  ].filter(Boolean);
}

export function Filters({ t, filter, apply }: { t: Labels; filter: Filter; apply: (value: Filter) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filter);
  const [issue, warn] = useState(false);
  function patch(patch: Partial<Filter>) {
    setDraft({ ...draft, ...patch });
    warn(false);
  }
  const rows = draft.clauses.length ? draft.clauses : [emptyClause];
  const size = filterTerms(t, filter).length;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setDraft(filter);
          warn(false);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={<FilterButton label={t.filters} count={size ? size.toLocaleString(getLocale()) : undefined} />}
      />
      <DialogContent
        showCloseButton={false}
        className="max-h-[92dvh] min-w-0 gap-2 overflow-y-auto p-4 wrap-anywhere sm:max-w-2xl sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DialogTitle>{t.filters}</DialogTitle>
          <Button
            type="button"
            variant="ghost"
            className="ui-control-sm"
            onClick={() => patch({ ...initialFilter(draft.origin), text: draft.text })}
          >
            {t.clear}
          </Button>
        </div>
        <form
          className="min-w-0 space-y-3 text-sm"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            const result = rows.length === 1 && !rows[0]!.value.trim() ? { ...draft, clauses: [] } : draft;
            if (!validFilter(result)) return warn(true);
            apply(result);
            setOpen(false);
          }}
        >
          <p className="text-sm text-muted-foreground">{t.exact}</p>
          <div className="min-w-0 space-y-2">
            {rows.map((line, index) => {
              function update(part: Partial<Clause>) {
                patch({ clauses: rows.map((value, i) => (i === index ? { ...line, ...part } : value)) });
              }
              const position = ' · ' + (index + 1);
              return (
                <div
                  key={index}
                  className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_auto] gap-1.5 max-[365px]:grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[7.5rem_11rem_minmax(0,1fr)_auto]"
                >
                  <ChoiceField<Clause['mode']>
                    wrap
                    aria-label={t.include + ' / ' + t.exclude + position}
                    items={[
                      { value: 'include', label: t.include },
                      { value: 'exclude', label: t.exclude },
                    ]}
                    value={line.mode}
                    onValueChange={(mode) => update({ mode })}
                  />
                  <ChoiceField
                    wrap
                    className="max-[365px]:col-span-2"
                    aria-label={t.filters + position}
                    items={fields.map((value) => ({ value, label: t[value] }))}
                    value={line.field}
                    onValueChange={(field) => update({ field })}
                  />
                  <Input
                    className="ui-control col-span-3 min-w-0 max-[365px]:col-span-2 sm:col-span-1"
                    value={line.value}
                    placeholder={t[line.field]}
                    aria-label={t[line.field] + position}
                    maxLength={160}
                    onChange={(event) => update({ value: event.target.value })}
                  />
                  <Button
                    type="button"
                    size="icon"
                    className="ui-control col-start-3 row-start-1 max-[365px]:col-start-2 sm:col-start-4"
                    variant="ghost"
                    aria-label={t.remove + position}
                    onClick={() => patch({ clauses: rows.filter((_, i) => i !== index) })}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
              );
            })}
            {rows.length < clauseLimit && (
              <Button
                type="button"
                variant="ghost"
                className="ui-control-sm"
                disabled={!rows[rows.length - 1]!.value.trim()}
                onClick={() => patch({ clauses: [...rows, { ...emptyClause, field: 'tags' }] })}
              >
                <Plus aria-hidden />
                {t.addField}
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-3">
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <ChoiceField<Filter['readingStatus']>
                label={t.readingStatus}
                wrap
                items={[
                  { value: '', label: t.any },
                  { value: 'later', label: t.later },
                  ...readingStatuses.map((value) => ({ value, label: t[value] })),
                ]}
                value={draft.readingStatus}
                onValueChange={(readingStatus) => patch({ readingStatus })}
              />
            </div>
            <ChoiceField<Filter['completion']>
              label={t.completion}
              wrap
              items={[
                { value: '', label: t.any },
                { value: 'complete', label: t.complete },
                { value: 'ongoing', label: t.ongoing },
              ]}
              value={draft.completion}
              onValueChange={(completion) => patch({ completion })}
            />
            <ChoiceField<Filter['warnings']>
              label={t.warnings}
              wrap
              items={[
                { value: '', label: t.any },
                { value: 'recorded', label: t.recorded },
                { value: 'none', label: t.noWarnings },
              ]}
              value={draft.warnings}
              onValueChange={(warnings) => patch({ warnings })}
            />
          </div>
          <fieldset className="space-y-1">
            <legend>{t.words}</legend>
            <div className="grid grid-cols-2 gap-3">
              {(['min', 'max'] as const).map((key) => (
                <Input
                  key={key}
                  className="ui-control"
                  aria-label={t.words + ' · ' + t[key]}
                  inputMode="numeric"
                  maxLength={10}
                  placeholder={t[key]}
                  value={draft[key]}
                  onChange={(event) => patch({ [key]: event.target.value.trim() })}
                />
              ))}
            </div>
          </fieldset>
          <div>
            {(['ready', 'review'] as const).map((key) => (
              <label key={key} className="flex min-h-11 items-center gap-2">
                <Checkbox checked={draft[key]} onCheckedChange={(value) => patch({ [key]: value })} />
                {key === 'ready' ? t.boundary : t.review}
              </label>
            ))}
          </div>
          {issue && (
            <p role="alert" className="text-destructive">
              {t.invalid}
            </p>
          )}
          <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-background pt-3">
            <DialogClose render={<Button type="button" className="ui-control" variant="outline" />}>
              {t.cancel}
            </DialogClose>
            <Button type="submit" className="ui-control">
              {t.apply}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
