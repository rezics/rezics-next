import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileClock, FolderOpen } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { CopyDelivery } from '../memo-visitor-delivery';
import { KnowledgeDetails, knowledgeControl } from '../workspace';
import { checkSource, sourceHref } from './evidence';
import { findingLabels } from './source';
import { readWorkingFile, workingFile, type WorkingComparison } from './working-file';
import { replacementLabels } from './replacement-labels';
import { workingLabels } from './working-labels';

type Props = WorkingComparison & {
  undoable: boolean;
  replace: (comparison: WorkingComparison) => void;
};

export function WorkingCopy(props: Props) {
  const copy = workingLabels[getLocale()];
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const applied = useRef(false);
  return (
    <>
      <Button
        ref={trigger}
        variant="outline"
        className={knowledgeControl}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          applied.current = false;
          setOpen(true);
        }}
      >
        <FileClock aria-hidden />
        {copy.title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={copy.title}
        description={copy.privacy}
        finalFocus={() => (applied.current ? false : (trigger.current ?? false))}
        closeLabel={m.editor_workbench_close()}
        className="sm:max-w-xl"
      >
        {open && (
          <FileReview
            {...props}
            replace={(comparison) => {
              applied.current = true;
              setOpen(false);
              props.replace(comparison);
            }}
            close={() => setOpen(false)}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

type Preview = { name: string; comparison: WorkingComparison; checked: boolean };

function FileReview({ claim, conclusion, sources, undoable, replace, close }: Props & { close: () => void }) {
  const locale = getLocale();
  const copy = workingLabels[locale];
  const populated = !!(claim || conclusion || sources.length);
  const conflict = populated || undoable;
  const file = useMemo(
    () => (populated ? workingFile({ claim, conclusion, sources }, locale) : null),
    [populated, claim, conclusion, sources, locale],
  );
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLHeadingElement>(null);
  const session = readerSessionSource(useQueryClient());
  const revision = session.snapshot();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const current = () => mounted.current && getLocale() === locale && session.snapshot() === revision;
  useLayoutEffect(() => {
    if (!preview) return;
    summary.current?.focus({ preventScroll: true });
    summary.current?.scrollIntoView({ block: 'nearest' });
  }, [preview]);

  async function open(input: File) {
    if (!current() || busy) return;
    setBusy(true);
    setFailed(false);
    setPreview(undefined);
    try {
      const comparison = await readWorkingFile(input, locale);
      if (current()) setPreview({ name: input.name, comparison, checked: false });
    } catch {
      if (current()) setFailed(true);
    } finally {
      if (current()) setBusy(false);
    }
  }

  async function check() {
    if (!preview || !current() || busy) return;
    setBusy(true);
    const rows = await Promise.all(preview.comparison.sources.map(checkSource));
    if (!current()) return;
    setPreview({ ...preview, checked: true, comparison: { ...preview.comparison, sources: rows } });
    setBusy(false);
  }

  const ready = preview && (preview.checked || !preview.comparison.sources.length);
  const rows = preview?.comparison.sources ?? [];
  const peers = rows.map(({ request }) => request.revisionId!);
  const labels = findingLabels();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <div className="min-w-0 space-y-4 text-sm [overflow-wrap:anywhere]">
      {!preview && populated && (
        <div className="space-y-2 border-b border-border pb-4">
          <h3 className="font-medium">
            {m.research_sources()} · {sources.length}
          </h3>
          {sources.some((row) => row.prior) && <p>{replacementLabels[locale].file}</p>}
          {file ? <CopyDelivery json current={current} result={file} /> : <p role="alert">{copy.incomplete}</p>}
        </div>
      )}
      <input
        ref={picker}
        type="file"
        hidden
        accept=".json,application/json"
        aria-label={copy.choose}
        onChange={(event) => {
          const input = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (input) void open(input);
        }}
      />
      <Button variant="outline" className={knowledgeControl} disabled={busy} onClick={() => picker.current?.click()}>
        <FolderOpen aria-hidden />
        {copy.choose}
      </Button>
      {failed && <p role="alert">{copy.invalid}</p>}
      {busy && <p role="status">{m.knowledge_reference_loading()}</p>}
      {preview && (
        <div className="space-y-3">
          <h3 ref={summary} tabIndex={-1} className="font-medium">
            <bdi>{preview.name}</bdi> · {m.research_sources()} {rows.length}
          </h3>
          {!ready && <p>{copy.checkHint}</p>}
          {preview.comparison.claim && (
            <p className="text-base font-medium" dir="auto">
              {preview.comparison.claim}
            </p>
          )}
          <ol className="divide-y divide-border">
            {rows.map(({ request, comment, previousFinding, document, failure }, i) => (
              <li className="space-y-1 py-2" key={sourceHref(request)}>
                <p className="font-medium">
                  [{i + 1}]{' '}
                  {document && (
                    <>
                      <bdi>{document.title}</bdi>
                      <br />
                      <time dateTime={document.publishedAt}>{date.format(new Date(document.publishedAt))}</time> ·{' '}
                    </>
                  )}
                  <bdi className="font-mono" dir="ltr">
                    {shortenIdentifier(request.revisionId!, peers)}
                  </bdi>
                  {' · '}
                  <bdi>{request.citation?.blockId ?? m.knowledge_reference_whole()}</bdi>
                </p>
                {failure && (
                  <p className="font-medium">
                    {failure === 'missing' ? m.research_missing() : m.research_report_unchecked()}
                  </p>
                )}
                {previousFinding && (
                  <p>
                    {copy.previous} · {labels[previousFinding]}
                  </p>
                )}
                {comment && (
                  <p className="whitespace-pre-wrap" dir="auto">
                    {comment}
                  </p>
                )}
                <KnowledgeDetails label={m.knowledge_reference_exact()}>
                  <p className="select-all font-mono text-xs" dir="ltr">
                    {sourceHref(request)}
                  </p>
                </KnowledgeDetails>
              </li>
            ))}
          </ol>
          {preview.comparison.conclusion && (
            <div>
              <p className="font-medium">{m.research_conclusion()}</p>
              <p dir="auto" className="whitespace-pre-wrap">
                {preview.comparison.conclusion}
              </p>
            </div>
          )}
          {ready && rows.some((row) => row.failure) && <p role="alert">{m.research_incomplete()}</p>}
          {ready && conflict && (
            <div className="space-y-1 border-t border-border pt-3">
              <p className="font-medium">{copy.warning}</p>
              {claim && (
                <p className="text-muted-foreground">
                  {copy.current} · <bdi>{claim}</bdi>
                </p>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className={knowledgeControl} onClick={close}>
              {m.editor_cancel()}
            </Button>
            {ready ? (
              <Button
                key="apply"
                className={knowledgeControl}
                variant={conflict ? 'destructive' : 'default'}
                onClick={() => current() && replace(preview.comparison)}
              >
                {conflict ? copy.replace : copy.resume}
              </Button>
            ) : (
              <Button key="check" className={knowledgeControl} disabled={busy} onClick={() => void check()}>
                {copy.check}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
