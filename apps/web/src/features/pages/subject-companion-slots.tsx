import { useId } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { candidateContext } from './visit-host-port';
import { KnowledgeDiscoverySlot } from '../../knowledge/discovery-panel';
import { graphPublicSourceReturnHref } from './graph-browser/public-visit';
import { subjectHref } from '../../subject/subject-href';
import { subjectVisitReturn } from './subject-visit-navigation';
import { catalogueEntries } from '../catalogue/catalogue-entry';

function CompanionLink({ href, label, describedBy }: { href: string; label: string; describedBy?: string }) {
  return (
    <a
      className={buttonVariants({ variant: 'outline', size: 'sm' })}
      href={href}
      {...(describedBy ? { 'aria-describedby': describedBy } : {})}
    >
      {label}
    </a>
  );
}

function quotationOrigin(value: string, subjectId: string, locale: string, context?: string): string | null {
  if (value.length > 2048 || new TextEncoder().encode(value).byteLength > 2048) return null;
  const accepted = subjectVisitReturn(value, locale);
  if (!accepted || accepted.length > 2048 || new TextEncoder().encode(accepted).byteLength > 2048) return null;
  const url = new URL(accepted, 'https://rezics.invalid');
  const subjectPrefix = `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(subjectId)}/`;
  if (
    url.origin !== 'https://rezics.invalid' ||
    !url.pathname.startsWith(subjectPrefix) ||
    ['via', 'returnTo', 'quote', 'quotationReturn'].some((key) => url.searchParams.has(key))
  )
    return null;
  const originContexts = url.searchParams.getAll('context');
  const sameContext = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();
  if (
    (context === undefined && originContexts.length > 0) ||
    (context !== undefined &&
      !(sameContext(context, candidateContext) && originContexts.length === 0) &&
      (originContexts.length !== 1 || !sameContext(originContexts[0]!, context)))
  )
    return null;
  return accepted;
}

function quotationUnsupportedText(reason: 'realm' | 'context' | 'origin' | 'address', locale: string) {
  const o = { locale: locale as never };
  if (reason === 'realm') return m.quotation_entry_realm_unsupported({}, o);
  if (reason === 'context') return m.quotation_entry_context_unsupported({}, o);
  if (reason === 'origin') return m.quotation_entry_origin_unsupported({}, o);
  return m.quotation_entry_address_unsupported({}, o);
}

/** Additive graph / quotation / concept / music-context companions; View enum stays unchanged. */
export function SubjectExploreSlot({
  subjectId,
  subjectType,
  label,
  locale,
  context,
  realm,
  returnTo,
  publicReturnHref,
  musicReturnTo,
}: {
  subjectId: string;
  subjectType: string;
  label: string;
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
  returnTo?: string | undefined;
  publicReturnHref?: string | undefined;
  musicReturnTo?: string | undefined;
}) {
  const unsupportedId = useId();
  const address = { id: subjectId, label, locale };
  const o = { locale: locale as never };
  const observedContext = context ?? candidateContext;
  const graphReturn = graphPublicSourceReturnHref({
    path: subjectHref(address, locale).href,
    id: subjectId,
    locale,
    context: observedContext,
    ...(realm ? { realm } : {}),
  });
  const graph = catalogueEntries.graph({
    ...address,
    origin: {
      subject: subjectId,
      context: observedContext,
      locale,
      ...(realm ? { realm } : {}),
      returnHref: graphReturn ?? '',
    },
  });
  const quotations =
    subjectType === 'wd:Q95074' || subjectType === 'schema:Quotation' || subjectType.startsWith('schema:')
      ? catalogueEntries.quotations({
          ...address,
          context,
          realm,
          ...(returnTo === undefined ? {} : { returnTo: quotationOrigin(returnTo, subjectId, locale, context) }),
        })
      : undefined;
  const concepts =
    subjectType === 'skos:Concept' || subjectType === 'skos:ConceptScheme'
      ? catalogueEntries.concepts({ ...address, context, realm, returnHref: publicReturnHref })
      : undefined;
  const music =
    subjectType === 'schema:Place' ||
    subjectType === 'schema:Event' ||
    subjectType === 'schema:MusicVenue' ||
    subjectType === 'schema:MusicEvent' ||
    subjectType === 'schema:AdministrativeArea' ||
    subjectType === 'schema:MusicInstrument' ||
    subjectType === 'wd:Q34379'
      ? catalogueEntries.musicContext({
          ...address,
          ...(context !== undefined ? { context } : {}),
          ...(realm !== undefined ? { realm } : {}),
          ...((musicReturnTo ?? returnTo) !== undefined ? { returnTo: musicReturnTo ?? returnTo } : {}),
        })
      : undefined;
  return (
    <section data-slot="subject-explore" className="flex min-w-0 flex-wrap gap-2">
      <p className="w-full text-sm font-medium">{m.graph_explore_title({}, o)}</p>
      <CompanionLink href={graph.href} label={graph.label} />
      {quotations && 'href' in quotations ? (
        <CompanionLink href={quotations.href} label={quotations.label} />
      ) : quotations ? (
        <div role="group" aria-label={quotations.label} className="flex min-w-0 flex-wrap items-center gap-2">
          <p id={unsupportedId} role="status" className="max-w-prose text-sm text-muted-foreground">
            {quotationUnsupportedText(quotations.unsupported, locale)}
          </p>
          {quotations.generalHref && (
            <CompanionLink
              href={quotations.generalHref}
              label={m.quotation_entry_general({}, o)}
              describedBy={unsupportedId}
            />
          )}
        </div>
      ) : null}
      {concepts && <CompanionLink href={concepts.href} label={concepts.label} />}
      {music && <CompanionLink href={music.href} label={music.label} />}
      {music && realm && <p role="status">{m.music_context_realm_unsupported({}, o)}</p>}
    </section>
  );
}

