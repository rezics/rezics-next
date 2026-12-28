import { profileFieldTarget } from './correction-field-address';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { SubjectFieldIndex } from './subject-edit-layout';
import { WorkIdentity } from './work-identity';
import { WorkSections, workSectionTarget } from './work-sections';
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { pickText } from '@rezics/composition';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import { pageText } from '../pages/reading-values';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import {
  AuthoringDepartureBoundary,
  useAuthoringDeparture,
  type AuthoringLocation,
} from '../../threads/authoring-departure';
import { subjectHref } from '../../subject/subject-href';
import type { CandidateTransport } from '../../subject/candidates';
import type { FactsCurrent, FactsTransport, FactDraft } from './subject-facts';
import { factChanged, factLimit, factLocked, sealFacts, sendFacts, stageFact } from './subject-facts';
import { ExactReview, ExcludedFact, FactField, SelectedFacts } from './subject-facts-view';
import { FactBatchReviewControls, useFactBatchReview } from './subject-facts-review';
import { correctionInspectionAvailability, correctionProperty } from './statement-editor';
import { EditorFailure } from './statement-editor-view';
import { isMangaType, mangaGroups } from './manga-profile';
import { CatalogueCurrentReading, useCurrentReadingActive } from './editor-lifetime';
import { mangaGroupLabels, type MangaReady } from './manga-profile-presentation';
import { DefinitionGuideLink } from './definition-guide-view';
import { classificationFields } from './character-profile-classification';
import {
  ClassificationRecovery,
  beginClassificationKeyboardRecovery,
  retainClassificationRead,
} from './classification-recovery';

export type MangaCorrectionPorts = {
  facts: FactsTransport;
  review: (property: string, session?: string) => CandidateTransport;
  relations: ReactNode;
  authored: ReactNode;
};
type ReviewAddress = { property: string; candidate: string; session?: string | undefined };
type CorrectionProps = {
  guestReturnTo?: string | undefined;
  read: MangaReady | undefined;
  locale: string;
  disabled: boolean;
  ports?: MangaCorrectionPorts | undefined;
  revision?: string | undefined;
  reload: () => Promise<unknown>;
  search?: EntityPickerSearch | undefined;
};

const correctionAddress = (location: AuthoringLocation) => JSON.stringify([location.pathname, location.search]);

export function MangaCorrections(props: CorrectionProps) {
  const reading = useRef({ read: props.read, generation: 0 });
  if (reading.current.read !== props.read)
    reading.current = { read: props.read, generation: reading.current.generation + 1 };
  const original = useRef<{ id: string; type: string } | undefined>(undefined);
  const subject = props.read?.public?.subject;
  if (!original.current && subject && isMangaType(subject.type))
    original.current = { id: subject.id, type: subject.type };
  const visible =
    !!subject &&
    (!props.disabled || !!props.guestReturnTo) &&
    subject.id === original.current?.id &&
    subject.type === original.current?.type;
  return (
    <AuthoringDepartureBoundary sessionBound={false} navigationContext={correctionAddress}>
      <CatalogueCurrentReading
        visible={visible}
        ready={visible}
        revision={`${props.revision ?? ''}:${reading.current.generation}`}
      >
        <MangaCorrectionsLive {...props} read={visible ? props.read : undefined} />
      </CatalogueCurrentReading>
    </AuthoringDepartureBoundary>
  );
}

