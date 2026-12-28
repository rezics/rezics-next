import { IdentifierDetail } from '../../resource-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { candidateContext } from './candidate-context';

type CorrectionSource = { subject: string; definition?: string | undefined };

/** An incoming visit can identify a context without disclosing its display name or the current subject. */
export function CorrectionContext({
  context,
  locale,
  realm,
  source,
}: {
  context: string;
  locale: string;
  realm?: string | undefined;
  source?: CorrectionSource | undefined;
}) {
  const o = { locale: locale as never };
  if (!source && !realm && context === candidateContext)
    return <span className="text-sm text-muted-foreground">{m.context_global({}, o)}</span>;
  return (
    <details className="min-w-0 text-sm text-muted-foreground">
      <NativeDisclosureSummary className="min-h-10">
        {source ? m.correction_source_details({}, o) : m.setup_context_selected({}, o)}
      </NativeDisclosureSummary>
      <dl className="space-y-2 py-2">
        {source && (
          <IdentifierDetail label={m.specialist_identity_subject_id({}, o)} value={source.subject} locale={locale} />
        )}
        <IdentifierDetail
          label={source ? m.setup_context_selected({}, o) : m.context_title({}, o)}
          value={context}
          locale={locale}
        />
        {realm && <IdentifierDetail label={m.realm_resource_label({}, o)} value={realm} locale={locale} />}
        {source?.definition && (
          <IdentifierDetail label={m.correction_source_release({}, o)} value={source.definition} locale={locale} />
        )}
      </dl>
    </details>
  );
}

export function CorrectionChoice({
  locale,
  context,
  realm,
  source,
  kind,
  title,
  message,
  back,
  global,
}: {
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
  source?: CorrectionSource | undefined;
  kind?: string | undefined;
  title: string;
  message: string;
  back?: { href: string; label: string; note?: string | undefined } | undefined;
  global: { href: string; label: string };
}) {
  return (
    <article className="mx-auto w-full max-w-4xl space-y-4 px-4 py-6 wrap-anywhere sm:px-6">
      {back && !back.note && (
        <a className="ui-touch-target inline-flex min-h-10 items-center gap-1 text-sm hover:underline" href={back.href}>
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
          {back.label}
        </a>
      )}
      <header className="space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3 text-sm text-muted-foreground">
          {kind && <span>{kind}</span>}
          {context && <CorrectionContext context={context} realm={realm} source={source} locale={locale} />}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
      </header>
      <p role="alert" className="max-w-prose">
        {message}
      </p>
      <a
        href={global.href}
        className={buttonVariants({ className: 'ui-control max-w-full whitespace-normal text-start' })}
      >
        {global.label}
      </a>
      {back?.note && (
        <p className="text-sm text-muted-foreground">
          {back.note}{' '}
          <a className="ui-touch-target inline-flex min-h-10 items-center underline" href={back.href}>
            {back.label}
          </a>
        </p>
      )}
    </article>
  );
}
