import { ResourceIdentifier } from '../../resource-identifier';
import { PreviewSubjectFields, previewTargets } from './preview-subject-fields';
import { ResourceDetails } from '../../resource-details';
import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { AnonymousSessionContext } from '../../session/query';
import { FeatureSlotsProvider } from '../../shell/feature-slots';
import { referenceId } from '../../subject/pasted-reference';
import { accountHref } from '../../subject/subject-href';
import { dataComponents, PageData } from './data';
import { layoutComponents, PageHost, PageRoot, pageDefinitions } from './layout';
import { usePreviewCloseFocus } from './presentation-preview-focus';
import type { PresentationPreview, PresentationPreviewInput, PresentationPreviewRead } from './presentation-preview';
import { CompositionRender } from './render';
import { subjectPageMessages } from './route-support';

export type PresentationPreviewProps = {
  locale: string;
  /** Injection is for connected workflow stories; production always uses the prepared BFF. */
  read: PresentationPreviewRead;
  initial?: PresentationPreview;
};

type PreviewRequestContext = Pick<PresentationPreviewProps, 'locale' | 'read'>;
type PreviewInspection =
  | { status: 'idle' }
  | { status: 'loading'; context: PreviewRequestContext }
  | { status: 'complete'; context: PreviewRequestContext; result: PresentationPreview };

function samePreviewRequestContext(left: PreviewRequestContext, right: PreviewRequestContext) {
  return left.locale === right.locale && left.read === right.read;
}

/** Connected examples can supply a read adapter without replacing any part of the curation region. */
export const PresentationPreviewContext = createContext<Partial<Omit<PresentationPreviewProps, 'locale'>>>({});

/** The same document, data adapters, title and cover as the public renderer, without admin host slots or SEO. */
export function PublishedPresentationPage({
  result,
}: {
  result: Pick<Extract<PresentationPreview, { ok: true }>, 'page' | 'locale'>;
}) {
  const [client] = useState(() => {
    const isolated = new QueryClient({
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false } },
    });
    // Nested registry controls see anonymous state, never the curator's session or its query data.
    isolated.setQueryData(['session'], { state: 'signed-out', csrfToken: null, subject: null });
    return isolated;
  });
  const { page, locale } = result;
  return (
    <QueryClientProvider client={client}>
      <AnonymousSessionContext.Provider value={true}>
        <FeatureSlotsProvider>
          <PageHost>
            <PageData
              appendCoverSources
              locale={locale}
              subject={page.subject}
              {...(page.account ? { account: page.account } : {})}
              context={page.context}
              document={page.document}
              reads={page.reads}
              messages={subjectPageMessages(locale)}
            >
              <CompositionRender
                document={page.document}
                definitions={pageDefinitions}
                components={{ ...layoutComponents, ...dataComponents }}
                root={PageRoot}
              />
            </PageData>
          </PageHost>
        </FeatureSlotsProvider>
      </AnonymousSessionContext.Provider>
    </QueryClientProvider>
  );
}

function PreviewFailure({ result, locale }: { result: Exclude<PresentationPreview, { ok: true }>; locale: string }) {
  const text = {
    invalid: m.presentation_preview_invalid,
    denied: m.presentation_preview_denied,
    missing: m.presentation_preview_missing,
    unavailable: m.presentation_preview_unavailable,
    changed: m.presentation_preview_changed,
    redirect: m.presentation_preview_redirect,
  }[result.reason];
  return (
    <div role="alert" className="space-y-2 rounded-lg border border-border bg-muted/40 p-4">
      <p>{text({}, { locale: locale as never })}</p>
      {result.reason === 'redirect' && (
        <a
          className="inline-flex max-w-full items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          href={accountHref(locale, result.handle)}
        >
          <span className="min-w-0 break-all wrap-anywhere">@{result.handle}</span>
        </a>
      )}
    </div>
  );
}

export const DraftBasisContext = createContext<number | null>(null);

