import { WorkIdentity, workLink } from './work-identity';
import { WorkSections, workSectionTarget } from './work-sections';
import { ResourceDetails } from '../../resource-details';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ProfileTask, specialistPage, specialistRow } from './specialist-profile';
import { spoilerLevel } from '../pages/shared';
import { SpoilerBlur } from '../pages/values';
import { StatementReferenceGroups } from './statement-reference-groups';
import { releaseDigest } from '@rezics/definitions';
import { CatalogueCurrentReading, catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EntityPicker, type EntityPickerSearch } from '@rezics/ui/entity-picker';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { m } from '../../paraglide/messages.js';
import { addonGlobalVisitHref, addonUnsupportedVisit, type AddonPublicVisit } from './addon-public-visit';
import { coverSrc } from '../../media/cover-src';
import { subjectHref } from '../../subject/subject-href';
import type { CandidateTransport } from '../../subject/candidate-review';
import type { RelationTransport } from '../../subject/relation-candidates';
import { CandidateValue, pageText } from '../pages/data';
import { ViewHeadingActions } from '../pages/view-heading';
import type { CreateResult } from './create-subject';
import { SubjectFacts } from './subject-facts-view';
import type { FactsTransport } from './subject-facts';
import { RelationEditor } from './relation-editor';
import { RelationEditorNavigation } from './relation-editor-navigation';
import { EditorFailure } from './statement-editor-view';
import { AddonProfileCreate } from './addon-profile-create';
import { DefinitionMeaning } from './definition-meaning';
import { AddonClassifications } from './addon-classification-review-view';
import {
  addonBase,
  addonFacts,
  addonFields,
  addonTarget,
  addonType,
  type AddonAddress,
  type AddonRead,
  type AddonTransport,
} from './addon-profile';

export type AddonProfileProps = AddonAddress & {
  visit?: AddonPublicVisit | undefined;
  address?: string | undefined;
  locale: string;
  session: 'unknown' | 'signed-in' | 'signed-out' | 'unavailable';
  transport: AddonTransport;
  search: EntityPickerSearch;
  facts: (id: string) => FactsTransport;
  review: (id: string, property: string, session?: string) => CandidateTransport;
  relations: (id: string) => RelationTransport;
  classificationHandoffToken?: string;
  handoffReader?: string;
  handoffReaderLive?: () => boolean;
};
type AddonReadyRead = Extract<AddonRead, { ok: true }>;

const addonActionTarget = 'ui-control';
const addonLinkTarget =
  'inline-flex ui-touch-target min-h-9 max-w-full items-center whitespace-normal [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

const AddonProfileEditor = catalogueEditor(AddonProfileLive);

/** Refuse unsupported public intent before mounting the existing Global-only native profile. */
export function AddonProfile(props: AddonProfileProps) {
  if (props.visit?.kind === 'invalid' || addonUnsupportedVisit(props.visit))
    return <AddonPublicVisitNotice id={props.id!} locale={props.locale} visit={props.visit} />;
  return <AddonProfileEditor {...props} address={JSON.stringify([props.visit, props.address])} />;
}

export function AddonPublicVisitNotice({
  id,
  locale,
  visit,
  changed = false,
}: {
  id: string;
  locale: string;
  visit: AddonPublicVisit | undefined;
  changed?: boolean;
}) {
  const o = { locale: locale as never };
  const returnHref =
    visit?.kind === 'origin' ? visit.origin.returnHref : visit?.kind === 'global' ? visit.returnHref : undefined;
  return (
    <article className="mx-auto w-full min-w-0 max-w-4xl space-y-5 px-4 py-8 sm:px-6 [overflow-wrap:anywhere]">
      <ViewHeadingActions label={m.addon_title({}, o)} headingClassName="font-sans" />
      <p role="alert">
        {visit?.kind === 'invalid'
          ? m.addon_origin_invalid({}, o)
          : changed
            ? m.addon_origin_changed({}, o)
            : m.addon_origin_unsupported({}, o)}
      </p>
      <nav className="flex flex-wrap gap-3">
        {returnHref && (
          <a className={addonLinkTarget} href={returnHref}>
            {m.addon_origin_return({}, o)}
          </a>
        )}
        <a className={addonLinkTarget} href={addonGlobalVisitHref(id, locale, returnHref)}>
          {m.addon_origin_global({}, o)}
        </a>
      </nav>
    </article>
  );
}

