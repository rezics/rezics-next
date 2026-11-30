import { createContext, useContext, useSyncExternalStore, type ComponentType } from 'react';
import { useFeatureSlots } from '../../shell/feature-slots';
import { useSession } from '../../session/query';
import { subjectHref } from '../../subject/subject-href';
import { CharacterRelationshipsEntry } from '../catalogue/character-relationships/entry';
import { CharacterRelationshipsGroups } from './character-relationships';
import type { CharacterRelationshipsRead } from '../catalogue/character-relationships/reading';
import { ClassificationAssessmentSection } from './subject-classification-assessment-view';
import { renderWorkTagReading } from './subject-page-composition';
import type { WorkTagReadingProps } from './semantic-render-port';
import type { ClassificationAssessmentHandlers } from './subject-classification-assessment-view';
import type { ClassificationAssessmentSession } from './subject-classification-assessment-controller';
import type { Statistic } from './subject-ratings';

export {
  CatalogueFileSlot,
  OrganizationHistorySlot,
  ReleaseFidelitySlot,
  SubjectExploreSlot,
  SubjectKnowledgeSlot,
} from './subject-companion-slots';

/** Only fields from the successful public subject read; no Library state or private commerce DTO. */
export type SubjectPurchaseContext = Readonly<{ subjectId: string; subjectType: string; locale: string }>;
export type SubjectPurchaseRegions = Readonly<{
  publicRegion?: ComponentType<SubjectPurchaseContext>;
  /** Mounted only after hydration and signed-in session preparation; the owner prepares its own native reads. */
  privateRegion?: ComponentType<SubjectPurchaseContext>;
}>;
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
export function SubjectPurchaseSlot({ context }: { context: SubjectPurchaseContext }) {
  const { subjectPurchase } = useFeatureSlots();
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!subjectPurchase) return null;
  const { publicRegion: PublicRegion, privateRegion } = subjectPurchase;
  if (!PublicRegion && !privateRegion) return null;
  const publicContext = Object.freeze({
    subjectId: context.subjectId,
    subjectType: context.subjectType,
    locale: context.locale,
  });
  return (
    <PurchaseContext.Provider value={publicContext}>
      <div data-slot="subject-purchase" className="min-w-0">
        {PublicRegion && <PublicRegion {...publicContext} />}
        {hydrated && privateRegion && <PreparedPurchaseRegion region={privateRegion} context={publicContext} />}
      </div>
    </PurchaseContext.Provider>
  );
}

export function SubjectConceptTags(props: WorkTagReadingProps) {
  return renderWorkTagReading(props);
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

/** Ordinary Subject assessment of one disclosed Global classification association. */
export function ClassificationAssessmentSlot({
  subjectId,
  label,
  locale,
  returnTo,
  csrfToken,
  session,
  statistics,
  handlers,
}: {
  subjectId: string;
  label: string;
  locale: string;
  returnTo: string;
  csrfToken: string | null;
  session: ClassificationAssessmentSession;
  statistics?: Statistic[];
  handlers: ClassificationAssessmentHandlers;
}) {
  const sourcesHref = `${subjectHref({ id: subjectId, label }, locale).href}/sources`;
  return (
    <ClassificationAssessmentSection
      locale={locale}
      title={label}
      returnTo={returnTo}
      csrfToken={csrfToken}
      {...(statistics ? { statistics } : {})}
      sourcesHref={sourcesHref}
      session={session}
      handlers={handlers}
    />
  );
}
