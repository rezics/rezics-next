import { canonicalLanguageKey } from '@rezics/definitions/language';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Progress } from '@rezics/ui/shadcn/progress';
import { Input } from '@rezics/ui/shadcn/input';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { Download, ListChecks } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { CatalogueLanguageInput } from '../features/catalogue/catalogue-name-fields';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import { sameHostedViewer, type HostedOwnedBook } from './hosted-contract';
import { releaseCopy } from './hosted-release-preparation-copy';
import { manuscriptCopy } from './manuscript-editor-copy';
import type { ManuscriptBinding } from './manuscript-editor-visit';
import { hostedBookNative, hostedOutlineWindowNative, readHostedDraftLanguages } from './hosted-actions';
import { readPointVersion } from './hosted-draft-point-version';
import { manuscriptNative } from './manuscript-actions';
import { exportCopy, webManuscriptFormat } from './manuscript-export-copy';
import {
  ManuscriptExportJob,
  type CopyProgress,
  type ManuscriptPreview,
  type ManuscriptReview,
} from './manuscript-export-job';
import { returnCopy } from './manuscript-return-copy';
import { packageProof, type EpubProof } from './manuscript-epub';
import { epubCopy } from './manuscript-epub-copy';
import { proofCopy } from './manuscript-proof-copy';
import { ManuscriptSelection } from './manuscript-export-selection';
import { ExportStopped, type ExportIssue } from './manuscript-export-text';

type Props = { owner: HostedOwnedBook; title: string | undefined; binding: ManuscriptBinding; current: () => boolean };

export function ManuscriptExport(props: Props) {
  const { owner, binding, current } = props;
  const { locale } = binding;
  const copy = exportCopy[locale];
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (owner.item.threadId !== null || !sameHostedViewer(owner.viewer, binding.viewer)) return null;
  return (
    <>
      <ToolbarButton
        ref={trigger}
        label={copy.action}
        title={copy.entry}
        icon={<Download />}
        aria-haspopup="dialog"
        onClick={() => current() && setOpen(true)}
      />
      <ResponsiveDialog
        open={open}
        className="sm:max-w-xl"
        title={copy.entry}
        description={copy.private}
        onOpenChange={setOpen}
        closeLabel={m.editor_workbench_close({}, { locale })}
        finalFocus={() => trigger.current ?? false}
      >
        {open && <ExportVisit key={owner.item.catalogueId + owner.item.headRevisionId} {...props} />}
      </ResponsiveDialog>
    </>
  );
}

const initialProgress: CopyProgress = { phase: 'outline', count: 0 };

