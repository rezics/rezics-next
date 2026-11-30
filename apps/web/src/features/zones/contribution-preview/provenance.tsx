import type { NativeRealmHomeObservation } from '../../../community/realm-home-native';
import type { RealmBoard } from '../../../community/space';
import { subjectHref } from '../../../subject/subject-href';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { catalogueEntries } from '../../catalogue/catalogue-entry';
import { communityEntryHref } from '../../pages/subject-community-navigation';
import type { CommunityRegion } from '../../pages/subject-community';
import { subjectVisitReturn, withSubjectVisitReturn } from '../../pages/subject-visit-navigation';

export type PublicCorrection = Readonly<{ subjectId: string; title: string; source: string }>;

/** A private owner view supplies the note only after its own disclosure. */
export type RealmExplanationOwnerView = Readonly<{
  realmId: string;
  subjectId: string;
  manage: NativeRealmHomeObservation['actions']['manage'];
  board: Pick<RealmBoard, 'id' | 'purpose' | 'visibility'>;
  discussion: Pick<Extract<CommunityRegion, { state: 'ready' }>, 'context' | 'request' | 'entry'>;
  note?: Readonly<{ realmId: string; subjectId: string; postId: string; revisionId: string; text: string }>;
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
  const local = owner?.subjectId === subject.id && owner.manage === 'admitted' ? owner : undefined;
  const note = local?.note;
  const currentNote = note?.subjectId === subject.id && note.realmId === local?.realmId ? note : undefined;
  const destination = local ? explanationHref(local, subject, locale, origin) : undefined;
  const catalogueHref = subjectHref(subject, locale).href;

  return (
    <div className="grid min-w-0 gap-5 md:grid-cols-2">
      <section aria-label="Public catalogue" className="min-w-0 space-y-2 rounded-xl border p-4">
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
        <section aria-label="Realm explanation" className="min-w-0 space-y-2 rounded-xl border p-4">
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
              <a className={link} href={destination}>Open Realm discussion composer</a>
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function explanationHref(
  owner: RealmExplanationOwnerView,
  subject: { id: string; label: string },
  locale: string,
  returnTo?: string,
) {
  const { board, discussion, realmId } = owner;
  const { context, entry, request } = discussion;
  if (
    board.purpose !== 'discussion' ||
    board.visibility !== 'protected' ||
    context.subjectId !== subject.id ||
    context.place.kind !== 'realm' ||
    context.place.id !== realmId ||
    request?.id !== subject.id ||
    request.place !== realmId ||
    request.threadKind !== 'discussion' ||
    request.board !== board.id ||
    entry?.state !== 'current' ||
    entry.action !== 'allowed' ||
    entry.board.id !== board.id
  )
    return;
  return communityEntryHref({
    locale,
    boardId: board.id,
    subjectId: subject.id,
    subjectLabel: subject.label,
    ...(returnTo ? { returnTo } : {}),
  });
}