function MangaCorrectionsLive({
  read,
  locale,
  disabled,
  guestReturnTo,
  ports,
  reload,
  search = async () => [],
}: CorrectionProps) {
  // Reading recovery keeps this holder; departure and caller retirement never do.
  const workspace = useCatalogueLifetime('manga-corrections');
  const readingActive = useCurrentReadingActive();
  const active = () => workspace.active() && readingActive();
  const o = { locale: locale as never };
  const [drafts, setDrafts] = useState<FactDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [reviewing, setReviewing] = useState<ReviewAddress>();
  const comparison = useRef<HTMLDivElement>(null);
  const running = useRef(false);
  const subject = read?.public?.subject;
  const current = useMemo(
    () =>
      read?.public
        ? {
            ok: true as const,
            release: read.release,
            public: read.public,
            source: null,
            ...(read.actions ? { actions: read.actions } : {}),
          }
        : undefined,
    [read],
  );
  const inspection = correctionInspectionAvailability(current?.actions);
  const surface = useRef<HTMLDivElement>(null);
  const batchReview = useFactBatchReview(drafts, current);
  const retainedClassification = useRef<FactsCurrent | undefined>(undefined);
  const classificationRead = retainClassificationRead(retainedClassification, current);
  const label = subject ? pickText(subject.labels, locale) : undefined;
  const href = subject ? subjectHref({ id: subject.id, label: label!.text }, locale).href : '';
  const groups = subject && read ? mangaGroups(read.release, subject.type, locale) : undefined;
  const labels = mangaGroupLabels(locale);
  const section = useId();
  const fieldGroups =
    groups && subject
      ? (['publication', 'membership', 'creators', 'classification'] as const)
          .filter((group) => groups[group].length > 0 && (group !== 'classification' || disabled || !ports))
          .map((group) => ({
            group,
            // Published identifiers distinguish similar editions before the blank fields.
            fields:
              group === 'publication'
                ? [...groups[group]].sort(
                    (a, b) => Number(!!subject.statements[b]?.length) - Number(!!subject.statements[a]?.length),
                  )
                : groups[group],
            label: labels[group],
          }))
      : [];
  const relations = !!(groups?.membership.length || groups?.creators.length);
  const hasFields = groups && Object.values(groups).some((fields) => fields.length);
  const fieldId = (property: string) => section + '-' + property;
  const classifications = classificationRead
    ? classificationFields(
        classificationRead.release,
        classificationRead.public.subject.type,
        mangaGroups(classificationRead.release, classificationRead.public.subject.type, locale).classification,
      )
    : [];
  const authored = useRef(false);
  if (groups?.writing.length) authored.current = true;
  const previousReading = useRef(readingActive);
  if (previousReading.current !== readingActive) {
    previousReading.current = readingActive;
    running.current = false;
    setBusy(false);
    batchReview.close();
    setDrafts((previous) =>
      previous.map((draft) =>
        draft.command && !draft.result ? { ...draft, result: { ok: false, reason: 'unavailable' } } : draft,
      ),
    );
  }
  const admitted = new Set(
    Object.entries(groups ?? {}).flatMap(([group, fields]) =>
      group === 'writing'
        ? []
        : fields.filter(
            (property) => !!current && !!subject && correctionProperty(current.release, subject.type, property),
          ),
    ),
  );
  const reviewable = !!reviewing && !!ports && inspection === 'allowed' && admitted.has(reviewing.property);
  useLayoutEffect(() => {
    if (!reviewable) return;
    comparison.current?.focus({ preventScroll: true });
    comparison.current?.scrollIntoView({ block: 'start' });
  }, [reviewing, reviewable]);
  function closeReview() {
    if (!active()) return;
    const link = [...(surface.current?.querySelectorAll<HTMLAnchorElement>('[data-fact-receipt]') ?? [])].find(
      (entry) => entry.dataset.factReceipt === reviewing?.property,
    );
    setReviewing(undefined);
    link?.focus({ preventScroll: true });
    link?.scrollIntoView({ block: 'center' });
  }
  const excluded = drafts.filter((draft) => !admitted.has(draft.property));
  // A retained unsent holder must be reconciled before any new batch is sealed.
  // Existing commands keep their original native replay boundary.
  const needsReconciliation = excluded.some((draft) => !draft.command && !draft.result?.ok);
  const draftLabels = useRef(new Map<string, ReturnType<typeof pageText>>());
  // Batch inclusion does not release private assertions. Inspection is pure: no
  // validation, command preparation or sealing belongs in a departure predicate.
  const unresolved = () =>
    drafts.some(
      (draft) =>
        !!draft.command &&
        (!draft.result || (!draft.result.ok && ['uncertain', 'unavailable'].includes(draft.result.reason))),
    );
  useAuthoringDeparture(
    () => workspace.active() && (unresolved() || drafts.some((draft) => !draft.result?.ok && factChanged(draft))),
    unresolved,
    String(workspace.generation),
    undefined,
    () => {
      // Release only local editing/retry recovery; native proposals may still finish.
      workspace.retire();
      running.current = false;
      setBusy(false);
      setDrafts([]);
      setReviewing(undefined);
      batchReview.close();
    },
    undefined,
    undefined,
    correctionAddress,
  );
  const discardState = useRef({ read, disabled, ports, busy, admitted });
  discardState.current = { read, disabled, ports, busy, admitted };
  function editable() {
    const now = discardState.current;
    return (
      active() &&
      !!now.read?.public &&
      now.read === read &&
      !now.disabled &&
      !!now.ports &&
      !now.busy &&
      !running.current
    );
  }
  function discard(original: FactDraft) {
    if (!editable()) return;
    setDrafts((previous) => previous.filter((item) => item !== original || !!item.command || factLocked(item)));
  }
  function change(next: FactDraft, original: FactDraft) {
    if (!editable()) return;
    setDrafts((previous) =>
      editable() && discardState.current.admitted.has(original.property)
        ? previous.map((draft) => (draft === original && !factLocked(draft) ? next : draft))
        : previous,
    );
  }
  async function submit() {
    if (
      !active() ||
      !subject ||
      !read ||
      !ports ||
      disabled ||
      running.current ||
      needsReconciliation ||
      !batchReview.canSend()
    )
      return;
    const sealed = sealFacts(subject.id, read.release, drafts);
    setDrafts(sealed);
    running.current = true;
    setBusy(true);
    batchReview.close();
    try {
      await sendFacts(
        sealed,
        (command) => {
          if (!active()) throw new Error('Retired Manga corrections');
          return ports.facts.propose(command);
        },
        (property, result) =>
          active() &&
          setDrafts((previous) =>
            previous.map((draft) => (draft.property === property ? { ...draft, result } : draft)),
          ),
      );
    } finally {
      if (active()) {
        running.current = false;
        setBusy(false);
      }
    }
  }
  if (!workspace.active()) return null;
  const reloadFields = (
    <Button
      type="button"
      data-slot="reload-manga-fields"
      className="ui-control-sm"
      variant="ghost"
      size="sm"
      disabled={busy}
      onClick={(event) => {
        beginClassificationKeyboardRecovery(event);
        if (active()) void reload();
      }}
    >
      {m.correction_reload({}, o)}
    </Button>
  );
  return (
    <div ref={surface} className="space-y-6">
      {subject && current && groups && (
        <>
          <WorkIdentity
            summary={read?.public?.summary}
            heading="h1"
            caption={m.context_global({}, o)}
            fallbackType={
              subject.type === 'schema:PublicationVolume' ? m.manga_reader_volume({}, o) : m.manga_reader_series({}, o)
            }
            actions={reloadFields}
            subject={subject}
            release={current.release}
            locale={locale}
            href={href}
            name={m.manga_edit({}, o)}
            help={
              <>
                <p>{m.manga_intro({}, o)}</p>
                <p>{m.manga_grain_help({}, o)}</p>
              </>
            }
          >
            {hasFields && <DefinitionGuideLink locale={locale} address={{ type: subject.type }} />}
          </WorkIdentity>
          {!hasFields ? <p role="status">{m.correction_no_fields({}, o)}</p> : null}
          {hasFields && (
            <div className="relative flex min-w-0 flex-wrap items-center gap-x-6 border-y border-border">
              <SubjectFieldIndex
                locale={locale}
                label={m.candidate_choose_field({}, o)}
                fields={fieldGroups.flatMap(({ fields }) =>
                  fields.map((property) => {
                    const label = pageText(current.release.properties[property]?.labels, locale);
                    return { id: fieldId(property), property, label: label.text || property, lang: label.lang };
                  }),
                )}
              />
              <WorkSections
                compact
                title={m.manga_edit({}, o)}
                locale={locale}
                sections={[
                  ...fieldGroups.map(({ group, label }) => ({
                    id: section + '-' + group,
                    label,
                  })),
                  ...(!disabled && ports && classifications.length
                    ? [{ id: section + '-classification', label: labels.classification }]
                    : []),
                  ...(!guestReturnTo && ports && relations
                    ? [{ id: section + '-relations', label: m.relation_title({}, o) }]
                    : []),
                  ...(!guestReturnTo && ports && groups.writing.length
                    ? [{ id: section + '-writing', label: labels.writing }]
                    : []),
                ]}
              />
            </div>
          )}
          {!!excluded.length && <EditorFailure reason="stale" locale={locale} />}
          {excluded.map((draft) => (
            <ExcludedFact
              key={draft.property}
              draft={draft}
              read={current}
              locale={locale}
              label={draftLabels.current.get(draft.property)}
              busy={busy || disabled || !ports}
              onDiscard={discard}
            />
          ))}
          {fieldGroups.map(({ group, fields, label }) => {
            const relationGroup =
              (group === 'creators' || group === 'membership') && fields.every((property) => !admitted.has(property));
            const rows = fields.map((property) =>
              correctionProperty(current.release, subject.type, property) ? (
                <FactField
                  guestTarget={guestReturnTo ? profileFieldTarget(guestReturnTo) : undefined}
                  key={property}
                  fieldId={fieldId(property)}
                  property={property}
                  read={current}
                  locale={locale}
                  href={href}
                  busy={busy || (disabled && !guestReturnTo) || !ports}
                  canStage={drafts.length < factLimit}
                  draft={drafts.find((draft) => draft.property === property)}
                  onDiscard={discard}
                  onChange={change}
                  reviewPath={(draft) =>
                    batchReview.fieldAction(draft, locale, busy || disabled || !ports || needsReconciliation)
                  }
                  inspectionAvailability={inspection}
                  onReview={(address) => active() && setReviewing(address)}
                  onStage={(source) => {
                    if (disabled || !active()) return;
                    const next = stageFact(current, property, source);
                    if (next)
                      draftLabels.current.set(property, pageText(current.release.properties[property]!.labels, locale));
                    if (next)
                      active() &&
                        setDrafts((previous) => (previous.length < factLimit ? [...previous, next] : previous));
                  }}
                />
              ) : (
                <section key={property} className="min-w-0 [overflow-wrap:anywhere]">
                  <ContentItemFrame
                    as="div"
                    className="grid min-w-0 items-start gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-6 [&_a]:inline-flex [&_a]:max-w-full [&_a]:items-center [&_a]:whitespace-normal [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring"
                  >
                    <ContentItemHeading
                      level={3}
                      id={fieldId(property)}
                      tabIndex={-1}
                      className={workSectionTarget + ' whitespace-normal text-base font-medium'}
                      lang={pickText(current.release.properties[property]!.labels, locale).lang ?? undefined}
                    >
                      {pickText(current.release.properties[property]!.labels, locale).text}
                    </ContentItemHeading>
                    <SelectedFacts property={property} read={current} locale={locale} />
                  </ContentItemFrame>
                </section>
              ),
            );

            if (relationGroup)
              return (
                <details key={group} data-field-family className="min-w-0 border-b border-border pb-2">
                  <NativeDisclosureSummary className="min-h-11 py-2">
                    <h2
                      id={section + '-' + group}
                      tabIndex={-1}
                      className={workSectionTarget + ' text-base font-semibold'}
                    >
                      {label}
                    </h2>
                  </NativeDisclosureSummary>
                  {rows}
                </details>
              );
            return (
              <section className="min-w-0 wrap-anywhere" key={group}>
                <ContentItemHeading
                  level={2}
                  id={section + '-' + group}
                  tabIndex={-1}
                  className={workSectionTarget + ' border-b border-border pb-2 font-sans text-xl font-semibold'}
                >
                  {label}
                </ContentItemHeading>
                {rows}
              </section>
            );
          })}
        </>
      )}
      {subject && current && groups && (
        <>
          {drafts.length > 1 && (
            <p className="max-w-prose text-sm text-muted-foreground">{m.facts_separate_results({}, o)}</p>
          )}
          <FactBatchReviewControls
            drafts={drafts}
            read={current}
            locale={locale}
            review={batchReview}
            surface={surface}
            busy={busy}
            disabled={disabled || !ports || needsReconciliation}
            onSubmit={() => void submit()}
          />
          {reviewable && reviewing && ports && (
            <div
              ref={comparison}
              tabIndex={-1}
              className="min-w-0 space-y-2 scroll-mt-24 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              <p className="text-sm text-muted-foreground wrap-anywhere">
                <bdi lang={label?.lang ?? undefined}>{label?.text || m.subject_value_unlabelled({}, o)}</bdi> ·{' '}
                {m.context_global({}, o)}
              </p>
              <ExactReview
                key={reviewing.candidate}
                id={subject.id}
                locale={locale}
                address={reviewing}
                review={ports.review}
                onClose={closeReview}
              />
            </div>
          )}
        </>
      )}
      {!disabled && ports && classificationRead && (
        <ClassificationRecovery
          title={
            <ContentItemHeading
              level={2}
              id={section + '-classification'}
              tabIndex={-1}
              className={`${workSectionTarget} border-b border-border pb-2 font-sans text-xl font-semibold`}
            >
              {labels.classification}
            </ContentItemHeading>
          }
          properties={classifications}
          read={classificationRead}
          locale={locale}
          search={search}
          transport={ports.facts}
          review={ports.review}
        />
      )}
      {!guestReturnTo && ports && (
        <div className="space-y-6">
          <section className="space-y-4" hidden={!relations}>
            {subject && relations && (
              <>
                <h2
                  tabIndex={-1}
                  id={section + '-relations'}
                  className={`${workSectionTarget} border-t border-border pt-5 font-sans text-xl font-semibold`}
                >
                  {m.relation_title({}, o)}
                </h2>
                <p className="max-w-prose text-sm text-muted-foreground">{m.manga_relation_help({}, o)}</p>
              </>
            )}
            {ports.relations}
          </section>
          {authored.current && (
            <section
              hidden={!groups?.writing.length}
              id={section + '-writing'}
              tabIndex={-1}
              className={workSectionTarget}
            >
              {ports.authored}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
