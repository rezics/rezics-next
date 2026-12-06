import type { NativeRealmHomeObservation } from '../../../community/realm-home-native';
import type { RealmBoard } from '../../../community/space';
import { subjectHref } from '../../../subject/subject-href';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { catalogueEntries } from '../../catalogue/catalogue-entry';
import { subjectPublicationHref } from '../../pages/subject-community-navigation';
import type { CommunityRegion } from '../../pages/subject-community';
import { subjectVisitReturn, withSubjectVisitReturn } from '../../pages/subject-visit-navigation';

export type PublicCorrection = Readonly<{ subjectId: string; title: string; source: string }>;

/** Preview input. A future native caller must supply the current owner and each independently disclosed note. */
export type RealmExplanationOwnerView = Readonly<{
  realmId: string;
  subjectId: string;
  manage: NativeRealmHomeObservation['actions']['manage'];
  board: Pick<RealmBoard, 'id' | 'purpose' | 'visibility'>;
  discussion: Pick<Extract<CommunityRegion, { state: 'ready' }>, 'state' | 'context' | 'request' | 'entry'>;
  note?: Readonly<{
    realmId: string;
    boardId: string;
    subjectId: string;
    postId: string;
    revisionId: string;
    text: string;
  }>;
}>;

const link = 'text-sm font-medium text-primary underline underline-offset-4';

export function ContributionProvenance({
  correction,
  owner,
  locale,
  returnTo,
}: {
  correction: PublicCorrection;
  owner?: RealmExplanationOwnerView;
  locale: string;
  returnTo?: string;
}) {
  const subject = { id: correction.subjectId, label: correction.title };
  const changes = catalogueEntries.changes({ id: subject.id, title: subject.label, locale });
  const origin = subjectVisitReturn(returnTo, locale);
  const local = currentExplanation(owner, subject.id);
  const currentNote = local?.note;
  const destination = local?.canCompose
    ? subjectPublicationHref({
        locale,
        placeId: local.realmId,
        audienceId: local.audienceId,
        subjectId: subject.id,
        kind: 'discussion',
      })
    : undefined;
  const catalogueHref = subjectHref(subject, locale).href;

  return (
    <div className="grid min-w-0 gap-6 md:grid-cols-2">
      <section aria-label="Public catalogue" className="min-w-0 space-y-2">
        <p className="text-sm font-medium text-muted-foreground">Public catalogue</p>
        <h2 className="text-xl font-semibold">
          <a href={origin ? withSubjectVisitReturn(catalogueHref, origin, locale) : catalogueHref}>
            {correction.title}
          </a>
        </h2>
        <p className="text-sm">{correction.source}</p>
        <a className={link} href={origin ? withSubjectVisitReturn(changes.href, origin, locale) : changes.href}>
          {changes.label}
        </a>
      </section>
      {currentNote || destination ? (
        <section
          aria-label="Realm explanation"
          className="min-w-0 space-y-2 border-t border-border pt-4 md:border-s md:border-t-0 md:ps-6 md:pt-0"
        >
          <h2 className="text-lg font-semibold">Realm explanation</h2>
          {currentNote ? (
            <>
              <p className="whitespace-pre-wrap text-sm">{currentNote.text}</p>
              <a className={link} href={exactRevisionHref(currentNote, locale)}>
                Open explanation revision
              </a>
            </>
          ) : null}
          {destination ? (
            <p>
              <a className={link} href={destination}>
                Open Realm discussion composer
              </a>
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function currentExplanation(owner: RealmExplanationOwnerView | undefined, subjectId: string) {
  if (owner?.manage !== 'admitted' || owner.subjectId !== subjectId) return;
  const { board, discussion, realmId } = owner;
  const { context, entry, request } = discussion;
  if (
    discussion.state !== 'ready' ||
    board.purpose !== 'discussion' ||
    board.visibility !== 'protected' ||
    context.subjectId !== subjectId ||
    context.place.kind !== 'realm' ||
    context.place.id !== realmId ||
    request?.id !== subjectId ||
    request.place !== realmId ||
    request.threadKind !== 'discussion' ||
    request.board !== board.id ||
    entry?.state !== 'current' ||
    entry.board?.id !== board.id
  )
    return;
  const { note } = owner;
  return {
    realmId,
    audienceId: board.id,
    note: note?.subjectId === subjectId && note.realmId === realmId && note.boardId === board.id ? note : undefined,
    canCompose: entry.action === 'allowed',
  };
}