export function PresentationPreviewPanel({ locale, read, initial }: PresentationPreviewProps) {
  const basis = useContext(DraftBasisContext);
  const instance = useId();
  const titleId = `${instance}-title`;
  const helpId = `${instance}-help`;
  const kindId = `${instance}-kind`;
  const addressId = `${instance}-address`;
  const addressHelpId = `${instance}-address-help`;
  const realmId = `${instance}-realm`;
  const headId = `${instance}-head`;
  const profileId = `${instance}-profile`;
  const templateId = `${instance}-template`;
  const subjectId = `${instance}-subject`;
  const contextId = `${instance}-context`;
  const documentId = `${instance}-document`;
  const summaryClassName =
    'max-w-full cursor-pointer whitespace-normal wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
  const referenceClassName =
    'min-w-0 rounded-sm break-all select-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
  const previewControlClass = 'ui-control';
  const previewSelectClass = 'w-full min-w-0 max-w-full';
  const [kind, setKind] = useState<'subject' | 'route'>(initial?.ok && 'route' in initial.target ? 'route' : 'subject');
  const [route, setRoute] = useState(initial?.ok && 'route' in initial.target ? initial.target.route : '');
  const [choosing, setChoosing] = useState(false);
  const [targets, setTargets] = useState(() => {
    if (!initial?.ok || !('subject' in initial.target)) return previewTargets(locale);
    return {
      ...previewTargets(locale, initial.page),
      subject: initial.target.subject,
      realm: initial.target.realm ?? '',
    };
  });
  const [inspection, setInspection] = useState<PreviewInspection>(() =>
    initial ? { status: 'complete', context: { locale, read }, result: initial } : { status: 'idle' },
  );
  const request = useRef(0);
  const lifetime = useRef<AbortController | null>(null);

  function retire() {
    request.current += 1;
    lifetime.current?.abort();
    lifetime.current = null;
  }
  const mounted = useRef(false);
  const requestContext = useRef<PreviewRequestContext>({ locale, read });
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      retire();
    };
  }, []);
  useLayoutEffect(() => {
    const nextContext = { locale, read };
    if (samePreviewRequestContext(requestContext.current, nextContext)) return;
    requestContext.current = nextContext;
    retire();
    setInspection({ status: 'idle' });
  }, [locale, read]);
  const currentInspection =
    'context' in inspection && samePreviewRequestContext(inspection.context, { locale, read })
      ? inspection
      : { status: 'idle' as const };
  const busy = currentInspection.status === 'loading';
  const result = currentInspection.status === 'complete' ? currentInspection.result : null;
  const closeFocus = usePreviewCloseFocus({ locale, read }, !busy);
  const o = { locale: locale as never };

  function clear() {
    if (!mounted.current) return;
    retire();
    setInspection({ status: 'idle' });
  }

  function closePreview(source: HTMLButtonElement) {
    closeFocus.captureCloseFocus(source);
    clear();
  }

  async function inspect(event: FormEvent) {
    event.preventDefault();
    if (!mounted.current || choosing || (kind === 'subject' && !targets.subject.trim())) return;
    const context = { locale, read };
    retire();
    if (
      kind === 'subject' &&
      (!referenceId.test(targets.subject.trim()) || (targets.realm.trim() && !referenceId.test(targets.realm.trim())))
    ) {
      setInspection({ status: 'complete', context, result: { ok: false, reason: 'invalid' } });
      return;
    }
    const serial = request.current;
    const controller = new AbortController();
    lifetime.current = controller;
    setInspection({ status: 'loading', context });
    const input: PresentationPreviewInput = {
      target:
        kind === 'route'
          ? { route: route.trim() }
          : {
              subject: targets.subject.trim(),
              ...(targets.realm.trim() ? { realm: targets.realm.trim() } : {}),
            },
      locale: context.locale,
    };
    const isCurrent = () =>
      mounted.current && serial === request.current && samePreviewRequestContext(requestContext.current, context);
    try {
      const next = await context.read(input, controller.signal);
      if (isCurrent()) setInspection({ status: 'complete', context, result: next });
    } catch {
      if (isCurrent()) {
        setInspection({ status: 'complete', context, result: { ok: false, reason: 'unavailable' } });
      }
    }
  }

  const scopes = {
    route: m.presentation_preview_scope_route,
    type: m.presentation_preview_scope_type,
    base: m.presentation_preview_scope_base,
    generic: m.presentation_preview_scope_generic,
  };
  return (
    <section aria-labelledby={titleId} aria-describedby={helpId} className="min-w-0 space-y-4">
      <header className="space-y-2">
        <h2 id={titleId} className="text-xl font-semibold wrap-anywhere">
          {m.presentation_preview_title({}, o)}
        </h2>
        <p id={helpId} className="text-sm text-muted-foreground wrap-anywhere">
          {m.presentation_preview_help({}, o)}
        </p>
      </header>
      <form onSubmit={inspect} className="space-y-3" aria-busy={busy}>
        <div className="grid min-w-0 items-start gap-3 sm:grid-cols-2">
          <Field className="min-w-0">
            <FieldLabel className={kind === 'subject' ? 'sm:min-h-8' : undefined} htmlFor={kindId}>
              {m.presentation_preview_target({}, o)}
            </FieldLabel>
            <SharedSelect.Select
              value={kind}
              items={[
                { value: 'subject', label: m.presentation_preview_subject({}, o) },
                { value: 'route', label: m.presentation_preview_route({}, o) },
              ]}
              onValueChange={(value) => {
                if (value === null) return;
                clear();
                setKind(value as 'subject' | 'route');
                setRoute('');
                setTargets(previewTargets(locale));
                setChoosing(false);
              }}
            >
              <SharedSelect.SelectTrigger id={kindId} className={previewSelectClass}>
                <SharedSelect.SelectValue />
              </SharedSelect.SelectTrigger>
              <SharedSelect.SelectContent>
                <SharedSelect.SelectGroup>
                  <SharedSelect.SelectItem value="subject">
                    {m.presentation_preview_subject({}, o)}
                  </SharedSelect.SelectItem>
                  <SharedSelect.SelectItem value="route">{m.presentation_preview_route({}, o)}</SharedSelect.SelectItem>
                </SharedSelect.SelectGroup>
              </SharedSelect.SelectContent>
            </SharedSelect.Select>
          </Field>
          {kind === 'subject' ? (
            <PreviewSubjectFields
              locale={locale}
              addressId={addressId}
              realmId={realmId}
              value={targets}
              verifiedPage={result?.ok ? result.page : undefined}
              change={(next) => {
                if (next.subject !== targets.subject || next.realm !== targets.realm) clear();
                setTargets(next);
              }}
              onEditingChange={setChoosing}
              required
            />
          ) : (
            <Field className="min-w-0">
              <FieldLabel htmlFor={addressId}>{m.presentation_preview_route({}, o)}</FieldLabel>
              <Input
                id={addressId}
                value={route}
                required
                autoComplete="off"
                spellCheck={false}
                maxLength={256}
                aria-describedby={addressHelpId}
                onChange={(event) => {
                  clear();
                  setRoute(event.target.value);
                }}
              />
              <p id={addressHelpId} className="text-sm text-muted-foreground wrap-anywhere">
                {m.draft_preview_route_help({}, o)}
              </p>
            </Field>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            className={previewControlClass}
            disabled={busy || choosing || (kind === 'subject' && !targets.subject.trim())}
            ref={closeFocus.inspectRef}
          >
            {busy ? m.presentation_preview_loading({}, o) : m.presentation_preview_inspect({}, o)}
          </Button>
          {busy && (
            <Button
              type="button"
              variant="outline"
              className={previewControlClass}
              onClick={(event) => closePreview(event.currentTarget)}
            >
              {m.presentation_preview_close({}, o)}
            </Button>
          )}
        </div>
      </form>
      {result && !result.ok && <PreviewFailure result={result} locale={locale} />}
      {result?.ok && (
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-1" role="status">
              <h3 className="font-semibold wrap-anywhere">{m.presentation_editor_preview_current({}, o)}</h3>
              <dl className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 text-sm">
                <div className="flex gap-2">
                  <dt id={headId} className="text-muted-foreground wrap-anywhere">
                    {m.presentation_preview_head({}, o)}
                  </dt>
                  <dd aria-labelledby={headId} className={referenceClassName}>
                    {result.head}
                  </dd>
                </div>
                {basis !== null && (
                  <div className="flex gap-2">
                    <dt className="text-muted-foreground">{m.presentation_editor_preview_basis({}, o)}</dt>
                    <dd className={basis !== result.head ? 'font-bold' : ''}>{basis}</dd>
                  </div>
                )}
                <div className="flex min-w-0 flex-wrap gap-x-2">
                  <dt id={templateId} className="text-muted-foreground wrap-anywhere">
                    {m.presentation_preview_template({}, o)}
                  </dt>
                  <dd aria-labelledby={templateId} className="min-w-0 wrap-anywhere">
                    {scopes[result.page.template.scope]({}, o)}
                    {result.page.template.key ? `: ${result.page.template.key}` : ''}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="flex items-center gap-2">
              <ResourceDetails label={m.presentation_editor_preview_details({}, o)} locale={locale}>
                <dl className="mt-3 grid min-w-0 gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
                  <dt id={profileId} className="text-muted-foreground wrap-anywhere">
                    {m.presentation_preview_profile({}, o)}
                  </dt>
                  <dd aria-labelledby={profileId} className={`${referenceClassName} font-mono`}>
                    <ResourceIdentifier
                      label={m.presentation_preview_profile({}, o)}
                      locale={locale}
                      value={result.page.profile}
                      full
                    />
                  </dd>
                  {result.page.subject && (
                    <>
                      <dt id={subjectId} className="text-muted-foreground wrap-anywhere">
                        {m.presentation_preview_terminal({}, o)}
                      </dt>
                      <dd aria-labelledby={subjectId} className={`${referenceClassName} font-mono`}>
                        <ResourceIdentifier
                          label={m.presentation_preview_terminal({}, o)}
                          locale={locale}
                          value={result.page.subject}
                          full
                        />
                      </dd>
                    </>
                  )}
                  {result.page.context && (
                    <>
                      <dt id={contextId} className="text-muted-foreground wrap-anywhere">
                        {m.presentation_preview_context({}, o)}
                      </dt>
                      <dd aria-labelledby={contextId} className={referenceClassName}>
                        {result.page.context.population.kind === 'realm'
                          ? `${result.page.context.population.title} · `
                          : ''}
                        <ResourceIdentifier
                          label={m.presentation_preview_context({}, o)}
                          locale={locale}
                          value={result.page.context.id}
                          full
                        />
                      </dd>
                    </>
                  )}
                </dl>
                <p className="mt-3 text-sm text-muted-foreground wrap-anywhere">
                  {m.presentation_preview_precedence({}, o)}
                </p>
                <p className="mt-3 text-sm text-muted-foreground wrap-anywhere">
                  {m.presentation_preview_head_help({}, o)}
                </p>
              </ResourceDetails>
              <Button
                type="button"
                variant="outline"
                className={previewControlClass}
                onClick={(event) => closePreview(event.currentTarget)}
              >
                {m.presentation_preview_close({}, o)}
              </Button>
            </div>
          </div>
          <div data-slot="published-presentation-preview" className="min-w-0 border-t border-border pt-6">
            <PublishedPresentationPage
              key={JSON.stringify([result.page.profile, result.page.subject, request.current])}
              result={result}
            />
          </div>
          <details className="min-w-0 border-t border-border pt-3">
            <DisclosureSummary id={documentId} className={`${summaryClassName} font-medium`}>
              {m.presentation_preview_document({}, o)}
            </DisclosureSummary>
            <pre
              tabIndex={0}
              aria-labelledby={documentId}
              className={`mt-3 max-h-80 overflow-auto whitespace-pre-wrap text-xs ${referenceClassName}`}
            >
              {JSON.stringify(result.page.document, null, 2)}
            </pre>
          </details>
        </div>
      )}
    </section>
  );
}
