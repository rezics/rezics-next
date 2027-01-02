import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Download } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { audienceLabel, type RecordAudience } from '../../library/record-audience';
import { m } from '../../paraglide/messages.js';
import { downloadReviewedText, type TransferNotice } from '../../shell/reviewed-text';
import { reviewCopyLabels } from './review-copy-labels';
import {
  changedChoices,
  staleChoices,
  copyLimit,
  copyText,
  type Choice,
  type CopyReader,
  type Item,
  type Source,
  type Window,
} from './review-copy';

type Props = {
  locale: string;
  audience: RecordAudience | undefined;
  read: CopyReader;
  current: () => boolean;
};
const control = 'ui-control h-auto max-w-full py-2 whitespace-normal';
const first: Source = { kind: 'ratings', cursor: null, target: null };

export function ReviewCopyDialog(props: Props) {
  const [step, setStep] = useState<'choose' | 'review'>();
  const trigger = useRef<HTMLButtonElement>(null);
  const labels = reviewCopyLabels(props.locale);
  const preview = step === 'review';
  return (
    <>
      <Button
        ref={trigger}
        variant="outline"
        className={control}
        aria-haspopup="dialog"
        onClick={() => props.current() && setStep('choose')}
      >
        <Download aria-hidden />
        {labels.start}
      </Button>
      <ResponsiveDialog
        open={!!step}
        onOpenChange={(next) => !next && setStep(undefined)}
        title={preview ? labels.preview : labels.start}
        description={preview ? labels.privacy : labels.choose}
        closeLabel={m.library_loans_close()}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-2xl gap-3"
      >
        {step && <Picker {...props} preview={preview} changeStep={setStep} />}
      </ResponsiveDialog>
    </>
  );
}

