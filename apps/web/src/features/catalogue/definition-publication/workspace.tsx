import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { cn } from '@rezics/ui/utils';
import { useId, useRef, useState, useLayoutEffect, type ChangeEvent } from 'react';
import { m } from '../../../paraglide/messages.js';
import { definitionGuideHref } from '../definition-guide';
import { isLocale } from '../../../paraglide/runtime.js';
import { PageHeading } from '../../../shell/page-heading';
import { type CreateAuthority, observedCreateAuthority, isAllowedCreateAuthority } from '../identity-intake';
import { CreateAuthorityStatus } from '../identity-intake-view';
import { ResourceIdentifier } from '../../../resource-identifier';
import { ImportReview } from './review';
import {
  activateBody,
  diagnosticField,
  publicationFileLimit,
  newPublicationKey,
  parseImportedText,
  publicationHref,
  publishBody,
  repairableDiagnostics,
  reviewedHead,
  workspacePhase,
  type CatalogueBuildStatus,
  type PublicationCommand,
  type PublicationDocument,
  type PublicationFailure,
  type PublicationPreview,
  type PublicationRead,
  type PublicationResult,
  type PublicationScope,
  type PublicationTransport,
} from './model';
import { publicationCommand } from './native';

const actionClassName = 'ui-control justify-start text-start';
const recoveryClassName = 'rounded-sm focus:outline-2 focus:outline-offset-4 focus:outline-ring';

export type DefinitionPublicationWorkspaceProps = {
  locale: string;
  scope: PublicationScope;
  context?: string;
  initial: PublicationRead;
  transport: PublicationTransport;
  eligibility?: () => Promise<CreateAuthority>;
};

function failureCopy(reason: PublicationFailure, locale: string) {
  const o = { locale: isLocale(locale) ? locale : 'en' };
  if (reason === 'signed-out' || reason === 'denied') return m.definition_publication_denied({}, o);
  if (reason === 'closed') return m.definition_publication_closed({}, o);
  if (reason === 'stale') return m.definition_publication_stale({}, o);
  if (reason === 'uncertain') return m.definition_publication_uncertain({}, o);
  if (reason === 'missing') return m.definition_publication_missing({}, o);
  if (reason === 'conflict') return m.definition_publication_conflict({}, o);
  if (reason === 'invalid') return m.definition_publication_invalid({}, o);
  return m.definition_publication_unavailable({}, o);
}

export function DefinitionPublicationWorkspace(props: DefinitionPublicationWorkspaceProps) {
  const { locale, scope, context, initial } = props;
  // A return to an equal address gets a new owner, including after grant loss.
  return <PublicationVisit key={JSON.stringify([locale, scope, context, initial])} {...props} />;
}

type SubjectReceipt = { type: string; key: string; id?: string };

