import { projectCredits, readProjectCreditSheet, type ProjectManifest } from '@rezics/distribution/project';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Download, FolderOpen, NotebookPen } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { downloadLocalBlob } from '../../shell/local-download';

type RecordNode = NonNullable<ProjectManifest['catalogue']>['nodes'][number];
type Line = { line: string; included: boolean; invalid?: boolean };
type Sheet = ReadonlyMap<string, string>;
const button = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere';

/** The caller keys the entire editor to one snapshot inside the current reading visit. */
export function ProjectCreditReview({
  project,
  current,
  locale,
  label,
  action,
  peers,
  reference,
  itemName,
  row,
}: {
  project: ProjectManifest;
  current: () => boolean;
  locale: string;
  label: string;
  action: string;
  peers: string[];
  reference: (id: string) => ReactNode;
  itemName: (node: RecordNode) => string;
  row: (node: RecordNode, editor: ReactNode) => ReactNode;
}) {
  const o = { locale: locale as never };
  const panel = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const generation = useRef(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [edited, setEdited] = useState(false);
  const [lines, setLines] = useState(() => new Map<string, Line>());
  const [decision, setDecision] = useState<Sheet | 'discard'>();
  useLayoutEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useLayoutEffect(() => {
    if (decision) keep.current?.focus();
  }, [decision]);
  const catalogue = project.catalogue!;
  const root = catalogue.edges?.find((edge) => edge.kind === 'root')?.to?.releaseId;
  const external = catalogue.edges?.filter((edge) => edge.via === 'external') ?? [];
  // Keep the saved sheet in display order regardless of the order of edits.
  const credits = catalogue.nodes.flatMap(({ id }) => {
    const ref = 'subject:' + id;
    const value = lines.get(ref);
    return value?.included ? [{ ref, line: value.line }] : [];
  });
  const sheet = { project: project.sha256, credits };
  const incomplete = catalogue.partial || catalogue.omissions.length > 0;
  const draft = open
    ? projectCredits(project, sheet, {
        title: m.package_credit_draft_title({}, o),
        warning: m.package_credit_draft_warning({}, o) + (incomplete ? '\n' + m.package_project_incomplete({}, o) : ''),
        missingTerms: m.package_credit_draft_terms({}, o),
        missingCredit: m.package_credit_draft_attribution({}, o),
      })
    : '';

  function close() {
    generation.current++;
    setOpen(false);
    setBusy(false);
    setEdited(false);
    setDecision(undefined);
    setLoaded(false);
    setError('');
    setLines(new Map());
  }
  function resume() {
    setDecision(undefined);
    openButton.current?.focus();
  }
  function accept(input: Sheet) {
    if (!current()) return;
    setLines(new Map([...input].map(([ref, line]) => [ref, { line, included: false }])));
    setEdited(false);
    setLoaded(true);
    resume();
  }
  async function read(file: File) {
    if (!current() || busy || decision) return;
    const ticket = ++generation.current;
    const active = () => generation.current === ticket && current();
    setBusy(true);
    setError('');
    setLoaded(false);
    try {
      if (!file.size || file.size > 1024 * 1024) throw new Error('Invalid sheet size.');
      const bytes = await file.arrayBuffer();
      if (!active()) return;
      const input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (typeof input?.project === 'string' && input.project !== project.sha256) {
        setError(m.package_credit_mismatch({}, o));
        return;
      }
      const incoming = readProjectCreditSheet(project, input);
      if (edited || lines.size) setDecision(incoming);
      else accept(incoming);
    } catch {
      if (active()) setError(m.package_credit_invalid({}, o));
    } finally {
      if (active()) setBusy(false);
    }
  }

  function change(ref: string, line: string, included: boolean) {
    if (!current() || busy || decision) return;
    const next = new Map(lines);
    if (!line) next.delete(ref);
    else {
      try {
        readProjectCreditSheet(project, { project: project.sha256, credits: [{ ref, line }] });
        next.set(ref, { line, included });
      } catch {
        next.set(ref, { line, included: false, invalid: true });
      }
    }
    setLoaded(false);
    setEdited(true);
    setLines(next);
  }

  function download(text: boolean) {
    if (!current() || busy || decision) return;
    setError('');
    try {
      const blob = text
        ? new Blob([draft], { type: 'text/plain;charset=utf-8' })
        : new Blob([JSON.stringify(sheet, null, 2) + '\n'], { type: 'application/json' });
      downloadLocalBlob(
        blob,
        'rezics-' + project.sha256 + '-' + Date.now() + (text ? '.credits.txt' : '.credits.json'),
      );
    } catch {
      setError(m.package_project_download_error({}, o));
    }
  }

  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className={button}
        aria-haspopup="dialog"
        aria-controls={open ? panel : undefined}
        onClick={() => {
          if (current()) setOpen(true);
        }}
      >
        <NotebookPen aria-hidden />
        {action}
      </Button>
      <ResponsiveDialog
        id={panel}
        open={open}
        title={m.package_credit_title({}, o)}
        description={
          <>
            {label}
            {root && <> · {reference(root)}</>}
          </>
        }
        closeLabel={m.package_credit_close({}, o)}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-3xl"
        onOpenChange={(next) => {
          if (next || !current()) return;
          if (decision) resume();
          else if (edited) {
            generation.current++;
            setBusy(false);
            setDecision('discard');
          } else close();
        }}
      >
        {open && (
          <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
            <p className="text-muted-foreground">
              SHA-256 <ResourceIdentifier label={label} locale={locale} value={project.sha256} peers={peers} />
            </p>
            <p>{m.package_credit_note({}, o)}</p>
            <input
              ref={picker}
              type="file"
              hidden
              accept=".json,application/json"
              aria-label={m.package_credit_open({}, o)}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void read(file);
              }}
            />
            <Button
              type="button"
              ref={openButton}
              variant="outline"
              className={button}
              aria-disabled={busy || !!decision}
              onClick={() => {
                if (current() && !busy && !decision) picker.current?.click();
              }}
            >
              <FolderOpen aria-hidden />
              {m.package_credit_open({}, o)}
            </Button>
            {busy && <p role="status">{m.candidate_loading({}, o)}</p>}
            {error && !decision && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            {loaded && !decision && <p role="status">{m.package_credit_loaded({}, o)}</p>}
            {decision && (
              <div className="space-y-2 rounded-xl bg-muted p-3">
                <p role="alert">
                  {decision === 'discard'
                    ? m.package_credit_discard_prompt({}, o)
                    : m.package_credit_replace_prompt({ count: decision.size }, o)}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" ref={keep} className={button} onClick={resume}>
                    {m.package_credit_keep({}, o)}
                  </Button>
                  <Button
                    type="button"
                    className={button}
                    variant="outline"
                    onClick={() => (decision === 'discard' ? close() : accept(decision))}
                  >
                    {decision === 'discard' ? m.package_credit_discard({}, o) : m.package_credit_replace({}, o)}
                  </Button>
                </div>
              </div>
            )}
            {incomplete && (
              <p>
                {m.package_project_incomplete({}, o)}{' '}
                {catalogue.omissions.map((id) => (
                  <span key={id}>{reference(id)} </span>
                ))}
              </p>
            )}
            {external.length > 0 && (
              <div className="border-s-2 ps-3">
                <p>{m.package_credit_runtime({}, o)}</p>
                {external.map(({ requirement }, index) => (
                  <p key={index}>
                    {reference(requirement.packageId)} <code dir="ltr">{requirement.constraint}</code>
                  </p>
                ))}
              </div>
            )}
            <fieldset className="min-w-0 space-y-3" disabled={busy || !!decision}>
              <ol>
                {catalogue.nodes.map((node, index) => {
                  const ref = 'subject:' + node.id;
                  const value = lines.get(ref);
                  const issue = panel + '-error-' + index;
                  const field = m.package_credit_line({ item: itemName(node) }, o);
                  return row(
                    node,
                    <div className="min-w-0">
                      <Textarea
                        value={value?.line ?? ''}
                        rows={2}
                        autoComplete="off"
                        spellCheck={false}
                        translate="no"
                        aria-label={field}
                        aria-invalid={!!value?.invalid}
                        aria-describedby={value?.invalid ? issue : undefined}
                        onChange={(event) => change(ref, event.currentTarget.value, false)}
                      />
                      {value?.invalid && (
                        <p id={issue} className="text-destructive">
                          {m.package_credit_line_error({}, o)}
                        </p>
                      )}
                      <label className="flex min-h-11 items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label={m.package_credit_include({}, o) + ' · ' + field}
                          checked={!!value?.included}
                          disabled={!value || value.invalid}
                          onChange={(event) => value && change(ref, value.line, event.currentTarget.checked)}
                        />
                        {m.package_credit_include({}, o)}
                      </label>
                    </div>,
                  );
                })}
              </ol>
              <p role="status" className="font-medium">
                {m.package_credit_count({ included: credits.length, total: catalogue.nodes.length }, o)}
              </p>
              {lines.size > credits.length && <p>{m.package_credit_pending({}, o)}</p>}
              <NativeDisclosure label={m.package_credit_preview({}, o)}>
                <pre className="whitespace-pre-wrap font-sans" lang={locale} translate="no">
                  {draft}
                </pre>
              </NativeDisclosure>
              <p className="text-muted-foreground">
                {label} · <ResourceIdentifier label={label} locale={locale} value={project.sha256} peers={peers} />
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" className={button} onClick={() => download(false)}>
                  <Download aria-hidden />
                  {m.package_credit_save({}, o)}
                </Button>
                <Button type="button" className={button} variant="outline" onClick={() => download(true)}>
                  <Download aria-hidden />
                  {m.package_credit_draft({}, o)}
                </Button>
              </div>
            </fieldset>
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
