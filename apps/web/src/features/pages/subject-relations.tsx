import type { PageContinuation } from '@rezics/composition';
import { getRouteApi, useLocation } from '@tanstack/react-router';
import type { ComponentType } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { PendingPage } from '../../shell/pending';
import { subjectReaderPartition, useSubjectReaderRefresh } from './context-reader';
import { RelationEvidenceLink, relationEvidenceHref } from './relation-evidence';
import { RelationEvidencePane } from './relation-evidence-pane';
import { RelationsView } from './relations-view';
import { SubjectLink, subjectPageMessages, viewTabLabels } from './route-support';
import { WorkFranchiseReading } from './showcase-work';
import { SubjectFrame, SubjectViewPage } from './subject-frame';
import type { RelationHistorySelection } from './subject-history';
import { RelationHistorySlot } from './subject-history-view';
import { SubjectLibraryLeaf } from './subject-library-leaf';
import { useSubjectPersonalReader } from './subject-personal-reader';

const Route = getRouteApi('/subjects/$id_/$slug_/relations');

export function SubjectRelationsReader({
  history: SubjectChangesSession,
}: {
  history: ComponentType<{
    id: string;
    locale: string;
    currentHref: string;
    relationSelection: RelationHistorySelection;
  }>;
}) {
  const coverLabels = {
    withheld: m.subject_cover_withheld(),
    reveal: m.subject_cover_reveal(),
    credit: m.subject_cover_credit(),
    via: m.subject_cover_via(),
  };
  const data = Route.useLoaderData();
  const { frame, tabs, type, relations, realm } = data;
  const currentHref = useLocation().publicHref;
  const navigate = Route.useNavigate();
  const browserSession = useSession();
  const readerKey = subjectReaderPartition(realm, data.reader, browserSession);
  const currentReader = useSubjectReaderRefresh(data.reader, readerKey);
  const personal = useSubjectPersonalReader({
    subjectId: frame.id,
    locale: getLocale(),
    view: 'relations',
    session: browserSession,
    enabled: currentReader,
  });
  const reader = personal.reader;
  const { property, evidence, evidenceProperty, evidenceKey } = Route.useSearch();
  const onWorkContinue = (continuation: PageContinuation) => {
    void navigate({
      search: (previous) => ({ ...previous, node: continuation.node, cursor: continuation.cursor }),
      hash: '#work-franchise',
      resetScroll: false,
    });
  };
  const relationHistory = (selection: RelationHistorySelection) =>
    data.configured &&
    !realm &&
    frame.id === selection.subject &&
    data.node === selection.node &&
    data.streamDirection !== 'inverse' &&
    (data.streamProperty === undefined || data.streamProperty === selection.property) ? (
      <SubjectChangesSession
        id={frame.id}
        locale={getLocale()}
        currentHref={new URL(currentHref, 'https://rezics.invalid').pathname}
        relationSelection={selection}
      />
    ) : null;
  if (!currentReader) return <PendingPage />;
  const frameElement = (
    <SubjectFrame
      frame={frame}
      realm={realm}
      locale={getLocale()}
      link={SubjectLink}
      reader={reader}
      coverLabels={coverLabels}
      unlabelled={m.subject_value_unlabelled()}
      {...(type.label ? { typeLabel: type.label } : {})}
      {...(type.ratio ? { ratio: type.ratio } : {})}
      tabs={tabs}
      tabLabels={viewTabLabels()}
      view="relations"
      {...(data.via ? { returnTo: data.via } : {})}
      library={<SubjectLibraryLeaf frame={frame} locale={getLocale()} session={browserSession} />}
    />
  );
  if (data.configured)
    return (
      <div className="mx-auto w-full min-w-0 max-w-5xl wrap-anywhere [&_[data-slot=subject-streams]]:gap-2 [&_[data-slot=subject-streams]_a]:min-h-11 [&_[data-slot=subject-streams]_a[aria-current=page]]:font-semibold">
        <RelationEvidenceLink.Provider value={realm ? undefined : relationEvidenceHref}>
          <RelationHistorySlot.Provider value={relationHistory}>
            <SubjectViewPage
              page={data.page}
              detailIdentity={data.detailIdentity}
              {...(data.via ? { returnTo: data.via } : {})}
              currentHref={currentHref}
              selectedNode={data.configured ? data.node : undefined}
              selectedStreamProperty={data.configured ? data.streamProperty : undefined}
              selectedStreamDirection={data.configured ? data.streamDirection : undefined}
              selectedCursor={data.cursor}
              onWorkContinue={onWorkContinue}
              finiteWorkRegionReader={WorkFranchiseReading}
              subjectLabel={frame.title.text}
              locale={getLocale()}
              messages={subjectPageMessages()}
              reader={reader}
              link={SubjectLink}
              view="relations"
              label={m.subject_relations()}
              relations={relations}
              frame={
                <>
                  {frameElement}
                  {!realm && evidence && evidenceProperty && (
                    <RelationEvidencePane
                      address={{
                        subject: frame.id,
                        property: evidenceProperty,
                        target: evidence,
                        ...(evidenceKey ? { key: evidenceKey } : {}),
                      }}
                      locale={getLocale()}
                      relationLabel={relations[evidenceProperty]?.forwardLabel}
                      visit={currentHref}
                      close={relationEvidenceHref(currentHref) ?? currentHref}
                    />
                  )}
                </>
              }
              renderJsonLd={false}
            />
          </RelationHistorySlot.Provider>
        </RelationEvidenceLink.Provider>
      </div>
    );
  return (
    <RelationsView
      locale={getLocale()}
      subject={{ id: frame.id, label: frame.title.text }}
      frame={frameElement}
      currentHref={currentHref}
      via={data.via}
      data={{ body: data.body, property: property ?? null }}
      relations={relations}
      value={{
        locale: getLocale(),
        link: SubjectLink,
        reader,
        unlabelled: m.subject_value_unlabelled(),
        spoilerShow: m.subject_spoiler_show(),
        labels: {
          spoilerShow: m.subject_spoiler_show(),
          documentSpoiler: m.thread_reveal_spoiler(),
          cover: coverLabels,
        },
      }}
    />
  );
}
