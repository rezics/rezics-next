import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRightIcon, DownloadIcon } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../../search/catalogue-page-navigation';
import { downloadLocalBlob } from '../../../shell/local-download';
import { subjectHref } from '../../../subject/subject-href';
import { shelfColumnLabel } from '../shelf-column-label';
import { shelfSelectionLimit } from '../shelf-selection';
import { checkInventory, type Source } from './check';
import { initialOptions, invalidCell, inventoryFile, literal, optional, projected, type Option } from './csv';
import { inventoryLabels } from './labels';

type Props = Source & { columns: string | undefined; locale: string };
const size = 3;

// The selection bar moves actions into a menu at compact widths. Keep the review outside
// that replaceable trigger so rotating the device cannot reset private column choices.
export function useShelfInventory(source: Source | null, locale: string, columns: string | undefined) {
  const [review, setReview] = useState<Props | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const copy = inventoryLabels(locale);
  const open = !!source && !!review && review.current();
  useLayoutEffect(() => {
    if (!open && review) setReview(null);
  }, [open, review]);
  if (!source || !source.targets.length) return null;
  return {
    action: (
      <Button
        ref={trigger}
        variant="outline"
        className="ui-control"
        aria-haspopup="dialog"
        disabled={!source.current()}
        onClick={() => source.current() && setReview({ ...source, locale, columns })}
      >
        <DownloadIcon aria-hidden />
        {copy.start}
      </Button>
    ),
    dialog: (
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => !next && setReview(null)}
        finalFocus={() => trigger.current ?? false}
        title={copy.title}
        description={copy.about}
        closeLabel={m.library_loans_close()}
        className="sm:max-w-2xl gap-3"
      >
        {open && review && <Preview {...review} />}
      </ResponsiveDialog>
    ),
  };
}

function Preview(props: Props) {
  const { targets, locale } = props;
  const copy = inventoryLabels(locale);
  const [fields, setFields] = useState(() => initialOptions(props.columns));
  const [excluded, setExcluded] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [unverified, setUnverified] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [checking, setChecking] = useState(false);
  const request = useRef<AbortController | null>(null);
  const first = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);
  const label = (key: Option) => (key === 'edition' ? copy.edition : shelfColumnLabel(key));
  const chosen = targets.filter((target) => !excluded.includes(target.entry.subjectId));
  const rows = chosen.flatMap((target) => (target.inventory ? [target.inventory] : []));
  const invalid = (target: Source['targets'][number]) =>
    !target.entry.incarnationId || !target.inventory || projected(target.inventory, fields).some(invalidCell);
  const flagged = rows.some((row) =>
    projected(row, fields).some((value) => !invalidCell(value) && literal(value) !== value),
  );
  const blocked = chosen.find(invalid);
  const jump = (next: number) => {
    setPage(next);
    requestAnimationFrame(() => first.current?.focus());
  };
  async function download() {
    if (!props.current() || request.current || !chosen.length || chosen.length > shelfSelectionLimit || blocked) return;
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setNotice('');
    try {
      const missing = await checkInventory({ ...props, targets: chosen }, fields, controller.signal);
      if (controller.signal.aborted || !props.current() || !missing) return;
      setUnverified(missing);
      if (missing.length) {
        setNotice(copy.retry);
        jump(1 + Math.floor(targets.findIndex((target) => target.entry.subjectId === missing[0]) / size));
        return;
      }
      downloadLocalBlob(inventoryFile(rows, fields), 'rezics-shelf.csv');
      setNotice(m.library_export_downloaded());
    } catch {
      if (!controller.signal.aborted && props.current()) setNotice(copy.failed);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setChecking(false);
    }
  }
  const start = (page - 1) * size;
  return (
    <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
      <fieldset disabled={checking} className="min-w-0">
        <legend className="font-medium">{m.library_columns()}</legend>
        <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-3">
          {optional.map((key) => (
            <label key={key} className="ui-control flex cursor-pointer items-center gap-2">
              <Checkbox
                checked={fields.includes(key)}
                onCheckedChange={(value) => {
                  setNotice('');
                  setFields(optional.filter((field) => (field === key ? value === true : fields.includes(field))));
                }}
              />
              {label(key)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="text-muted-foreground">
        <p>{copy.guide}</p>
        {flagged && <p>{copy.literal}</p>}
      </div>
      <div
        ref={first}
        tabIndex={-1}
        className="scroll-m-4 space-y-1 rounded-md focus-visible:outline-2 focus-visible:outline-ring"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span aria-live="polite" className="font-medium tabular-nums">
            {m.library_selection_count({ count: chosen.length })}
          </span>
          <Button
            className="ui-control"
            focusableWhenDisabled
            disabled={!chosen.length || !!blocked || checking || !props.current()}
            onClick={download}
          >
            <DownloadIcon aria-hidden />
            {checking ? copy.check : copy.download}
          </Button>
        </div>
        {blocked && (
          <p role="alert" className="text-destructive">
            {blocked.title} · {copy.invalid}
          </p>
        )}
        <p role="status" className="empty:hidden">
          {notice}
        </p>
      </div>
      <ol start={start + 1} className="divide-y border-y">
        {targets.slice(start, start + size).map(({ entry, inventory: row, title }, index) => {
          const id = entry.subjectId;
          const included = !excluded.includes(id);
          return (
            <li key={id} className="py-2">
              <div className="flex items-start justify-between gap-2">
                <label className="ui-control flex min-w-0 cursor-pointer items-center gap-2 font-medium">
                  <Checkbox
                    disabled={checking}
                    checked={included}
                    onCheckedChange={(value) => {
                      setNotice('');
                      setExcluded(value === true ? excluded.filter((other) => other !== id) : [...excluded, id]);
                    }}
                  />
                  <span className="text-xs text-muted-foreground tabular-nums">{start + index + 1}</span>
                  <bdi className="min-w-0 whitespace-pre-wrap">{row ? literal(row.title) : title}</bdi>
                </label>
                {row && !invalidCell(row.title) && (
                  <a
                    href={subjectHref({ id, label: row.title }, locale).href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ui-touch-target inline-flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <ArrowUpRightIcon className="size-4" aria-hidden />
                    <span className="sr-only">
                      {title} · {id}
                    </span>
                  </a>
                )}
              </div>
              <p className="font-mono text-xs text-muted-foreground">{id}</p>
              {included && row && (
                <dl className="mt-1 grid gap-x-3 gap-y-1 text-xs sm:grid-cols-3">
                  {fields.map((key) => (
                    <div key={key} className="min-w-0">
                      <dt className="inline text-muted-foreground sm:block">{label(key)} </dt>
                      <dd className="inline whitespace-pre-wrap tabular-nums">
                        <bdi>{literal(row[key]) || '—'}</bdi>
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {included && unverified.includes(id) && (
                <p className="mt-1 text-destructive">{m.library_subject_unavailable()}</p>
              )}
            </li>
          );
        })}
      </ol>
      {targets.length > size && (
        <CataloguePageNavigation
          page={page}
          pages={Math.ceil(targets.length / size)}
          onPageChange={jump}
          disabled={checking}
          labels={{
            navigation: copy.title,
            previous: m.library_import_previous_page(),
            next: m.library_next_page(),
            page: (number) => m.library_import_numbered_page({ number }),
          }}
        />
      )}
    </div>
  );
}