function AddonProfileLive({
  id: initialId,
  work,
  locale,
  session,
  transport,
  search,
  facts,
  review,
  relations,
  classificationHandoffToken,
  handoffReader,
  handoffReaderLive,
  visit,
}: AddonProfileProps) {
  const lifetime = useEditorLifetime();
  const o = { locale: locale as never };
  const [id, setId] = useState(initialId);
  const [created, setCreated] = useState<Extract<CreateResult, { ok: true }>>();
  const [baseEditorRevision, setBaseEditorRevision] = useState(0);
  const query = useQuery({
    queryKey: [...['addon-profile', id, work, locale, session], lifetime.generation],
    queryFn: () => transport.load({ id, work }),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  useLoadingFeedback(!!id && query.isFetching && !query.isPending);
  const retained = useRef<{ address: string; read: Extract<AddonRead, { ok: true }> } | undefined>(undefined);
  const address = JSON.stringify([id, work, locale]);
  const current = query.data?.ok ? query.data : undefined;
  const definition = useMemo(() => (current ? releaseDigest(current.release) : undefined), [current?.release]);
  const origin = visit?.kind === 'origin' ? visit.origin : undefined;
  const originChanged =
    !!origin &&
    !!current &&
    (current.public?.subject.id !== origin.subject ||
      current.public.subject.type !== origin.type ||
      current.public.subject.context !== origin.context ||
      current.public.subject.release !== origin.definition ||
      definition !== origin.definition);
  if (current && !originChanged) retained.current = { address, read: current };
  const read = retained.current?.address === address ? retained.current.read : undefined;
  // An incompatible observation cannot replace a mounted private holder or revive it on A/B/A.
  const originRetired = useRef(false);
  if (originChanged) originRetired.current = true;
  const admitted = !originRetired.current;
  const visible = admitted && !query.isError && !!query.data?.ok;
  const admittedOnce = useRef(false);
  if (visible) admittedOnce.current = true;
  const label = pageText(read?.public?.subject.labels, locale);
  const href =
    origin?.returnHref ??
    (visit?.kind === 'global'
      ? visit.returnHref
      : read?.public
        ? subjectHref({ id: read.public.subject.id, label: label.text }, locale).href
        : undefined);
  const guestReturnTo =
    session === 'signed-out' && read?.public && visible
      ? subjectHref({ id: read.public.subject.id, label: label.text }, locale).href +
        '/addon' +
        (read.workId ? '?work=' + read.workId : '')
      : undefined;
  const profileLabel = pageText(read?.release.types[addonType]?.labels, locale);
  const resolveBaseTarget = async (targetId: string) => {
    const current = await transport.load({ work: targetId });
    if (!current.ok) return current;
    if (current.workIssue) return { ok: false as const, reason: current.workIssue };
    if (!current.work || current.work.subject.id !== targetId) return { ok: false as const, reason: 'stale' as const };
    if (
      !addonFields(current.release).includes(addonBase) ||
      !addonTarget(current.release, addonBase, current.work.subject.type)
    )
      return { ok: false as const, reason: 'invalid' as const };
    return { ok: true as const, type: current.work.subject.type };
  };
  const reloadFields = (
    <Button
      type="button"
      disabled={query.isFetching}
      variant="link"
      size="sm"
      className={workLink}
      onClick={() => {
        void query.refetch();
      }}
    >
      {m.correction_reload({}, o)}
    </Button>
  );
  return (
    <article
      className={
        id ? specialistPage : 'mx-auto w-full min-w-0 max-w-4xl space-y-3 px-4 py-5 sm:px-6 [overflow-wrap:anywhere]'
      }
    >
      {admitted &&
        (!visible || !read?.public) &&
        (!id && read && visible ? (
          <div className="flex min-w-0 items-start justify-between gap-2">
            <ViewHeadingActions label={m.addon_title({}, o)} headingClassName="font-sans" />
            <ResourceDetails
              label={m.profile_work_reference_details({}, o)}
              locale={locale}
              triggerLabel={`${m.addon_title({}, o)} · ${m.profile_work_reference_details({}, o)}`}
            >
              <div className="space-y-2 py-2 text-sm text-muted-foreground">
                {profileLabel.text && <p lang={profileLabel.lang}>{profileLabel.text}</p>}
                <p>{m.addon_intro({}, o)}</p>
                <DefinitionMeaning values={read.release.types[addonType]?.descriptions} locale={locale} />
              </div>
              <dl className="grid min-w-0 gap-3 py-2">
                <div className="min-w-0">
                  <dt className="text-muted-foreground">{m.profile_work_reference_type({}, o)}</dt>
                  <dd>
                    <code
                      tabIndex={0}
                      className="block max-w-full select-text whitespace-normal [overflow-wrap:anywhere]"
                    >
                      {addonType}
                    </code>
                  </dd>
                </div>
              </dl>
            </ResourceDetails>
          </div>
        ) : (
          <ViewHeadingActions
            label={m.addon_title({}, o)}
            headingClassName="font-sans"
            actions={
              href &&
              (visible || visit) && (
                <a href={href} className={buttonVariants({ variant: 'outline', className: addonActionTarget })}>
                  {visit ? m.addon_origin_return({}, o) : m.candidate_view_public({}, o)}
                </a>
              )
            }
          />
        ))}
      {query.isPending && <p role="status">{m.candidate_loading({}, o)}</p>}
      {(query.isError || query.data?.ok === false) && (
        <EditorFailure locale={locale} reason={query.data?.ok === false ? query.data.reason : 'unavailable'} />
      )}
      {!admitted && <AddonPublicVisitNotice id={initialId!} locale={locale} visit={visit} changed />}
      {read && admittedOnce.current && (
        <CatalogueCurrentReading
          visible={visible}
          ready={visible}
          revision={`${definition}:${read.public?.subject.release}:${admitted}`}
        >
          <div hidden={!visible} className={id ? 'min-w-0 space-y-5' : 'min-w-0 space-y-3'}>
            <section className="min-w-0 space-y-3 empty:hidden">
              {read.public && (
                <div data-slot="profile-addon-reference">
                  <WorkIdentity
                    summary={read.public?.summary}
                    subject={read.public.subject}
                    release={read.release}
                    locale={locale}
                    href={subjectHref({ id: read.public.subject.id, label: label.text }, locale).href}
                    name={m.addon_title({}, o)}
                    heading="h1"
                    actions={reloadFields}
                    help={
                      <>
                        <p>{m.addon_intro({}, o)}</p>
                        <DefinitionMeaning values={read.release.types[addonType]?.descriptions} locale={locale} />
                      </>
                    }
                  >
                    {visit && href && (
                      <a href={href} className={workLink}>
                        {m.addon_origin_return({}, o)}
                      </a>
                    )}
                    {(session === 'signed-in' || guestReturnTo) && (
                      <WorkSections
                        compact
                        locale={locale}
                        title={label.text}
                        sections={[
                          { id: 'addon-current', label: m.addon_base_current_title({}, o) },
                          { id: 'addon-edit', label: m.addon_base_workspace_title({}, o) },
                        ]}
                      />
                    )}
                  </WorkIdentity>
                </div>
              )}
              {read.public && (
                <section className="min-w-0 space-y-3">
                  <h2 id="addon-current" tabIndex={-1} className={workSectionTarget + ' text-xl font-semibold'}>
                    {m.addon_base_current_title({}, o)}
                  </h2>
                  {!addonFields(read.release).includes(addonBase) && (
                    <p role="status">{m.addon_base_withdrawn({}, o)}</p>
                  )}
                  <AddonBaseCurrent
                    read={read as AddonReadyRead & { public: NonNullable<AddonReadyRead['public']> }}
                    locale={locale}
                  />
                </section>
              )}
              {id && read.workId && (
                <section className="min-w-0 space-y-2 border-t border-border pt-3">
                  <h2 className="text-sm font-medium text-muted-foreground">{m.addon_base_context_title({}, o)}</h2>
                  <ContentItemFrame
                    as="div"
                    data-slot="profile-work-reference"
                    className="flex min-w-0 items-start justify-between gap-2"
                  >
                    {read.work ? (
                      <>
                        <ContentItemHeading level={3} className="min-w-0 text-lg leading-snug font-semibold md:text-xl">
                          <ContentItemTitleLink
                            stretch={false}
                            className={addonLinkTarget + ' underline underline-offset-4'}
                            lang={pageText(read.work.subject.labels, locale).lang}
                            href={
                              subjectHref(
                                { id: read.work.subject.id, label: pageText(read.work.subject.labels, locale).text },
                                locale,
                              ).href
                            }
                          >
                            {pageText(read.work.subject.labels, locale).text || m.subject_value_unlabelled({}, o)}
                          </ContentItemTitleLink>
                        </ContentItemHeading>
                        {read.workIssue && <EditorFailure locale={locale} reason={read.workIssue} />}
                      </>
                    ) : (
                      <EditorFailure locale={locale} reason={read.workIssue ?? 'unavailable'} />
                    )}
                    {read.work && (
                      <ResourceDetails label={m.profile_work_reference_details({}, o)} locale={locale}>
                        <code tabIndex={0} className="block select-text wrap-anywhere">
                          {read.work.subject.id}
                        </code>
                      </ResourceDetails>
                    )}
                  </ContentItemFrame>
                </section>
              )}
            </section>
            {!id && (
              <>
                <EntityPicker
                  placeholder={m.addon_choose_existing({}, o)}
                  label={m.addon_choose_existing({}, o)}
                  value={[]}
                  src={coverSrc}
                  disabled={session !== 'signed-in'}
                  search={async (text, signal) =>
                    (await search(text, signal)).filter((entry) => entry.types.includes(addonType))
                  }
                  onValueChange={(items) => {
                    if (items[0]) setId(items[0].id);
                    if (!lifetime.active()) return;
                  }}
                />
                <AddonProfileCreate
                  read={read}
                  locale={locale}
                  session={session}
                  transport={transport}
                  search={search}
                  onCreated={setCreated}
                />
                {created?.reader.state === 'ready' && (
                  <a className={buttonVariants({ className: addonActionTarget })} href={`${created.reader.href}/addon`}>
                    {m.addon_correct({}, o)}
                  </a>
                )}
              </>
            )}
            {read.public && (session === 'signed-in' || guestReturnTo) && (
              <div id="addon-edit" tabIndex={-1} className={workSectionTarget + ' border-b border-border'}>
                <ProfileTask task="base" guestReturnTo={guestReturnTo} label={m.addon_base_workspace_title({}, o)}>
                  {!guestReturnTo && (
                    <RelationEditor
                      embedded
                      key={`base-relations:${id}:${baseEditorRevision}`}
                      id={read.public.subject.id}
                      locale={locale}
                      search={search}
                      propertyIds={[addonBase]}
                      initialProperty={addonBase}
                      resolveTarget={resolveBaseTarget}
                      navigation={(state) => (
                        <>
                          <RelationEditorNavigation {...state} />
                          {state.dirty && (
                            <Button
                              className="ui-control"
                              variant="outline"
                              disabled={state.pending}
                              onClick={() => setBaseEditorRevision((revision) => revision + 1)}
                            >
                              {m.addon_base_discard_draft({}, o)}
                            </Button>
                          )}
                        </>
                      )}
                      onSelected={() => {
                        void query.refetch();
                      }}
                      transport={relations(read.public.subject.id)}
                    />
                  )}
                </ProfileTask>
                <ProfileTask task="facts" guestReturnTo={guestReturnTo} label={m.facts_title({}, o)}>
                  {!guestReturnTo && (
                    <SubjectFacts
                      embedded
                      key={`facts:${id}`}
                      initial={addonFacts(read)}
                      locale={locale}
                      transport={facts(read.public.subject.id)}
                      review={(property, token) => review(read.public!.subject.id, property, token)}
                    />
                  )}
                </ProfileTask>
                <ProfileTask
                  task="classification"
                  guestReturnTo={guestReturnTo}
                  label={m.addon_classification_title({}, o)}
                  expanded={!!classificationHandoffToken}
                >
                  {!guestReturnTo && (
                    <AddonClassifications
                      read={{ ok: true, release: read.release, public: read.public, source: null }}
                      locale={locale}
                      search={search}
                      transport={facts(read.public.subject.id)}
                      review={(field, token) => review(read.public!.subject.id, field, token)}
                      visible={visible && session === 'signed-in'}
                      revision={`${id}:${session}`}
                      {...(classificationHandoffToken ? { handoffToken: classificationHandoffToken } : {})}
                      {...(handoffReader ? { handoffReader } : {})}
                      {...(handoffReaderLive ? { handoffReaderLive } : {})}
                    />
                  )}
                </ProfileTask>
                <ProfileTask task="relations" guestReturnTo={guestReturnTo} label={m.relation_title({}, o)}>
                  {!guestReturnTo && (
                    <RelationEditor
                      embedded
                      key={`relations:${id}`}
                      id={read.public.subject.id}
                      locale={locale}
                      search={search}
                      excludedProperties={[addonBase]}
                      onSelected={() => {
                        void query.refetch();
                      }}
                      transport={relations(read.public.subject.id)}
                    />
                  )}
                </ProfileTask>
              </div>
            )}
            {read.public && visible && <AddonCurrentFacts read={read.public} release={read.release} locale={locale} />}
          </div>
        </CatalogueCurrentReading>
      )}
      {id && session !== 'signed-in' && session !== 'signed-out' && (
        <p role="status">{session === 'unavailable' ? m.correction_unavailable({}, o) : m.candidate_loading({}, o)}</p>
      )}
      {(!visible || !read?.public) && reloadFields}
    </article>
  );
}

function AddonCurrentFacts({
  read,
  release,
  locale,
}: {
  read: NonNullable<AddonReadyRead['public']>;
  release: AddonReadyRead['release'];
  locale: string;
}) {
  const o = { locale: locale as never };
  const fields = addonFields(release).filter(
    (property) => property !== addonBase && read.subject.statements[property]?.length,
  );
  if (!fields.length) return null;
  return (
    <section className="min-w-0">
      <h2 className="pb-3 text-xl font-semibold">{m.candidate_current({}, o)}</h2>
      <dl className="divide-y divide-border border-t border-border">
        {fields.map((property) => {
          const label = pageText(release.properties[property]?.labels, locale);
          return (
            <div key={property} className={specialistRow}>
              <dt className="text-sm font-medium" lang={label.lang}>
                {label.text || property}
              </dt>
              <dd className="min-w-0 space-y-2">
                {read.subject.statements[property]!.map((statement) => {
                  const value = (
                    <div className="min-w-0 space-y-1">
                      <CandidateValue snak={statement} related={read.related} locale={locale} />
                      <AddonEvidence statement={statement} read={read} release={release} locale={locale} />
                    </div>
                  );
                  return spoilerLevel(statement) > 0 ? (
                    <SpoilerBlur
                      key={statement.id}
                      label={m.subject_spoiler_show({}, o)}
                      hideLabel={m.subject_spoiler_hide({}, o)}
                    >
                      {value}
                    </SpoilerBlur>
                  ) : (
                    <div key={statement.id}>{value}</div>
                  );
                })}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

function AddonEvidence({
  statement,
  read,
  release,
  locale,
}: {
  statement: NonNullable<AddonReadyRead['public']>['subject']['statements'][string][number];
  read: NonNullable<AddonReadyRead['public']>;
  release: AddonReadyRead['release'];
  locale: string;
}) {
  const options = { locale: locale as never };
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {statement.rank === 'preferred'
          ? m.relation_preferred({}, options)
          : statement.rank === 'deprecated'
            ? m.relation_deprecated({}, options)
            : m.relation_normal({}, options)}
      </p>
      {!!statement.qualifiers.length && (
        <dl className="space-y-2 text-sm">
          {statement.qualifiers.map((part, index) => (
            <div key={index}>
              <dt className="text-muted-foreground">
                {pageText(release.properties[part.property.id]?.labels ?? {}, locale).text || part.property.id}
              </dt>
              <dd>
                <CandidateValue snak={part} related={read.related} locale={locale} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {!!statement.references.length && (
        <div className="space-y-2 text-sm">
          <p className="text-muted-foreground">{m.relation_citation({}, options)}</p>
          <StatementReferenceGroups
            references={statement.references}
            locale={locale}
            label={(id) => pageText(release.properties[id]?.labels, locale)}
            value={(part) => <CandidateValue snak={part} related={read.related} locale={locale} />}
          />
        </div>
      )}
    </>
  );
}

function AddonBaseCurrent({
  read,
  locale,
}: {
  read: AddonReadyRead & { public: NonNullable<AddonReadyRead['public']> };
  locale: string;
}) {
  const options = { locale: locale as never };
  const statements = read.public.subject.statements[addonBase] ?? [];
  const unresolved = read.public.subject.resolution?.[addonBase] === 'unresolved';
  if (unresolved && !statements.length) return <p role="status">{m.addon_base_current_unresolved({}, options)}</p>;
  if (!unresolved && !statements.length) return <p>{m.addon_base_current_empty({}, options)}</p>;
  return (
    <div className="space-y-3">
      {unresolved ? (
        <p role="status">{m.addon_base_current_unresolved({}, options)}</p>
      ) : (
        <p className="text-sm text-muted-foreground">{m.addon_base_current_membership({}, options)}</p>
      )}
      {statements.map((statement) => {
        const row = (
          <ContentItemFrame key={statement.id} as="div" className="min-w-0 space-y-2 border-t border-border py-3">
            <div className="space-y-1">
              <CandidateValue snak={statement} related={read.public.related} locale={locale} />
            </div>
            <AddonEvidence statement={statement} read={read.public} release={read.release} locale={locale} />
          </ContentItemFrame>
        );
        return spoilerLevel(statement) > 0 ? (
          <SpoilerBlur
            key={statement.id}
            label={m.subject_spoiler_show({}, options)}
            hideLabel={m.subject_spoiler_hide({}, options)}
          >
            {row}
          </SpoilerBlur>
        ) : (
          row
        );
      })}
    </div>
  );
}