type Visit = { source: Source; trail: PageTrail; seek: boolean };
type Lookup = Visit & { delay: number; seen: string[]; skipped: boolean };
const searchLimit = 4;
function Picker({
  locale,
  audience,
  current,
  read,
  preview,
  changeStep,
}: Props & {
  preview: boolean;
  changeStep: (step: 'choose' | 'review' | undefined) => void;
}) {
  const labels = reviewCopyLabels(locale);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [term, setTerm] = useState('');
  const [visit, setVisit] = useState<Visit>({ source: first, trail: startTrail(undefined), seek: false });
  const [page, setPage] = useState<Window>();
  const [transferring, setTransferring] = useState(false);
  const [lookup, setLookup] = useState<Lookup>();
  const [interrupted, setInterrupted] = useState<Lookup>();
  const busy = transferring || !!lookup;
  const composing = useRef(false);
  const [notice, setNotice] = useState<TransferNotice>('');
  const suggestCopy = typeof notice !== 'string';
  const [failed, setFailed] = useState(false);
  const [manual, setManual] = useState<{ text: string }>();
  const output = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<AbortController | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const { source, trail } = visit;
  const query = term.trim().toLocaleLowerCase(locale);
  const matches = (item: Item, address: Source, text: string) =>
    copyText({ source: address, item }).toLocaleLowerCase(locale).includes(text);
  const options = page?.rows.filter((item) => matches(item, source, query)) ?? [];
  const selected = new Set(choices.map(({ item }) => item.key));

  function begin() {
    pending.current?.abort();
    pending.current = new AbortController();
    return pending.current.signal;
  }

  function move(request: Visit, delay = 0) {
    if (!current()) return;
    pending.current?.abort();
    setNotice('');
    setFailed(false);
    setInterrupted(undefined);
    if (!request.seek) {
      setPage(undefined);
      setVisit(request);
    }
    setLookup({ ...request, delay, seen: [], skipped: false });
  }

  function nextPage(cursor: string, seek: boolean): Visit {
    return {
      source: { ...source, cursor },
      trail: advanceTrail(trail, source.cursor ?? undefined, cursor, 'next'),
      seek,
    };
  }

  function filter(value: string) {
    setTerm(value);
    if (!page || !current()) return;
    pending.current?.abort();
    setLookup(undefined);
    setInterrupted(undefined);
    setFailed(false);
    const text = value.trim().toLocaleLowerCase(locale);
    if (composing.current || !text || page.rows.some((item) => matches(item, source, text))) return;
    // A different term may match a window the previous search passed over.
    if (source.cursor) move({ source: { ...source, cursor: null }, trail: startTrail(undefined), seek: true }, 350);
    else if (page.next) move(nextPage(page.next, true), 350);
  }

  function stop(request: Lookup) {
    pending.current?.abort();
    setLookup(undefined);
    setInterrupted(request);
  }

  async function readWindow(request: Lookup) {
    if (!current()) return;
    const signal = begin();
    const { source: address, seen } = request;
    try {
      const result = await read(address, signal);
      if (signal.aborted || !current()) return;
      if (result === 'denied') return changeStep(undefined);
      if (
        result === 'unavailable' ||
        (result.next &&
          (result.next === address.cursor || seen.includes(result.next) || request.trail.prior.includes(result.next)))
      )
        throw new Error();
      const skipped = result.skipped || request.skipped;
      const stale = staleChoices(choices, address, result);
      if (stale.size) {
        setChoices(choices.filter(({ item }) => !stale.has(item.key)));
        setNotice(labels.changed);
      }
      if (
        request.seek &&
        result.next &&
        seen.length + 1 < searchLimit &&
        !result.rows.some((item) => matches(item, address, query))
      ) {
        setLookup({
          ...request,
          source: { ...address, cursor: result.next },
          seen: [...seen, address.cursor ?? ''],
          delay: 0,
          skipped,
        });
        return;
      }
      // The visible return addresses may no longer be consecutive.
      setVisit({ source: address, trail: seen.length ? { ...request.trail, page: null } : request.trail, seek: false });
      setPage({ ...result, skipped });
      setLookup(undefined);
    } catch {
      if (!signal.aborted && current()) {
        setFailed(true);
        stop(request);
      }
    }
  }

  useVisibleRead(lookup, lookup?.delay ?? null, () => {
    if (lookup) void readWindow(lookup);
  });
  useLayoutEffect(() => {
    move({ source: first, trail: startTrail(undefined), seek: false });
    return () => pending.current?.abort();
  }, []);

  useEffect(() => {
    list.current?.scrollTo(0, 0);
    if (preview) list.current?.focus();
  }, [page, preview, term]);

  function scope(kind: Source['kind'], target: string | null = null) {
    setTerm('');
    move({ source: { kind, target, cursor: null }, trail: startTrail(undefined), seek: false });
  }
  function toggle(item: Item) {
    if (!current() || busy) return;
    setNotice('');
    if (selected.has(item.key)) {
      setChoices(choices.filter((choice) => choice.item.key !== item.key));
      if (preview && choices.length === 1) {
        changeStep('choose');
        if (!page) move(visit);
      }
    } else if (choices.length < copyLimit) setChoices([...choices, { source, item }]);
  }

  useLayoutEffect(() => {
    const field = output.current;
    if (!manual || !field) return;
    field.focus({ preventScroll: true });
    field.select();
    field.scrollTop = 0;
    field.scrollIntoView({ block: 'nearest' });
  }, [manual]);

  async function transfer(action: 'select' | 'download') {
    if (busy || !choices.length || !current()) return;
    const signal = begin();
    setTransferring(true);
    setInterrupted(undefined);
    setManual(undefined);
    setNotice('');
    setFailed(false);
    try {
      const changed = await changedChoices(choices, read, signal);
      if (signal.aborted || !current()) return;
      if (changed === 'denied') return changeStep(undefined);
      if (changed === 'unavailable') throw new Error();
      if (changed.size) {
        setPage(undefined);
        setChoices(choices.filter(({ item }) => !changed.has(item.key)));
        setNotice(labels.changed);
        return;
      }
      const text = choices.map(copyText).join('\n\n') + '\n';
      if (action === 'select') return setManual({ text });
      setNotice(downloadReviewedText(text, 'ratings-and-reviews.txt', locale, m.notes_visitor_select()));
    } catch {
      if (!signal.aborted && current()) {
        setPage(undefined);
        setFailed(true);
        setNotice(labels.failed);
      }
    } finally {
      if (!signal.aborted && current()) setTransferring(false);
    }
  }

  return (
    <div className="min-w-0 space-y-3 text-sm wrap-anywhere" aria-busy={busy}>
      {!preview && (
        <>
          <div className="flex flex-wrap gap-1">
            {(['ratings', 'reviews'] as const).map((kind) => (
              <Button
                key={kind}
                className={control}
                disabled={busy}
                aria-pressed={source.kind === kind && !source.target}
                variant={source.kind === kind && !source.target ? 'secondary' : 'ghost'}
                onClick={() => scope(kind)}
              >
                {kind === 'ratings'
                  ? m.library_record_ratings() + (audience ? ' · ' + audienceLabel(audience) : '')
                  : m.thread_review_mine()}
              </Button>
            ))}
          </div>
          {source.target && (
            <p>
              {labels.here} · {shortenIdentifier(source.target)}
            </p>
          )}
          <Input
            type="search"
            value={term}
            disabled={!page || (busy && !lookup?.seek)}
            maxLength={120}
            aria-label={labels.search}
            placeholder={labels.search}
            onCompositionStart={() => {
              composing.current = true;
              filter(term);
            }}
            onCompositionEnd={(event) => {
              composing.current = false;
              filter(event.currentTarget.value);
            }}
            onChange={(event) => filter(event.target.value)}
          />
        </>
      )}
      <div ref={list} tabIndex={-1} className="max-h-[40dvh] min-h-12 overflow-y-auto overscroll-contain outline-none">
        {manual ? (
          <Textarea
            ref={output}
            aria-label={labels.preview}
            readOnly
            autoComplete="off"
            spellCheck={false}
            dir="auto"
            className="h-[32dvh] select-text field-sizing-fixed"
            value={manual.text}
          />
        ) : preview ? (
          !busy &&
          !failed && (
            <ol className="divide-y">
              {choices.map((choice) => (
                <li key={choice.item.key} className="space-y-1 py-3">
                  <p id={choice.item.key} dir="auto" className="whitespace-pre-wrap">
                    {copyText(choice)}
                  </p>
                  <Button
                    variant="outline"
                    className={control}
                    aria-describedby={choice.item.key}
                    disabled={busy}
                    onClick={() => toggle(choice.item)}
                  >
                    {m.library_remove()}
                  </Button>
                </li>
              ))}
            </ol>
          )
        ) : (
          <>
            {interrupted && (
              <div role={failed ? 'alert' : 'status'}>
                {failed && labels.failed}{' '}
                <Button
                  className={control}
                  onClick={() => {
                    setFailed(false);
                    setLookup({ ...interrupted, delay: 0 });
                    setInterrupted(undefined);
                  }}
                >
                  {failed ? m.library_collections_retry() : labels.continue}
                </Button>
              </div>
            )}
            {page?.skipped && <p>{labels.skipped}</p>}
            {page && !busy && !interrupted && options.length === 0 && <p role="status">{labels.none}</p>}
            <ul className="divide-y">
              {options.map((item) => (
                <li key={item.key} className="py-2">
                  <label id={item.key} className="flex min-h-11 cursor-pointer items-start gap-3 py-1">
                    <Checkbox
                      className="mt-1"
                      checked={selected.has(item.key)}
                      disabled={busy || (!selected.has(item.key) && choices.length >= copyLimit)}
                      onCheckedChange={() => toggle(item)}
                    />
                    <span className="min-w-0 space-y-1">
                      <strong className="block text-base">
                        <bdi>{item.heading}</bdi>
                      </strong>
                      <span className="block font-medium">{item.detail}</span>
                      <span className="line-clamp-6 whitespace-pre-line" dir="auto">
                        {item.description}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {shortenIdentifier(item.target)} · {shortenIdentifier(item.key.split('/').at(-1)!)}
                      </span>
                    </span>
                  </label>
                  <div className="ms-7 flex flex-wrap items-start gap-x-3">
                    <Dialog>
                      <DialogTrigger
                        aria-describedby={item.key}
                        render={<Button type="button" variant="link" className={control + ' px-0 underline'} />}
                      >
                        {m.library_shelf_view_details()}
                      </DialogTrigger>
                      <DialogContent className="max-h-[85dvh] gap-3 overflow-y-auto overscroll-contain sm:max-w-2xl">
                        <DialogTitle className="pe-9">{m.library_shelf_view_details()}</DialogTitle>
                        <p className="whitespace-pre-wrap wrap-anywhere" dir="auto">
                          {copyText({ source, item })}
                        </p>
                      </DialogContent>
                    </Dialog>
                    {source.kind === 'ratings' && (
                      <Button
                        variant="link"
                        aria-describedby={item.key}
                        className={control + ' px-0'}
                        disabled={busy}
                        onClick={() => scope('reviews', item.target)}
                      >
                        {labels.here}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {manual && <p role="status">{m.library_report_manual()}</p>}
      {lookup?.seek ? (
        <div className="flex flex-wrap items-center gap-2">
          <span role="status">{m.library_copy_lookup_loading()}</span>
          <Button variant="outline" className={control} onClick={() => stop(lookup)}>
            {labels.pause}
          </Button>
        </div>
      ) : (
        busy && <p role="status">{m.library_bangumi_label_loading()}</p>
      )}
      {notice && <p role="status">{suggestCopy ? notice.manual : notice}</p>}
      {!preview &&
        !interrupted &&
        !lookup?.seek &&
        (page && !query && trail.page !== null ? (
          <VisitedPageNavigation
            section={labels.start}
            locale={locale}
            current={source.cursor ?? undefined}
            offered={page.next}
            trail={trail}
            busy={busy}
            onSelect={(cursor, movement) => {
              if (!current() || busy) return;
              if (movement === 'first') return scope(source.kind, source.target);
              move({
                source: { ...source, cursor: cursor ?? null },
                trail: advanceTrail(trail, source.cursor ?? undefined, cursor, movement),
                seek: false,
              });
            }}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-1">
            {source.cursor && (
              <Button
                className={control}
                variant="ghost"
                disabled={busy}
                onClick={() => scope(source.kind, source.target)}
              >
                {m.library_archive_recovery_first_page()}
              </Button>
            )}
            {trail.prior.at(-1) && (
              <Button
                className={control}
                variant="outline"
                disabled={busy}
                onClick={() =>
                  move({
                    source: { ...source, cursor: trail.prior.at(-1) ?? null },
                    trail:
                      trail.prior.at(-1) === undefined
                        ? startTrail(undefined)
                        : advanceTrail(trail, source.cursor ?? undefined, trail.prior.at(-1), 'previous'),
                    seek: false,
                  })
                }
              >
                {m.library_label_previous_page()}
              </Button>
            )}
            {page?.next && (
              <Button
                className={control}
                variant="outline"
                disabled={busy}
                onClick={() => page.next && move(nextPage(page.next, !!query))}
              >
                {query ? (options.length ? labels.more : labels.continue) : m.library_next_page()}
              </Button>
            )}
          </div>
        ))}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        {preview && (
          <Button
            className={control}
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (manual) {
                setManual(undefined);
                list.current?.focus();
                return;
              }
              changeStep('choose');
              setNotice('');
              if (!page) move(visit);
            }}
          >
            {m.contribute_back()}
          </Button>
        )}
        <span role="status">{m.library_collection_selection_count({ count: String(choices.length) })}</span>
        <div className={preview ? 'flex flex-wrap items-center justify-end gap-2 max-sm:w-full' : 'contents'}>
          {preview && (
            <Button
              variant={suggestCopy ? 'default' : 'outline'}
              className={control}
              disabled={!choices.length || busy}
              onClick={() => void transfer('select')}
            >
              {m.notes_visitor_select()}
            </Button>
          )}
          <Button
            variant={suggestCopy ? 'outline' : 'default'}
            className={control}
            disabled={!choices.length || busy}
            onClick={() => {
              if (preview) void transfer('download');
              else {
                setNotice('');
                changeStep('review');
              }
            }}
          >
            {preview ? m.cite_text() : labels.preview}
          </Button>
        </div>
      </div>
    </div>
  );
}