function PublicationVisit({
  locale,
  scope,
  context,
  initial,
  transport,
  eligibility,
}: DefinitionPublicationWorkspaceProps) {
  const o = { locale: isLocale(locale) ? locale : 'en' };
  const fileId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const review = useRef<HTMLDivElement>(null);
  const live = useRef(true);
  const running = useRef(false);
  const [opening, setOpening] = useState(initial);
  const [source, setSource] = useState<PublicationDocument>();
  const [filename, setFilename] = useState('');
  const [preview, setPreview] = useState<PublicationPreview>();
  const [diagnostics, setDiagnostics] = useState(repairableDiagnostics([]));
  const [alert, setAlert] = useState<PublicationFailure>();
  const [busy, setBusy] = useState<
    'preview' | 'publish' | 'build' | 'activate' | 'step' | 'verify' | 'create' | 'open'
  >();
  const [uncertain, setUncertain] = useState<PublicationCommand>();
  const [stale, setStale] = useState(false);
  const [build, setBuild] = useState<CatalogueBuildStatus>();
  const [receipt, setReceipt] = useState<PublicationResult>();
  const [verified, setVerified] = useState(false);
  const [completed, setCompleted] = useState<PublicationResult>();
  const [selectedType, setSelectedType] = useState('');
  const [subject, setSubject] = useState<SubjectReceipt>();
  const [reader, setReader] = useState<string>();
  const [authority, setAuthority] = useState<CreateAuthority>();
  const operations = opening.ok ? opening.operations : null;
  const phase = workspacePhase({
    operations,
    preview: preview ?? null,
    uncertain: !!uncertain,
    stale,
    build: build ?? null,
    completed: completed ?? null,
  });
  const admitted = operations?.admitted && phase !== 'closed';
  const identity = preview?.identity;
  const ready = phase === 'ready' && !!identity && preview?.operations.admitted;
  const canPublish =
    preview?.kind === 'catalogue'
      ? operations?.build && preview.operations.build
      : operations?.publish && preview?.operations.publish;
  const canActivate = operations?.activate && preview?.operations.activate;
  const locked = !!busy || !!uncertain || (!!subject && !reader) || (!!receipt && !verified);
  const href = publicationHref(locale, scope, context);
  const error = opening.ok ? (operations?.admitted ? alert : 'closed') : opening.reason;
  const focus = useRef<HTMLDivElement>(null);
  const restore = useRef(false);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (!(
      uncertain ||
      (subject && !reader) ||
      (receipt && !verified) ||
      busy === 'publish' ||
      busy === 'activate' ||
      busy === 'step' ||
      busy === 'build' ||
      busy === 'create'
    ))
      return;
    const preserve = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', preserve);
    return () => window.removeEventListener('beforeunload', preserve);
  }, [busy, uncertain, subject, reader, receipt, verified]);
  useLayoutEffect(() => {
    if (!busy && restore.current) {
      restore.current = false;
      if (document.activeElement === document.body) focus.current?.focus();
    }
  });

  useLayoutEffect(() => {
    review.current?.focus();
  }, [preview, stale]);

  function fail(reason: PublicationFailure) {
    if (reason === 'signed-out' || reason === 'denied' || reason === 'closed') {
      setOpening({ ok: false, reason });
      setPreview(undefined);
      setSource(undefined);
    }
    setAlert(reason);
  }

  async function perform(action: NonNullable<typeof busy>, work: () => Promise<void>) {
    if (running.current || !live.current) return;
    running.current = true;
    restore.current = !!focus.current?.contains(document.activeElement);
    setBusy(action);
    setAlert(undefined);
    try {
      await work();
    } catch {
      fail('unavailable');
    } finally {
      running.current = false;
      setBusy(undefined);
    }
  }

  async function compare(
    document: PublicationDocument,
    current: Extract<PublicationRead, { ok: true }>,
    published?: PublicationResult,
  ) {
    const next = await transport.preview(document, context, current.current?.head ?? null);
    if (!live.current) return;
    if (!('kind' in next)) return fail(next.reason);
    if (!next.operations.admitted) return fail('closed');
    if (next.kind !== 'invalid' && (scope === 'context') !== (next.kind === 'extension')) return fail('invalid');
    if (next.reconciliation && next.identity?.digest !== next.reconciliation.intended) return fail('conflict');
    if (published && next.identity?.digest !== published.digest) return fail('conflict');
    setPreview(next);
    setDiagnostics(repairableDiagnostics(next.diagnostics));
    // Catalogue pins use their own observed head, independent of the release head.
    setStale(next.kind !== 'catalogue' && !!next.reconciliation?.stale);
  }

  function reload() {
    return perform('open', async () => {
      const next = await transport.open(scope, context);
      if (!live.current) return;
      if (!next.ok) return fail(next.reason);
      setOpening(next);
      if (next.operations.admitted && source) await compare(source, next, receipt);
    });
  }

  function resetImport(name: string) {
    setFilename(name);
    setSource(undefined);
    setAlert(undefined);
    setDiagnostics([]);
    setPreview(undefined);
    setStale(false);
    setBuild(undefined);
    setReceipt(undefined);
    setVerified(false);
    setCompleted(undefined);
    setSelectedType('');
    setSubject(undefined);
    setReader(undefined);
    setAuthority(undefined);
  }

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !opening.ok || !admitted || locked) return;
    void perform('preview', async () => {
      resetImport(file.name);
      if (file.size > publicationFileLimit) {
        setDiagnostics([{ file: file.name, pointer: '/document', code: 'out_of_range' }]);
        return;
      }
      const parsed = parseImportedText(file.name, await file.text());
      if (!live.current) return;
      if ('diagnostics' in parsed) return setDiagnostics(parsed.diagnostics);
      setSource(parsed.document);
      await compare(parsed.document, opening);
    });
  }

  async function verify(result: PublicationResult) {
    if (!preview || result.digest !== identity?.digest) return fail('conflict');
    if (preview.kind === 'catalogue') {
      const status = await transport.readBuild(result.digest);
      if ('ok' in status) return fail(status.reason);
      if (status.pin.rootDigest !== result.digest) return fail('conflict');
      setBuild(status);
    } else {
      const read =
        preview.kind === 'extension' && context
          ? await transport.readExtension(context, result.digest)
          : await transport.readRelease(result.digest);
      if (!read.ok) return fail(read.reason);
      if (read.digest !== result.digest) return fail('conflict');
    }
    setVerified(true);
  }

  async function checkAuthority() {
    const observation = observedCreateAuthority(await eligibility?.().catch(() => undefined));
    setAuthority(observation);
    return isAllowedCreateAuthority(observation);
  }

  function run(command: PublicationCommand) {
    return perform(command.operation, async () => {
      const response = await transport.submit(command).catch(() => undefined);
      if (!live.current) return;
      if (!response || (!response.ok && response.reason === 'uncertain')) {
        setUncertain(command);
        return;
      }
      setUncertain(undefined);
      if (!response.ok) {
        if (response.reason === 'stale') setStale(true);
        else fail(response.reason);
        return;
      }
      const result = response.result;
      if (command.operation === 'activate') {
        if (result.digest !== identity?.digest || result.head === undefined) {
          setUncertain(command);
          return;
        }
        // The next file in this visit compares against our confirmed activation.
        if (opening.ok && preview?.kind !== 'catalogue') {
          setOpening({ ...opening, current: { digest: result.digest, head: result.head } });
        }
        setCompleted(result);
        if (preview?.types.length) await checkAuthority();
        return;
      }
      setReceipt(result);
      setVerified(false);
      await verify(result);
    });
  }

  function publish() {
    if (!ready || !identity || !source || !preview || !canPublish || receipt || locked) return;
    const document = preview.document ?? source;
    const catalogue = preview.kind === 'catalogue';
    const body = catalogue
      ? { pin: document }
      : publishBody(preview.kind === 'extension' ? 'extension' : 'release', document, context);
    void run(publicationCommand(scope, catalogue ? 'build' : 'publish', newPublicationKey(), identity, body, context));
  }

  function activate() {
    if (
      !ready ||
      !identity ||
      !preview ||
      !canActivate ||
      !verified ||
      locked ||
      receipt?.digest !== identity.digest ||
      (build && build.state !== 'ready')
    )
      return;
    void run(
      publicationCommand(
        scope,
        'activate',
        newPublicationKey(),
        identity,
        activateBody(reviewedHead(preview)?.head ?? null),
        context,
      ),
    );
  }

  function create() {
    if (!completed || !preview?.types.some(({ id }) => id === selectedType) || reader || busy) return;
    void perform('create', async () => {
      if (!subject && (!(await checkAuthority()) || !live.current)) return;
      const request: SubjectReceipt = subject ?? { type: selectedType, key: newPublicationKey() };
      let id = request.id;
      if (!id) {
        const result = await transport.createSubject(request.type, request.key).catch(() => undefined);
        if (!live.current) return;
        if (!result || (!result.ok && result.reason === 'uncertain')) {
          setSubject(request);
          return fail('uncertain');
        }
        if (!result.ok) {
          setSubject(undefined);
          return setAlert(result.reason);
        }
        id = result.id;
        setSubject({ ...request, id });
      }
      const read = await transport.readSubject(id);
      if (!read.ok) return setAlert(read.reason);
      if (read.id !== id || read.type !== request.type) return setAlert('conflict');
      setReader(id);
    });
  }

  return (
    <article className="mx-auto w-full min-w-0 max-w-3xl space-y-6 text-foreground [overflow-wrap:anywhere]">
      <header className="space-y-2">
        <a
          className={cn(buttonVariants({ variant: 'link' }), actionClassName, 'px-0')}
          href={definitionGuideHref(locale)}
        >
          {m.definition_publication_guide({}, o)}
        </a>
        <PageHeading>{m.definition_publication_title({}, o)}</PageHeading>
        {admitted && !identity && (
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {scope === 'context'
              ? m.definition_publication_extension_intro({}, o)
              : m.definition_publication_intro({}, o)}
          </p>
        )}
        {admitted && context && <code className="block text-sm">{context}</code>}
      </header>
      {admitted && (
        <section className="min-w-0 space-y-4">
          <div hidden={!!identity}>
            <Field>
              <FieldLabel htmlFor={fileId}>{m.definition_publication_file({}, o)}</FieldLabel>
              <Input
                ref={picker}
                id={fileId}
                type="file"
                accept="application/json,.json,.yaml,.yml"
                className="w-full min-w-0 py-2"
                disabled={locked}
                onChange={onFile}
              />
            </Field>
          </div>
          {filename && (!identity || stale) && (
            <p className="text-sm font-medium">
              <bdi>{filename}</bdi>
            </p>
          )}
          {busy === 'preview' && <p role="status">{m.definition_publication_reviewing({}, o)}</p>}
          {diagnostics.length > 0 && (
            <section role="alert" className="space-y-2">
              <h2 className="text-lg font-semibold">{m.definition_publication_diagnostics({}, o)}</h2>
              <ul className="divide-y divide-border">
                {diagnostics.map((diagnostic, index) => (
                  <li key={index} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                    <code>{diagnosticField(diagnostic)}</code>
                    <span>{diagnostic.code}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {preview && identity && !stale && !completed && (
            <div
              ref={review}
              tabIndex={-1}
              className="scroll-mt-20 focus:outline-none"
              role="region"
              aria-label={m.definition_publication_identity({}, o)}
            >
              <ImportReview preview={preview} locale={locale} filename={filename} />
            </div>
          )}
        </section>
      )}
      <div
        ref={focus}
        tabIndex={-1}
        className={cn('flex min-w-0 flex-col items-start gap-3 empty:hidden', recoveryClassName)}
        aria-busy={!!busy}
      >
        {error && <p role="alert">{failureCopy(error, locale)}</p>}
        {error === 'signed-out' && (
          <a
            className={cn(buttonVariants(), actionClassName)}
            href={'/auth/sign-in?return_to=' + encodeURIComponent(href)}
          >
            {m.account_sign_in({}, o)}
          </a>
        )}
        {!admitted && error === 'unavailable' && (
          <Button className="ui-control" disabled={!!busy} onClick={reload}>
            {m.guide_retry({}, o)}
          </Button>
        )}
        {admitted && (
          <>
            {stale && <p role="status">{m.definition_publication_stale({}, o)}</p>}
            {(stale || (source && !preview && error === 'unavailable')) && (
              <Button className={actionClassName} disabled={!!busy} onClick={reload}>
                {m.definition_publication_reload({}, o)}
              </Button>
            )}
            {uncertain && (
              <>
                <p role="status">{m.definition_publication_uncertain({}, o)}</p>
                <Button disabled={!!busy} className={actionClassName} onClick={() => void run(uncertain)}>
                  {m.definition_publication_resume({}, o)}
                </Button>
              </>
            )}
            {ready && !receipt && canPublish && preview?.kind !== 'catalogue' && scope === 'platform' && (
              <p className="text-sm">{m.definition_publication_intro({}, o)}</p>
            )}
            {identity &&
              !receipt &&
              (ready || uncertain) &&
              (canPublish ? (
                <Button className={actionClassName} disabled={locked} onClick={publish}>
                  {preview?.kind === 'catalogue'
                    ? m.definition_publication_build({}, o)
                    : m.definition_publication_publish({}, o)}
                </Button>
              ) : (
                <p role="status">{m.rw_authoring_preview_only({}, o)}</p>
              ))}
            {receipt && !verified && !busy && (
              <Button className={actionClassName} onClick={() => void perform('verify', () => verify(receipt))}>
                {m.rw_authoring_verify({}, o)}
              </Button>
            )}
            {build && verified && !completed && (
              <>
                <p role="status">
                  {m.definition_publication_build({}, o)} · {build.state} ({build.phase})
                </p>
                {build.missing_digest && <code>{build.missing_digest}</code>}
                {build.error && <p role="alert">{build.error}</p>}
                {phase === 'building' && identity && preview?.operations.build && operations?.build && (
                  <Button
                    className={actionClassName}
                    disabled={locked}
                    onClick={() =>
                      void run(publicationCommand(scope, 'step', newPublicationKey(), identity, {}, context))
                    }
                  >
                    {m.definition_publication_continue_build({}, o)}
                  </Button>
                )}
              </>
            )}
            {ready &&
              verified &&
              (!build || build.state === 'ready') &&
              (canActivate ? (
                <>
                  {!build && (
                    <p role="status">
                      {scope === 'platform'
                        ? m.definition_publication_published({}, o)
                        : m.rw_authoring_published({}, o)}
                    </p>
                  )}
                  <Button className={actionClassName} disabled={locked} onClick={activate}>
                    {m.definition_publication_activate({}, o)}
                  </Button>
                </>
              ) : (
                <p role="status">{m.rw_authoring_preview_only({}, o)}</p>
              ))}
            {completed && preview && (
              <>
                <p role="status" className="font-semibold">
                  {m.definition_publication_completed({}, o)}
                </p>
                <p>
                  <bdi>{filename}</bdi>
                  {identity?.version && (
                    <>
                      {' '}
                      · {m.definition_publication_version({}, o)} <bdi>{identity.version}</bdi>
                    </>
                  )}
                </p>
                <p>
                  {m.definition_publication_current_head({}, o)} {completed.head}
                </p>
                <ResourceIdentifier value={completed.digest} peers={[]} locale={locale} />
                {preview.kind !== 'extension' && preview.kind !== 'catalogue' && (
                  <a
                    className={cn(buttonVariants({ variant: 'outline' }), actionClassName)}
                    href={definitionGuideHref(locale, { release: completed.digest })}
                  >
                    {m.definition_publication_read_release({}, o)}
                  </a>
                )}
                {!!preview.types.length && !reader && (
                  <div className="w-full min-w-0 space-y-4 border-t border-border pt-5">
                    <CreateAuthorityStatus
                      locale={locale}
                      href={href}
                      authority={authority}
                      pending={!!busy}
                      onRetry={() =>
                        void perform('open', async () => {
                          await checkAuthority();
                        })
                      }
                    />
                    <Field>
                      <FieldLabel htmlFor={fileId + '-type'}>{m.definition_publication_create_type({}, o)}</FieldLabel>
                      <Select
                        value={selectedType || null}
                        disabled={!!subject || !!busy || !isAllowedCreateAuthority(authority)}
                        onValueChange={(value) => setSelectedType(value ?? '')}
                      >
                        <SelectTrigger
                          className="w-full min-w-0 whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:min-w-0"
                          id={fileId + '-type'}
                        >
                          <SelectValue placeholder={m.rw_authoring_choose_type({}, o)} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {preview.types.map(({ id }) => (
                              <SelectItem
                                className="[&>span]:min-w-0 [&>span]:shrink [&>span]:whitespace-normal"
                                key={id}
                                value={id}
                              >
                                <span className="min-w-0 [overflow-wrap:anywhere]">{id}</span>
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                    {selectedType && (
                      <Button
                        disabled={!!busy || (!subject && !isAllowedCreateAuthority(authority))}
                        className={actionClassName}
                        onClick={create}
                      >
                        {subject?.id
                          ? m.rw_authoring_verify({}, o)
                          : subject
                            ? m.definition_publication_resume({}, o)
                            : m.definition_publication_create_subject({}, o)}
                      </Button>
                    )}
                  </div>
                )}
                {reader && (
                  <a className={cn(buttonVariants(), actionClassName)} href={'/' + locale + '/subjects/' + reader}>
                    {m.definition_publication_read_subject({}, o)}
                  </a>
                )}
              </>
            )}
            {identity && (
              <Button
                variant="outline"
                disabled={locked}
                className={actionClassName}
                onClick={() => {
                  resetImport('');
                  requestAnimationFrame(() => picker.current?.focus());
                }}
              >
                {m.definition_publication_close({}, o)}
              </Button>
            )}
          </>
        )}
      </div>
    </article>
  );
}
