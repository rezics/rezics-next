import { FicLink } from '../catalogue/fic-link';
import { createContext, useContext, useId, useSyncExternalStore, type ComponentType } from 'react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useFeatureSlots } from '../../shell/feature-slots';
import { Exposure } from '../../kernel/exposure';
import { useSession } from '../../session/query';
import { m } from '../../paraglide/messages.js';
import { candidateContext } from './visit-host-port';
import { KnowledgeDiscoverySlot } from '../../knowledge/discovery-panel';
import { graphPublicSourceReturnHref } from './graph-browser/public-visit';
import { purchaseChannels, type PurchaseChannel } from '../../subject/purchase-channel';
import { subjectHref } from '../../subject/subject-href';
import { quotationOrigin, quotationUnsupportedText } from '../catalogue/quotation/entry';
import { catalogueEntries } from '../catalogue/catalogue-entry';
import { CharacterRelationshipsEntry } from '../catalogue/character-relationships/entry';
import { CharacterRelationshipsGroups } from './character-relationships';
import { SubjectGeographyEntry } from '../geography/subject-entry';
import type { CharacterRelationshipsRead } from '../catalogue/character-relationships/reading';
import { ClassificationReaderContext, useWorkTagAssessment } from './subject-classification-assessment-view';
import { renderWorkTagReading } from './subject-page-composition';
import type { WorkTagReadingProps } from './semantic-render-port';

/** Only fields from the successful public subject read; no Library state or private commerce DTO. */
export type SubjectPurchaseContext = Readonly<{
  subjectId: string;
  subjectType: string;
  locale: string;
  channels?: readonly PurchaseChannel[];
}>;
export type SubjectPurchaseRegions = Readonly<{
  publicRegion?: ComponentType<SubjectPurchaseContext>;
  /** Mounted only after hydration and signed-in session preparation; the owner prepares its own native reads. */
  privateRegion?: ComponentType<SubjectPurchaseContext>;
}>;
/** Standalone game listings keep the holder's admission, source links and keyboard return. */
export const GameStoreContext = createContext<{ subjectId: string; stores: PurchaseChannel[] } | null>(null);
const PurchaseContext = createContext<SubjectPurchaseContext | null>(null);
export function useSubjectPurchaseContext(): SubjectPurchaseContext | null {
  return useContext(PurchaseContext);
}

const subscribe = () => () => {};
function PreparedPurchaseRegion({
  region: Region,
  context,
}: {
  region: ComponentType<SubjectPurchaseContext>;
  context: SubjectPurchaseContext;
}) {
  const { state } = useSession();
  return state === 'signed-in' ? <Region {...context} /> : null;
}

/** One optional purchase/benefit entry, at the end of the subject header. Empty until an owner supplies it. */
export function SubjectPurchaseSlot({
  context,
  region = 'both',
}: {
  context: SubjectPurchaseContext;
  region?: 'both' | 'public' | 'private';
}) {
  const { subjectPurchase } = useFeatureSlots();
  const game = useContext(GameStoreContext);
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!subjectPurchase) return null;
  const PublicRegion = region === 'private' ? undefined : subjectPurchase.publicRegion;
  const privateRegion = region === 'public' ? undefined : subjectPurchase.privateRegion;
  if (!PublicRegion && !privateRegion) return null;
  const channels = purchaseChannels(context.channels, game?.subjectId === context.subjectId ? game.stores : []);
  const publicContext = Object.freeze({
    subjectId: context.subjectId,
    subjectType: context.subjectType,
    locale: context.locale,
    ...(channels.length ? { channels } : {}),
  });
  return (
    <PurchaseContext.Provider value={publicContext}>
      <div
        data-slot="subject-purchase"
        className="min-w-0 empty:hidden has-[[data-slot=subject-offers-recovery]]:w-full"
      >
        {PublicRegion && <PublicRegion {...publicContext} />}
        {hydrated && privateRegion && <PreparedPurchaseRegion region={privateRegion} context={publicContext} />}
      </div>
    </PurchaseContext.Provider>
  );
}

function CompanionLink({ href, label, describedBy }: { href: string; label: string; describedBy?: string }) {
  return (
    <a
      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'ui-control-sm min-w-0')}
      href={href}
      {...(describedBy ? { 'aria-describedby': describedBy } : {})}
    >
      {label}
    </a>
  );
}