/** Named public Knowledge contribution region; discovery owns its native reads. */
export function SubjectKnowledgeSlot({
  subjectId,
  locale,
  visitHref,
}: {
  subjectId: string;
  locale: string;
  visitHref: string;
}) {
  return <KnowledgeDiscoverySlot subjectId={subjectId} locale={locale} visitHref={visitHref} />;
}

/** Additive Organization companion; no extra subject fetch and no View-enum widening. */
export function OrganizationHistorySlot({
  subjectId,
  subjectType,
  label,
  locale,
}: {
  subjectId: string;
  subjectType: string;
  label: string;
  locale: string;
}) {
  if (subjectType !== 'schema:Organization') return null;
  const entry = catalogueEntries.producerHistory({ id: subjectId, label, locale });
  const o = { locale: locale as never };
  return (
    <section data-slot="organization-history" className="min-w-0 space-y-2">
      <p className="text-sm font-medium">{m.producer_history_title({}, o)}</p>
      <a className={buttonVariants({ variant: 'outline', size: 'sm' })} href={entry.href}>
        {entry.label}
      </a>
    </section>
  );
}

/** Additive edition/release companion; the Contribute menu still owns the same destination. */
export function ReleaseFidelitySlot({
  subjectId,
  subjectType,
  label,
  locale,
  context,
  returnHref,
}: {
  subjectId: string;
  subjectType: string;
  label: string;
  locale: string;
  context?: string | undefined;
  returnHref?: string | undefined;
}) {
  const entry = catalogueEntries.releaseFidelity({
    id: subjectId,
    type: subjectType,
    label,
    locale,
    ...(context !== undefined ? { context } : {}),
    ...(returnHref !== undefined ? { returnHref } : {}),
  });
  if (!entry) return null;
  return (
    <section data-slot="release-fidelity-entry" className="min-w-0 space-y-2">
      <a className={buttonVariants({ variant: 'outline', size: 'sm' })} href={entry.href}>
        {entry.label}
      </a>
    </section>
  );
}

/** Additive catalogue file/group companion; hashes stay catalogue statements, not possession. */
export function CatalogueFileSlot({
  subjectId,
  subjectType,
  label,
  locale,
}: {
  subjectId: string;
  subjectType: string;
  label: string;
  locale: string;
}) {
  const entry = catalogueEntries.catalogueFile({ id: subjectId, type: subjectType, label, locale });
  if (!entry) return null;
  return (
    <section data-slot="catalogue-file-entry" className="min-w-0 space-y-2">
      <a className={buttonVariants({ variant: 'outline', size: 'sm' })} href={entry.href}>
        {entry.label}
      </a>
    </section>
  );
}
