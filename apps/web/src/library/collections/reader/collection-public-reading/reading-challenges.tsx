import {
  checkReadingChallenge,
  sameReadingChallenge,
  validReadingChallenge,
  type ChallengeSelection,
} from '@rezics/operations/resource';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers } from '@rezics/ui/short-identifier';
import { isNotFound } from '@tanstack/react-router';
import { Check, ChevronRight, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { collectionSharedMemberAddress } from '../../../../subject/collection-return';
import { LibraryDisclosureSummary } from '../../../disclosure-summary';
import { ChallengeMinimum } from '../../challenge-minimum';
import { clubLabels } from '../../club-labels';
import { readingDate, readingTarget } from '../../reading-schedule';
import { challengeId, readChallenges, type SavedChallenge } from './challenge-shelf';
import { readSharedCollectionMember } from './guide-start-query';
import { saveChallenge } from './reading-shelf';
import { shelfLabels } from './reading-shelf-labels';
import { readingSession } from './session-file';
import { savedSessions } from './session-notes';
import { useReadingShelf, useShelfRevision, useShelfVisit } from './use-reading-shelf';

async function readStop(collectionId: string, memberId: string, signal: AbortSignal) {
  try {
    const page = await readSharedCollectionMember({ data: { collectionId, memberId }, signal });
    const target = readingTarget(page.member.note);
    if (!target) return;
    const stop = readingSession(page, target);
    if (stop)
      return { stop, revision: page.collection.revision, ...(target.challenge ? { challenge: target.challenge } : {}) };
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

async function review(selection: ChallengeSelection, owner: string | null, signal: AbortSignal) {
  const marks = savedSessions(owner);
  if (!marks) throw new Error('Unreadable personal marks');
  return checkReadingChallenge(selection, marks, readStop, signal);
}

type Report = Awaited<ReturnType<typeof review>>;
type Shelf = { owner: string | null; rows: SavedChallenge[]; version: number };

function useChallenges() {
  const { owner } = useReadingShelf();
  const version = useShelfRevision();
  const [loaded, setLoaded] = useState<Shelf | null>();
  useEffect(() => {
    try {
      setLoaded({ owner, version, rows: readChallenges(owner) });
    } catch {
      setLoaded(null);
    }
  }, [owner, version]);
  return loaded && (loaded.owner !== owner || loaded.version !== version) ? undefined : loaded;
}

function address(collectionId: string, id: string) {
  return collectionSharedMemberAddress('/' + getLocale() + '/collections/' + collectionId, id);
}

function Progress({ result }: { result: Report }) {
  const text = clubLabels();
  const { entries, state, count } = result;
  const rows = entries.flatMap(({ stop }) => (stop ? [stop] : []));
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.day, row.chapter, row.title],
  );
  if (state === 'changed') return <p role="status">{text.changed}</p>;
  return (
    <>
      <p className="flex flex-wrap items-center gap-2 font-medium tabular-nums" role="status">
        {state === 'complete' && (
          <span className="inline-flex items-center gap-2">
            <Trophy className="size-4" aria-hidden />
            {text.complete}
          </span>
        )}
        <span>
          {state === 'unavailable' ? (
            text.missing
          ) : (
            <>
              {m.library_entry_progress()} · {count} / {entries.length}
            </>
          )}
        </span>
      </p>
      <ol className="divide-y border-y">
        {entries.map(({ id, stop, finished }) => (
          <li key={id} className="flex flex-wrap items-center gap-x-2">
            {stop ? (
              <>
                <a
                  className="ui-control flex min-w-0 flex-1 items-center justify-between gap-3 py-2 underline-offset-4 hover:underline"
                  href={address(stop.collectionId, id)}
                >
                  <span className="min-w-0 wrap-anywhere">
                    <span className="block font-medium">
                      {stop.chapter} · {stop.title}
                    </span>
                    <time dateTime={stop.day} className="text-muted-foreground">
                      {readingDate(stop.day, getLocale())}
                    </time>
                  </span>
                  {finished && (
                    <span>
                      <Check aria-hidden className="size-4" />
                      <span className="sr-only">{m.collection_session_finished()}</span>
                    </span>
                  )}
                  <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                </a>
                {peers.has(id) && <ResourceIdentifier value={id} peers={peers.get(id)} />}
              </>
            ) : (
              <p className="py-2 text-muted-foreground">{m.collection_plan_missing()}</p>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

function ReviewChallenge({
  selection,
  shelf,
  saved,
}: {
  selection: ChallengeSelection;
  shelf: Shelf;
  saved?: SavedChallenge | undefined;
}) {
  const { owner } = shelf;
  const signal = useShelfVisit(owner);
  const [result, setResult] = useState<Report | 'failed'>();
  const [attempt, retry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);
  const [minimum, setMinimum] = useState(selection.minimum);
  const text = clubLabels();
  const [choice] = useState(selection);
  const started = !!saved && sameReadingChallenge({ ...choice, minimum }, saved);

  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    review(choice, owner, controller.signal).then(
      (report) => {
        if (!controller.signal.aborted) setResult(report);
      },
      () => {
        if (!controller.signal.aborted) setResult('failed');
      },
    );
    return () => controller.abort();
  }, [choice, owner, attempt]);

  async function change(next: SavedChallenge | null) {
    if (saving) return;
    const visit = signal();
    setSaving(true);
    const outcome = await saveChallenge(owner, saved, next, visit);
    if (visit.aborted) return;
    setSaving(false);
    if (outcome !== 'saved')
      setError(
        outcome === 'full' ? text.full : outcome === 'changed' ? m.collection_transfer_changed() : shelfLabels().failed,
      );
  }

  const initial =
    result && result !== 'failed' && result.state !== 'changed' && result.state !== 'unavailable'
      ? result.entries[0]?.stop
      : undefined;
  const guide = initial && [initial.guide, initial.chapter].join(' · ').slice(0, 256);
  return (
    <div className="max-w-prose space-y-3 pt-2 pb-3 text-sm">
      <p>{text.scope}</p>
      {!choice.anchor && <ChallengeMinimum total={choice.members.length} value={minimum} change={setMinimum} />}
      {!result ? (
        <p role="status">{m.collection_lists_agenda_loading()}</p>
      ) : result === 'failed' ? (
        <p role="alert">{m.collection_lists_agenda_error()}</p>
      ) : (
        <Progress
          result={
            result.state === 'active' || result.state === 'complete'
              ? { ...result, minimum, state: result.count >= minimum ? 'complete' : 'active' }
              : result
          }
        />
      )}
      {choice.anchor && result && result !== 'failed' && result.state === 'changed' && (
        <a
          href={address(choice.collectionId, choice.anchor)}
          className="ui-control inline-flex items-center font-medium underline underline-offset-4"
        >
          {text.open}
        </a>
      )}
      {!started && guide && (
        <p className="text-muted-foreground">
          {text.saveScope} {owner ? shelfLabels().scope : m.collection_session_scope()}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {guide && !started && (
          <Button
            className="ui-control"
            type="button"
            disabled={saving}
            onClick={() => void change({ ...choice, minimum, title: guide })}
          >
            {saved ? text.replace : text.save}
          </Button>
        )}
        {result && (
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={saving}
            onClick={() => retry(attempt + 1)}
          >
            {result === 'failed' ? m.library_collections_retry() : text.check}
          </Button>
        )}
        {saved && (
          <Button
            type="button"
            variant={removing ? 'destructive' : 'ghost'}
            className="ui-control"
            disabled={saving}
            onClick={() => (removing ? void change(null) : setRemoving(true))}
          >
            {removing ? m.own_media_confirm_remove() : text.leave}
          </Button>
        )}
        {removing && (
          <Button type="button" className="ui-control" variant="ghost" onClick={() => setRemoving(false)}>
            {m.library_collection_cancel()}
          </Button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Challenge({
  selection,
  shelf,
  title,
}: {
  selection: ChallengeSelection;
  shelf: Shelf | null | undefined;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const saved = shelf?.rows.find((row) => challengeId(row) === challengeId(selection));
  const proposed =
    !selection.anchor && saved && sameReadingChallenge({ ...selection, minimum: saved.minimum }, saved)
      ? saved
      : selection;
  const valid = validReadingChallenge(selection) && (!selection.anchor || selection.members.includes(selection.anchor));
  return (
    <details
      className="min-w-0 max-w-prose text-sm"
      data-reading-challenge
      onToggle={(event) => {
        if (event.currentTarget === event.target) setOpen(event.currentTarget.open);
      }}
    >
      <LibraryDisclosureSummary className="font-medium">
        <span className="min-w-0 wrap-anywhere">
          {title} · {clubLabels().rule} {proposed.minimum}
          {saved && sameReadingChallenge(proposed, saved) && (
            <span className="ms-2 text-muted-foreground" role="status">
              {m.collection_reading_saved()}
            </span>
          )}
        </span>
      </LibraryDisclosureSummary>
      {open &&
        (!valid ? (
          <p role="alert">{clubLabels().missing}</p>
        ) : shelf === null ? (
          <p role="alert">{shelfLabels().failed}</p>
        ) : (
          shelf && (
            <ReviewChallenge
              key={JSON.stringify([selection, shelf.owner, shelf.version])}
              selection={proposed}
              shelf={shelf}
              saved={saved}
            />
          )
        ))}
    </details>
  );
}

export function ChallengeOffer({ selection }: { selection: ChallengeSelection }) {
  const shelf = useChallenges();
  return (
    <Challenge selection={selection} shelf={shelf} title={selection.anchor ? clubLabels().club : clubLabels().create} />
  );
}

export function MyChallenges({ collectionId }: { collectionId?: string }) {
  const shelf = useChallenges();
  const text = clubLabels();
  const rows = shelf?.rows.filter((row) => !collectionId || row.collectionId === collectionId);
  if (collectionId && !rows?.length) return null;
  return (
    <details className="min-w-0 max-w-prose text-sm" data-my-challenges>
      <LibraryDisclosureSummary className="font-medium">
        {text.mine}
        {rows?.length ? ' (' + rows.length + ')' : ''}
      </LibraryDisclosureSummary>
      {shelf === null && <p role="alert">{shelfLabels().failed}</p>}
      {rows && !rows.length && <p className="text-muted-foreground">{text.hint}</p>}
      {rows?.map((row) => (
        <Challenge
          key={challengeId(row)}
          title={(row.anchor ? text.club : text.personal) + ' · ' + row.title}
          selection={row}
          shelf={shelf}
        />
      ))}
    </details>
  );
}
