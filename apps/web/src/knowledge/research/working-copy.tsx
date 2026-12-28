import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileClock, FolderOpen } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { CopyDelivery } from '../memo-visitor-delivery';
import { KnowledgeDetails, knowledgeControl } from '../workspace';
import { pendingSource, sourceHref } from './evidence';
import { additionLabels } from './addition-labels';
import { checkWorkingSource, confirmAddition, type Addition } from './working-addition';
import { WorkingChoices } from './working-choices';
import { readWorkingFile, workingFile, type WorkingComparison } from './working-file';
import { replacementLabels } from './replacement-labels';
import { workingLabels } from './working-labels';

type Props = WorkingComparison & {
  saving: boolean;
  undoable: boolean;
  replace: (comparison: WorkingComparison) => void;
  add: (result: Addition) => void;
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
        disabled={props.saving}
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
            add={(result) => {
              applied.current = true;
              setOpen(false);
              props.add(result);
            }}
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

type Preview = { name: string; comparison: WorkingComparison; checked: boolean; retry?: boolean };

function FileReview({ claim, conclusion, sources, undoable, replace, add, close }: Props & { close: () => void }) {
  const locale = getLocale();
  const copy = workingLabels[locale];
  const populated = !!(claim || conclusion || sources.length);
  const conflict = populated || undoable;
  const file = useMemo(
    () => (populated ? workingFile({ claim, conclusion, sources }, locale) : null),
    [populated, claim, conclusion, sources, locale],
  );
  const [preview, setPreview] = useState<Preview>();
  const addition = additionLabels[locale];
  const [selected, setSelected] = useState<number[]>([]);
  const [keepWriting, setKeepWriting] = useState(false);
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
    setSelected([]);
    setKeepWriting(false);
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
    const rows = await Promise.all(preview.comparison.sources.map(checkWorkingSource));
    if (!current()) return;
    setPreview({ name: preview.name, checked: true, comparison: { ...preview.comparison, sources: rows } });
    setBusy(false);
  }

  const ready = preview && (preview.checked || !preview.comparison.sources.length);
  const rows = preview?.comparison.sources ?? [];
  const choices = rows.filter((_, i) => selected.includes(i));
  const peers = [...sources, ...rows].flatMap(({ request }) => (request.revisionId ? [request.revisionId] : []));
  const ending = preview?.comparison.conclusion;
  async function append() {
    if (!preview || !current() || busy || !ready || !choices.length) return;
    setBusy(true);
    const result = await confirmAddition(sources, choices, keepWriting);
    if (!current()) return;
    if (result !== 'recheck') return add(result);
    setSelected([]);
    setKeepWriting(false);
    setPreview({
      name: preview.name,
      comparison: { ...preview.comparison, sources: rows.map(pendingSource) },
      checked: false,
      retry: true,
    });
    setBusy(false);
  }
  function toggle(index: number, checked: boolean) {
    const next = checked ? [...selected, index] : selected.filter((i) => i !== index);
    setSelected(next);
    setKeepWriting(false);
  }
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
          {preview.retry ? <p role="alert">{addition.failed}</p> : !ready && <p>{copy.checkHint}</p>}
          {preview.comparison.claim && (
            <p className="text-base font-medium" dir="auto">
              {preview.comparison.claim}
            </p>
          )}
          <WorkingChoices
            rows={rows}
            peers={peers}
            local={ready && conflict && rows.length ? sources : undefined}
            selected={selected}
            toggle={toggle}
            busy={busy}
          />
          {ending &&
            (choices.length ? (
              <KnowledgeDetails label={addition.conclusion}>
                <p dir="auto" className="whitespace-pre-wrap">
                  {ending}
                </p>
              </KnowledgeDetails>
            ) : (
              <div>
                <p className="font-medium">{addition.conclusion}</p>
                <p dir="auto" className="whitespace-pre-wrap">
                  {ending}
                </p>
              </div>
            ))}
          {ready && rows.some((row) => row.failure) && <p role="alert">{m.research_incomplete()}</p>}
          {choices.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              <h4 className="font-semibold">{addition.confirm}</h4>
              {claim && (
                <p dir="auto" className="text-base">
                  {claim}
                </p>
              )}
              <ol className="space-y-1">
                {choices.map(({ document, request }, i) => (
                  <li key={sourceHref(request)}>
                    [{sources.length + i + 1}] <bdi>{document!.title}</bdi> ·{' '}
                    <bdi dir="ltr" className="font-mono text-xs">
                      {shortenIdentifier(request.revisionId!, peers)}
                    </bdi>
                    {' · '}
                    <bdi>{request.citation?.blockId ?? m.knowledge_reference_whole()}</bdi>
                  </li>
                ))}
              </ol>
              {choices.some((row) => row.previousFinding || row.comment) && (
                <label className="ui-control flex cursor-pointer items-start gap-3 py-1">
                  <Checkbox className="mt-0.5" checked={keepWriting} disabled={busy} onCheckedChange={setKeepWriting} />
                  <span>{addition.notes}</span>
                </label>
              )}
              <p>{addition.assess}</p>
            </div>
          )}
          {ready && conflict && !choices.length && (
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
            {choices.length ? (
              <Button key="add" className={knowledgeControl} disabled={busy} onClick={() => void append()}>
                {addition.add} ({choices.length})
              </Button>
            ) : ready ? (
              <Button
                key="apply"
                disabled={busy}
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