/** Only an exact model release can identify the origin of a measured result. */
export function SubjectBenchmarkEntry({
  subjectId,
  subjectType,
  locale,
}: {
  subjectId: string;
  subjectType: string;
  locale: string;
}) {
  if (subjectType !== 'rezics:Benchmark' && subjectType !== 'rezics:AIModelRelease') return null;
  const o = { locale: locale as never };
  const benchmark = subjectType === 'rezics:Benchmark';
  const search = new URLSearchParams({ [benchmark ? 'subjectId' : 'releaseId']: subjectId });
  return (
    <CompanionLink
      href={`/${encodeURIComponent(locale)}/benchmarks?${search}`}
      label={benchmark ? m.rw_benchmark_versions({}, o) : m.rw_benchmark_results({}, o)}
    />
  );
}

/** Independent destinations for this Subject share the Explore section. */
export function SubjectExploreSlot({
  subjectTypes,
  subjectId,
  subjectType,
  label,
  locale,
  geographyZone,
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
  geographyZone?: string | undefined;
  context?: string | undefined;
  realm?: string | undefined;
  returnTo?: string | undefined;
  publicReturnHref?: string | undefined;
  musicReturnTo?: string | undefined;
  subjectTypes?: readonly string[] | undefined;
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
    subjectType === 'wd:Q95074' ||
    subjectType.startsWith('schema:') ||
    subjectType === 'bf:Instance' ||
    subjectType === 'rezics:AnimeRelease' ||
    subjectTypes?.includes('schema:CreativeWork')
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
    <section data-slot="subject-explore" className="flex min-w-0 flex-wrap gap-x-2 gap-y-3">
      <p className="w-full text-sm font-medium">{m.graph_explore_title({}, o)}</p>
      <CompanionLink href={graph.href} label={graph.label} />
      <FicLink
        id={subjectId}
        type={subjectType}
        types={subjectTypes}
        context={observedContext}
        realm={realm}
        locale={locale}
      />
      <CompanionLink
        href={`/${locale}/conversations?subjectId=${encodeURIComponent(subjectId)}${subjectType === 'rezics:AIModel' || subjectType === 'rezics:AIModelRelease' ? '&role=generatedBy' : ''}`}
        label={m.conversation_title({}, o)}
      />
      <SubjectBenchmarkEntry subjectId={subjectId} subjectType={subjectType} locale={locale} />
      <Exposure operation="opening.read">
        <CompanionLink
          href={`/${encodeURIComponent(locale)}/openings?subjectId=${encodeURIComponent(subjectId)}`}
          label={m.opening_title({}, o)}
        />
      </Exposure>
      {quotations && 'href' in quotations ? (
        <CompanionLink href={quotations.href} label={quotations.label} />
      ) : quotations ? (
        <div
          role="group"
          aria-label={quotations.label}
          className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-3"
        >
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
      <SubjectGeographyEntry subjectId={subjectId} locale={locale} zone={geographyZone} />
      {music && realm && <p role="status">{m.music_context_realm_unsupported({}, o)}</p>}
    </section>
  );
}

export function SubjectConceptTags(props: WorkTagReadingProps) {
  const reader = useContext(ClassificationReaderContext);
  const assessment = useWorkTagAssessment(props);
  const preparing = reader?.session === 'unknown' || (reader?.session === 'signed-in' && !reader.reader);
  return renderWorkTagReading({
    ...props,
    // Resolve a return only after the route has observed its reader and spoiler preference.
    currentHref: props.standalone && preparing ? undefined : props.currentHref,
    viewer: reader?.session === 'signed-in' ? (reader.reader ?? undefined) : undefined,
    assessment,
  });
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
      <a className={buttonVariants({ className: 'ui-control-sm', variant: 'outline', size: 'sm' })} href={entry.href}>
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
      <a className={buttonVariants({ className: 'ui-control-sm', variant: 'outline', size: 'sm' })} href={entry.href}>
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
      <a className={buttonVariants({ className: 'ui-control-sm', variant: 'outline', size: 'sm' })} href={entry.href}>
        {entry.label}
      </a>
    </section>
  );
}

const characterType = 'wd:Q95074';

export type CharacterRelationshipsSlotContext = Readonly<{
  subjectId: string;
  subjectType: string;
  locale: string;
  label: string;
  reading?: Extract<CharacterRelationshipsRead, { ok: true }>;
}>;

/** Discoverable Character appearance/relationship entry; optional grouped reading when the owner already loaded it. */
export function CharacterRelationshipsSlot({ context }: { context: CharacterRelationshipsSlotContext }) {
  if (context.subjectType !== characterType) return null;
  return (
    <div data-slot="character-relationships-entry" className="min-w-0 space-y-3">
      <CharacterRelationshipsEntry id={context.subjectId} label={context.label} locale={context.locale} />
      {context.reading && (
        <CharacterRelationshipsGroups
          id={context.subjectId}
          locale={context.locale}
          read={context.reading}
          streamId={`${context.subjectId}-appearances`}
        />
      )}
    </div>
  );
}