function ExportVisit({ owner, title, binding, current }: Props) {
  const { locale } = binding;
  const copy = exportCopy[locale];
  const options = { locale };
  const [byline, setByline] = useState('');
  const [code, setCode] = useState('');
  const [range, setRange] = useState(false);
  const [first, setFirst] = useState('1');
  const [last, setLast] = useState('');
  const [job, setJob] = useState<ManuscriptExportJob>();
  const [progress, setProgress] = useState<CopyProgress>(initialProgress);
  const [review, setReview] = useState<ManuscriptReview>();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<ExportIssue>();
  const [delivery, setDelivery] = useState<'requested' | 'failed' | 'printFailed' | 'epubFailed'>();
  const request = useRef<AbortController | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const languageHelp = useId();
  const languageInput = useId();
  const language = canonicalLanguageKey(code.trim());
  const invalidLanguage = !!code.trim() && !language;
  const validRange =
    !range ||
    ([first, last].every((value) => /^[1-9]\d*$/u.test(value) && Number.isSafeInteger(Number(value))) &&
      Number(last) >= Number(first));
  const setup = !job && !issue;

  useLayoutEffect(() => () => request.current?.abort(), []);
  const step = setup ? 'setup' : review ? 'review' : busy ? 'preparing' : 'stopped';
  const previous = useRef(step);
  useLayoutEffect(() => {
    if (
      previous.current !== step &&
      (document.activeElement === document.body || anchor.current?.contains(document.activeElement))
    )
      anchor.current?.focus();
    previous.current = step;
  }, [step]);

  function reset() {
    setJob(undefined);
    setProgress(initialProgress);
    setIssue(undefined);
    setReview(undefined);
    setDelivery(undefined);
  }

  async function run(
    attempt: ManuscriptExportJob,
    action?:
      | { ready: ManuscriptPreview; output: (() => void) | EpubProof | undefined }
      | { selection: Blob | (() => void) },
  ) {
    if (!current() || request.current) return;
    const operation = new AbortController();
    const { signal } = operation;
    request.current = operation;
    setJob(attempt);
    setBusy(true);
    setIssue(undefined);
    setDelivery(undefined);
    try {
      if (action && 'ready' in action) {
        const { ready, output } = action;
        let epub;
        if (typeof output === 'object') {
          try {
            epub = await packageProof(output, signal);
          } catch {
            if (!signal.aborted && current()) setDelivery('epubFailed');
            return;
          }
          if (signal.aborted || !current()) return;
        }
        const verified = await attempt.deliver(ready, signal);
        const file = epub ?? verified;
        if (signal.aborted || !current()) return;
        try {
          if (typeof output === 'function') return output();
          if (!('download' in HTMLAnchorElement.prototype)) throw new Error();
          downloadLocalBlob(file.blob, file.filename);
          setDelivery('requested');
        } catch {
          setDelivery(typeof output === 'function' ? 'printFailed' : 'failed');
        }
      } else {
        const result = await attempt.prepare(signal, setProgress);
        if (!signal.aborted && current() && result) {
          setReview(result);
          const selection = action?.selection;
          if (typeof selection === 'function') selection();
          else if (selection) {
            try {
              if (!('download' in HTMLAnchorElement.prototype)) throw new Error();
              downloadLocalBlob(selection, 'Studio-selection-' + result.outline.slice(-8) + '.json');
              setDelivery('requested');
            } catch {
              setDelivery('failed');
            }
          }
        }
      }
    } catch (error) {
      if (signal.aborted || !current()) return;
      const problem = error instanceof ExportStopped ? error.issue : 'unavailable';
      setIssue(problem);
      if (problem !== 'unavailable') {
        setJob(undefined);
        setReview(undefined);
        if (problem === 'denied') setProgress(initialProgress);
      }
    } finally {
      if (request.current === operation) {
        request.current = null;
        if (!signal.aborted && current()) setBusy(false);
      }
    }
  }

  function prepare() {
    if (invalidLanguage || !validRange) return;
    setProgress(initialProgress);
    try {
      void run(
        new ManuscriptExportJob(
          owner.item.catalogueId,
          binding.viewer,
          {
            byline: byline.trim(),
            language,
            range: range ? { first: Number(first), last: Number(last) } : null,
          },
          current,
          {
            readOwn: (viewer, id, signal) => hostedBookNative.readOwn(viewer.accountId, id, signal, viewer),
            readOutline: (data, signal) => hostedOutlineWindowNative.readOutlineWindow(data, signal),
            readLanguage: (data, signal) => readHostedDraftLanguages({ data: { ...data, locale }, signal }),
            async readDocument(target, signal) {
              if (!('sha256' in target))
                return manuscriptNative.readDocument({ ...target, expectedViewer: binding.viewer, locale }, signal);
              const pinned = await readPointVersion(
                { owner, locale, manuscripts: manuscriptNative },
                target,
                undefined,
                signal,
              );
              if (!pinned.ok) return pinned;
              if (!('view' in pinned.value)) throw new ExportStopped('missing');
              return { ok: true, value: pinned.value.view };
            },
          },
          webManuscriptFormat(locale),
        ),
      );
    } catch (error) {
      setIssue(error instanceof ExportStopped ? error.issue : 'unavailable');
    }
  }

  function pause() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
  }

  const change = (
    <Button type="button" variant="outline" className="ui-control" disabled={busy} onClick={reset}>
      {copy.settings}
    </Button>
  );
  const message =
    issue === 'stale'
      ? m.studio_review_stale({}, options)
      : issue === 'denied'
        ? releaseCopy[locale].denied
        : issue && copy[issue];
  const notice = message && <p role="alert">{message}</p>;

  return (
    <div ref={anchor} tabIndex={-1} className="grid min-w-0 gap-4 text-sm wrap-anywhere outline-none">
      {setup ? (
        <form
          className="grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            prepare();
          }}
        >
          <div className="grid gap-1">
            <bdi className="work-title text-xl">{title || manuscriptCopy[locale].opening}</bdi>
            <p className="leading-relaxed">{copy.scope}</p>
            <p className="text-sm text-muted-foreground">{returnCopy[locale].hint}</p>
          </div>
          <label className="grid gap-1.5 font-medium">
            {copy.byline}
            <Input
              autoComplete="off"
              value={byline}
              maxLength={180}
              onChange={(event) => setByline(event.target.value)}
            />
          </label>
          <div className="grid gap-1.5">
            <label htmlFor={languageInput} className="font-medium">
              {copy.language}
            </label>
            <CatalogueLanguageInput
              id={languageInput}
              locale={locale}
              optional
              value={code}
              onChange={setCode}
              aria-describedby={languageHelp}
              aria-invalid={invalidLanguage}
            />
            <p id={languageHelp} className={invalidLanguage ? 'text-destructive' : 'text-muted-foreground'}>
              {!code.trim() && copy.defaults + ' · '}
              {copy.exact}
            </p>
          </div>
          <div className="grid gap-2">
            <label className="ui-touch-target flex w-fit items-center gap-2 font-medium">
              <Checkbox checked={range} onCheckedChange={setRange} />
              {copy.choose}
            </label>
            {range && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="grid items-end gap-1.5">
                    {copy.first}
                    <Input
                      autoComplete="off"
                      inputMode="numeric"
                      value={first}
                      maxLength={16}
                      onChange={(event) => setFirst(event.target.value)}
                    />
                  </label>
                  <label className="grid items-end gap-1.5">
                    {copy.last}
                    <Input
                      autoComplete="off"
                      inputMode="numeric"
                      value={last}
                      maxLength={16}
                      onChange={(event) => setLast(event.target.value)}
                    />
                  </label>
                </div>
                {!validRange && !!last && <p role="alert">{copy.range}</p>}
              </>
            )}
          </div>
          <Button type="submit" className="ui-control w-full sm:w-fit" disabled={invalidLanguage || !validRange}>
            <ListChecks aria-hidden />
            {copy.prepare}
          </Button>
        </form>
      ) : review && job ? (
        <ManuscriptSelection
          review={review}
          locale={locale}
          job={job}
          busy={busy}
          onSettings={reset}
          onReturn={() => {
            setIssue(undefined);
            setDelivery(undefined);
          }}
          onSelection={(selection) => void run(job, { selection })}
          onDeliver={(ready, output) => void run(job, { ready, output })}
        >
          {delivery === 'epubFailed' ? (
            <p role="alert">{epubCopy[locale].failed}</p>
          ) : (
            delivery && <p role="status">{delivery === 'printFailed' ? proofCopy[locale].failed : copy[delivery]}</p>
          )}
          {notice}
        </ManuscriptSelection>
      ) : issue === 'denied' ? (
        notice
      ) : issue === 'stale' ? (
        <>
          {notice}
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="ui-control" onClick={prepare}>
              {copy.prepare}
            </Button>
            {change}
          </div>
        </>
      ) : (
        <>
          <div role="status" className="grid min-w-0 gap-2">
            <p className="font-medium">
              {progress.phase === 'verify'
                ? manuscriptCopy[locale].confirming
                : progress.phase === 'outline'
                  ? m.studio_book_outline_heading({}, options) + ' · ' + progress.count
                  : progress.chapter
                    ? m.book_contents_chapters({}, options) + ' · ' + progress.count + ' / ' + progress.total
                    : manuscriptCopy[locale].opening}
            </p>
            {progress.chapter && (
              <bdi>
                {progress.chapter}. {progress.title ?? m.studio_book_history_chapter_unavailable({}, options)}
              </bdi>
            )}
            {progress.total ? <Progress value={progress.count} max={progress.total} aria-label={copy.prepare} /> : null}
            {!busy && !issue && <p>{copy.paused}</p>}
          </div>
          {notice}
          <div className="flex flex-wrap gap-2">
            {busy ? (
              <Button type="button" variant="outline" className="ui-control" onClick={pause}>
                {releaseCopy[locale].pause}
              </Button>
            ) : (
              <>
                {job && (
                  <Button type="button" className="ui-control" onClick={() => void run(job)}>
                    {releaseCopy[locale].resume}
                  </Button>
                )}
                {change}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
