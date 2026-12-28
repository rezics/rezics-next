import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Download, Upload } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { exportCopy } from './manuscript-export-copy';
import type { ManuscriptReview } from './manuscript-export-job';
import { sectionName, type ManuscriptFormat } from './manuscript-export-text';
import { SectionText } from './manuscript-section-text';
import { selectionCopy } from './manuscript-selection-copy';
import { compareSelection, selectionFile, selectionIndex, type SelectionComparison } from './manuscript-selection-file';

type Props = {
  locale: Locale;
  format: ManuscriptFormat;
  review: ManuscriptReview;
  excluded: Set<number>;
  order: number[] | undefined;
  busy: boolean;
  onSelection(action: Blob | (() => void)): void;
  onReturn(): void;
  onClear(): void;
  onOrder(numbers?: number[]): void;
  onApply(numbers: number[], flat: boolean): void;
  children: ReactNode;
};

const size = 6;

export function SelectionOrder({
  locale,
  review,
  format,
  excluded,
  order,
  busy,
  onSelection,
  onReturn,
  onClear,
  onOrder,
  onApply,
  children,
}: Props) {
  const copy = selectionCopy[locale];
  const labels = exportCopy[locale];
  const index = useMemo(() => selectionIndex(review), [review]);
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<'invalid' | 'wrong' | 'limit'>();
  const [proposal, setProposal] = useState<SelectionComparison>();
  const [omit, setOmit] = useState(new Set<number>());
  const [changes, setChanges] = useState(false);
  const [page, setPage] = useState(1);
  const [moving, setMoving] = useState<number>();
  const [target, setTarget] = useState('');
  const disabled = busy || loading;
  const numbers = order ?? Array.from(index.byNumber.keys()).filter((number) => !excluded.has(number));
  const blocked = numbers.length !== review.chapters - excluded.size || numbers.some((n) => !index.byNumber.has(n));
  const matches = proposal?.matches ?? [];
  const changed = matches.filter((match) => match.changed);
  const missing = matches.filter((match) => !match.row).length;
  const picked = matches.flatMap(({ row }) => (row && !omit.has(row.number) ? [row.number] : []));
  const flat = proposal ? proposal.flat || picked.some((number, i) => i > 0 && number < picked[i - 1]!) : !!order;
  const visible = changes ? changed : matches;
  const count = proposal ? visible.length : numbers.length;
  const start = (page - 1) * size;
  const destination = Number(target);
  const valid = /^[1-9]\d*$/u.test(target) && destination <= count && destination !== moving;

  useLayoutEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }, [proposal]);

  function reset() {
    setPage(1);
    setMoving(undefined);
    setChanges(false);
    setProblem(undefined);
  }

  async function load(file: File) {
    reset();
    onClear();
    setLoading(true);
    const result = await compareSelection(file, index);
    setLoading(false);
    if (typeof result === 'string') return setProblem(result);
    setOmit(new Set(result.matches.flatMap(({ row, revised }) => (row && revised ? [row.number] : []))));
    setProposal(result);
  }

  function move(position: number) {
    if (!valid) return;
    const next = [...numbers];
    next.splice(destination - 1, 0, next.splice(position - 1, 1)[0]!);
    onOrder(next);
    setPage(Math.ceil(destination / size));
    setMoving(undefined);
    requestAnimationFrame(() => {
      heading.current?.parentElement
        ?.querySelector<HTMLButtonElement>('[data-position="' + destination + '"]')
        ?.focus();
    });
  }

  return (
    <section className="grid min-w-0 gap-3">
      <h3 ref={heading} tabIndex={-1} className="work-title scroll-mt-36 text-xl outline-none">
        <bdi>{review.title}</bdi>
      </h3>
      {proposal ? (
        <>
          <p>{copy.compare}</p>
          <div role="status" className="grid gap-1">
            <strong>
              {labels.selected} · {picked.length} / {matches.length}
            </strong>
            {proposal.outline && <p>{copy.outline}</p>}
            {proposal.opening && <p>{copy.opening}</p>}
            {!!missing && (
              <p>
                {copy.unmatched} · {missing}
              </p>
            )}
            {flat && <p>{copy.flat}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              className="ui-control"
              disabled={busy || !picked.length}
              onClick={() => onSelection(() => onApply(picked, flat))}
            >
              {copy.use} · {picked.length}
            </Button>
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              disabled={busy}
              onClick={() => {
                reset();
                onClear();
                setProposal(undefined);
              }}
            >
              {m.action_cancel({}, { locale })}
            </Button>
            {changed.length > 0 && changed.length < matches.length && (
              <Button
                type="button"
                className="ui-control"
                variant="ghost"
                aria-pressed={changes}
                disabled={busy}
                onClick={() => {
                  setPage(1);
                  setChanges(!changes);
                }}
              >
                {copy.changes} · {changed.length}
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="text-muted-foreground">{copy.privacy}</p>
          <input
            type="file"
            accept=".json"
            hidden
            ref={input}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void load(file);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={disabled}
              onClick={() => input.current?.click()}
            >
              <Upload aria-hidden />
              {copy.open}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={disabled || blocked || !count}
              onClick={() => {
                setProblem(undefined);
                const file = selectionFile(index, numbers, flat);
                if (file) onSelection(file);
                else setProblem('limit');
              }}
            >
              <Download aria-hidden />
              {copy.save}
            </Button>
          </div>
          {problem && <p role="alert">{copy[problem]}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>
              {copy.sequence} · {review.chapters - excluded.size}
            </strong>
            <Button type="button" className="ui-control" disabled={disabled} onClick={onReturn}>
              {labels.edit}
            </Button>
          </div>
          {blocked ? (
            <p role="alert">{labels.blocked}</p>
          ) : !count ? (
            <p>{labels.required}</p>
          ) : (
            <div className="flex flex-wrap items-center gap-x-2">
              <span className="flex-1">{flat ? copy.flat : copy.default}</span>
              {flat && (
                <Button
                  type="button"
                  className="ui-control"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => {
                    reset();
                    onOrder();
                  }}
                >
                  {copy.reset}
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {children}
      {!proposal && blocked ? null : (
        <>
          <div className="flex min-w-0 border-y">
            <SectionText row={index.opening} locale={locale} format={format} />
          </div>
          <CataloguePageNavigation
            page={page}
            pages={Math.ceil(count / size)}
            onPageChange={(next) => {
              setPage(next);
              setMoving(undefined);
            }}
            disabled={disabled}
            labels={{
              navigation: copy.sequence,
              previous: m.search_window_previous({}, { locale }),
              next: m.search_window_next({}, { locale }),
              page: (page) => m.library_window_number({ page }, { locale }),
            }}
          />
          <ol className="divide-y">
            {proposal
              ? visible.slice(start, start + size).map(({ prior, row, revised, changed }) => (
                  <li key={prior.occurrenceId} className="grid min-w-0 gap-1 py-2">
                    {changed && (
                      <p className="text-muted-foreground">
                        {copy.saved} ·{' '}
                        <bdi>
                          {prior.number}. {prior.title}
                        </bdi>
                        {prior.language && ' · ' + prior.language}
                      </p>
                    )}
                    {!row ? (
                      <p>{copy.unmatched}</p>
                    ) : (
                      <>
                        {revised && <p>{copy.revised}</p>}
                        <div className="flex min-w-0 items-start">
                          <label className="ui-touch-target flex min-h-13 w-11 shrink-0 items-center justify-center">
                            <Checkbox
                              aria-label={labels.include + ' · ' + sectionName(row, format)}
                              disabled={busy}
                              checked={!omit.has(row.number)}
                              onCheckedChange={(include) => {
                                const next = new Set(omit);
                                if (include) next.delete(row.number);
                                else next.add(row.number);
                                setOmit(next);
                              }}
                            />
                          </label>
                          <SectionText row={row} locale={locale} format={format} />
                        </div>
                      </>
                    )}
                  </li>
                ))
              : numbers.slice(start, start + size).map((number, i) => {
                  const row = index.byNumber.get(number)!;
                  const position = start + i + 1;
                  const label = sectionName(row, format);
                  return (
                    <li key={number} className="grid min-w-0">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="min-w-8 border-e pe-2 text-center font-medium text-muted-foreground tabular-nums">
                          {position}
                        </span>
                        <SectionText row={row} locale={locale} format={format} />
                        {count > 1 && (
                          <Dialog
                            open={moving === position}
                            onOpenChange={(open) => {
                              setMoving(open ? position : undefined);
                              setTarget('');
                            }}
                          >
                            <DialogTrigger
                              render={
                                <Button
                                  type="button"
                                  className="ui-control"
                                  variant="ghost"
                                  disabled={disabled}
                                  data-position={position}
                                  aria-label={m.studio_book_move_to({}, { locale }) + ' ' + label}
                                />
                              }
                            >
                              {m.studio_book_move_to({}, { locale })}
                            </DialogTrigger>
                            <DialogContent className="gap-3">
                              <DialogTitle>
                                {m.studio_book_move_to({}, { locale })} · <bdi>{label}</bdi>
                              </DialogTitle>
                              <form
                                className="flex flex-wrap items-end gap-2 pb-3"
                                onSubmit={(event) => {
                                  event.preventDefault();
                                  move(position);
                                }}
                              >
                                <label className="grid gap-1">
                                  {copy.sequence} · 1–{count}
                                  <Input
                                    autoFocus
                                    autoComplete="off"
                                    inputMode="numeric"
                                    maxLength={4}
                                    aria-invalid={!!target && !valid}
                                    value={target}
                                    className="w-24"
                                    onChange={(event) => setTarget(event.target.value)}
                                  />
                                </label>
                                <Button type="submit" className="ui-control" disabled={disabled || !valid}>
                                  {m.editor_apply({}, { locale })}
                                </Button>
                              </form>
                            </DialogContent>
                          </Dialog>
                        )}
                      </div>
                    </li>
                  );
                })}
          </ol>
        </>
      )}
    </section>
  );
}
