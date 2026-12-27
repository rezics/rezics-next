import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Identifier } from '../../identifier';
import { editionNames } from '../model/library-model';
import { InstallationFilters, matchesInstallation, type InstallationFilter } from '../../installation-filter';
import { PlatformPicker } from '../../platform-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  typedShelves,
  type OwnedPage,
  type PlatformChoice,
  type SourceChoice,
  type SourceResults,
  type SourceDirectory,
  type SourcePage,
  type SourceProblem,
  type SourceReview,
} from '../../../shared/library-cloud';
import { Failure, Pending, useAction } from '../../actions';
import type { CloudProps } from '../../cloud-props';

const problems: Record<SourceProblem, string> = {
  missing: 'Source missing or no longer visible. Retry or remove it from your selection.',
  denied: 'Access denied. Review this device’s Library and Collection permissions.',
  revoked: 'Access expired or was revoked. Sign in again to retry.',
  preparing: 'REZICS is preparing this Collection. Try again shortly.',
  stale: 'This page has changed. Start at the first page again.',
  unavailable: 'Could not read this source. Check the connection and retry.',
};

function sourcePeers(choices: SourceChoice[]) {
  return identityPeers(
    choices,
    (choice) => choice.source.id,
    (choice) => [choice.title, choice.source.kind, choice.membership],
  );
}

function sourceTitle(choice: SourceChoice, peers?: readonly string[]) {
  const id = choice.source.id;
  if (choice.title === id) return 'Unnamed collection ' + shortenIdentifier(id, peers);
  return peers ? choice.title + ' ' + shortenIdentifier(id, peers) : choice.title;
}

function SourceName({ choice, peers }: { choice: SourceChoice; peers: readonly string[] | undefined }) {
  return (
    <div className="row-text">
      <strong className="wrap-anywhere">
        <bdi>{choice.title === choice.source.id ? 'Unnamed collection' : choice.title}</bdi>{' '}
        {(peers || choice.title === choice.source.id) && (
          <Identifier value={choice.source.id} peers={peers} label="Collection" />
        )}
      </strong>
      <span className="muted wrap-anywhere">
        {choice.source.kind === 'shelf'
          ? 'Library shelf'
          : choice.membership === 'curated'
            ? 'Manual Collection'
            : choice.membership === 'dynamic'
              ? 'Dynamic Collection'
              : 'Collection'}
      </span>
    </div>
  );
}

type MatchesProps = Pick<CloudProps, 'instances' | 'openGame'> & {
  page: SourceResults;
  title: string;
  owned?: boolean;
  next(): void;
  pending: boolean;
  installed: InstallationFilter;
  setInstalled(value: InstallationFilter): void;
};

function Matches({ instances, openGame, page, title, owned, pending, next, installed, setInstalled }: MatchesProps) {
  const bySubject = useMemo(() => {
    const index = new Map<string, CloudProps['instances'][number][]>();
    for (const instance of instances) {
      if (!instance.subjectId || !matchesInstallation(instance, installed)) continue;
      const id = instance.subjectId.toLowerCase();
      const copies = index.get(id);
      if (copies) copies.push(instance);
      else index.set(id, [instance]);
    }
    return index;
  }, [instances, installed]);
  const entries = page.entries.map(({ subjectId, title }, index) => ({
    subjectId,
    title,
    index,
    matches: bySubject.get(subjectId.toLowerCase()) ?? [],
  }));
  const visible = installed !== 'all' ? entries.filter(({ matches }) => matches.length) : entries;
  const editions = editionNames(instances);
  const peers = identityPeers(
    visible,
    (row) => row.subjectId,
    (row) => [row.title, ...row.matches.map((game) => [game.name, editions.get(game.id)].filter(Boolean).join(' · '))],
  );
  return (
    <section aria-label={title} className="grid min-w-0 gap-2 border-l-2 border-border pl-3">
      <div className="section-heading">
        <span className="muted" role="status">
          {visible.length} of {entries.length} entries on this page
        </span>
        <InstallationFilters instances={instances} value={installed} change={setInstalled} />
      </div>
      {page.metadataUnavailable && (
        <p className="muted">
          {owned
            ? 'Some copies could not be classified as games. This page may be incomplete.'
            : 'Some catalogue titles are temporarily unavailable.'}
        </p>
      )}
      {!visible.length && (
        <p>{installed !== 'all' ? 'No linked installations on this page.' : 'No visible entries on this page.'}</p>
      )}
      <ul className="rows">
        {visible.map(({ subjectId, title, index, matches }) => (
          <li key={index} className="row-item row-content">
            <div className="row-text">
              <strong className="wrap-anywhere">
                <bdi>{title || matches[0]?.name || 'Title unavailable'}</bdi>{' '}
                {((!title && !matches.length) || peers.has(subjectId)) && (
                  <Identifier value={subjectId} peers={peers.get(subjectId)} label="Catalogue game" />
                )}
              </strong>
              {!matches.length && <span className="muted">No linked installation</span>}
            </div>
            <div className="actions">
              {matches.map(({ id, name }) => (
                <Button
                  size="sm"
                  variant="outline"
                  key={id}
                  onClick={() => openGame(id)}
                  className="h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere"
                >
                  Open <bdi>{[name, editions.get(id)].filter(Boolean).join(' · ')}</bdi>
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {page.next && (
        <Button variant="outline" className="justify-self-start" disabled={pending} onClick={next}>
          Next page
        </Button>
      )}
    </section>
  );
}

function Sources({ api, accountId, instances, openGame, refresh }: CloudProps) {
  const { run, pending, error } = useAction();
  const [review, setReview] = useState<SourceReview>();
  const [original, setOriginal] = useState<SourceChoice[]>([]);
  const [platforms, setPlatforms] = useState<PlatformChoice[]>();
  const [owned, setOwned] = useState<{ platform: PlatformChoice; result: OwnedPage }>();
  const [directory, setDirectory] = useState<SourceDirectory>();
  const [installed, setInstalled] = useState<InstallationFilter>('all');
  const [page, setPage] = useState<SourcePage>();
  const [receipt, setReceipt] = useState<'saved' | 'queued'>();
  const active = useRef<string | undefined>(undefined);
  useEffect(
    () => () => {
      if (active.current) void api.closeLibrarySources(active.current).catch(() => {});
      active.current = undefined;
    },
    [api, accountId],
  );

  function update(load: () => Promise<SourceReview>) {
    const session = active.current;
    void run(async () => {
      setPage(undefined);
      setPlatforms(undefined);
      setOwned(undefined);
      const value = await load();
      if (active.current === session) setReview(value);
    });
  }

  function open(saved: boolean) {
    setReview(undefined);
    setDirectory(undefined);
    setReceipt(undefined);
    const request = crypto.randomUUID();
    active.current = request;
    setOriginal([]);
    update(async () => {
      const result = await api.openLibrarySources(accountId, saved, request);
      if (saved && active.current === request) setOriginal(result.selected);
      return result;
    });
  }

  const selected = review?.selected ?? [];
  const inUse = sourcePeers(selected);
  const previous = sourcePeers(original);
  const available = sourcePeers(directory?.status === 'ready' ? directory.choices : []);
  const ids = selected.map(({ source }) => source.id);
  const saved = review?.saved;
  const changed = saved && (ids.length !== saved.ids.length || ids.some((id, i) => saved.ids[i] !== id));

  function browse(next?: string) {
    if (!review) return;
    void run(async () => {
      setDirectory(undefined);
      setDirectory(await api.listLibraryCollections(review.handle, next));
    });
  }

  function select(order: string[]) {
    if (review) update(() => api.selectLibrarySources(review.handle, order));
  }

  function move(index: number, delta: number) {
    const order = [...ids];
    const moved = order.splice(index, 1);
    order.splice(index + delta, 0, ...moved);
    select(order);
  }

  function searchPlatforms(term: string) {
    if (!review) return;
    void run(async () => {
      setPage(undefined);
      setOwned(undefined);
      setPlatforms(undefined);
      setPlatforms(await api.searchLibraryPlatforms(review.handle, term.trim()));
    });
  }

  function readOwned(platform: PlatformChoice, next?: string) {
    if (!review) return;
    void run(async () => {
      setPage(undefined);
      setOwned(undefined);
      setDirectory(undefined);
      if (owned?.platform.id !== platform.id) setInstalled('all');
      const result = await api.readOwnedGames(review.handle, platform.id, next);
      setOwned({ platform, result });
    });
  }

  function read(id: string, next?: string) {
    if (!review) return;
    void run(async () => {
      setPage(undefined);
      setOwned(undefined);
      if (page?.choice.source.id !== id) setInstalled('all');
      setDirectory(undefined);
      const result = await api.readLibrarySource(review.handle, id, next);
      setReview({ ...review, selected: selected.map((choice) => (choice.source.id === id ? result.choice : choice)) });
      if (!result.choice.problem) setPage(result);
    });
  }

  function save() {
    if (!review) return;
    void run(async () => {
      setReceipt(await api.saveLibrarySources(review.handle));
      refresh();
    });
  }

  function add(choice: SourceChoice) {
    const { id } = choice.source;
    const included = ids.includes(id);
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={pending || included || ids.length >= 32 || !!receipt}
        aria-label={(included ? 'Selected ' : 'Add ') + sourceTitle(choice, available.get(choice.source.id))}
        onClick={() => select([...ids, id])}
      >
        {included ? 'Selected' : 'Add'} {choice.source.kind === 'shelf' && choice.title}
      </Button>
    );
  }

  return (
    <section className="grid min-w-0 gap-4 border-t border-border pt-5" aria-labelledby="library-sources">
      <div className="grid gap-1">
        <h2 id="library-sources">Library sources</h2>
        <p className="muted">
          Browse games you own on a platform, or combine shelves and Collections to find linked games on this device.
        </p>
      </div>
      <div className="actions">
        <Button variant={review ? 'outline' : 'default'} disabled={pending} onClick={() => open(true)}>
          {review
            ? changed && !receipt
              ? 'Discard changes and reload'
              : 'Reload saved sources'
            : 'Load saved sources'}
        </Button>
        {!review && (
          <Button variant="outline" disabled={pending} onClick={() => open(false)}>
            Browse without saving
          </Button>
        )}
      </div>
      <Failure error={error} />
      {pending && <Pending>Updating Library sources…</Pending>}
      {review && (
        <>
          <section className="grid min-w-0 gap-2" aria-label="Games I own">
            <h3>Games I own</h3>
            <p className="muted">
              Search for a platform to see games marked Owned in your private Library, including games you haven’t
              installed.
            </p>
            <PlatformPicker
              disabled={pending}
              results={platforms}
              search={searchPlatforms}
              clear={() => {
                setPlatforms(undefined);
                setOwned(undefined);
              }}
              choose={readOwned}
              action={(platform) => (owned?.platform.id === platform.id ? 'First page' : 'Owned on ' + platform.title)}
            />
            {owned && (
              <>
                <h4>
                  Owned on <bdi>{owned.platform.title}</bdi>
                </h4>
                {owned.result.status === 'ready' ? (
                  <Matches
                    title={'Owned on ' + owned.platform.title}
                    owned
                    instances={instances}
                    openGame={openGame}
                    page={owned.result.page}
                    pending={pending}
                    installed={installed}
                    setInstalled={setInstalled}
                    next={() => {
                      if (owned.result.status === 'ready')
                        readOwned(owned.platform, owned.result.page.next ?? undefined);
                    }}
                  />
                ) : (
                  <Failure
                    error={
                      owned.result.status === 'denied'
                        ? 'Allow this device to list private Library copies and read game Subjects.'
                        : problems[owned.result.status]
                    }
                  />
                )}
              </>
            )}
          </section>
          {!receipt && (
            <div className="grid gap-2">
              <div className="actions">
                {typedShelves.map((choice) => (
                  <span key={choice.source.id}>{add(choice)}</span>
                ))}
                <Button variant="outline" size="sm" disabled={pending} onClick={() => browse()}>
                  {directory ? 'First Collections page' : 'Browse my Collections'}
                </Button>
              </div>
              {directory &&
                (directory.status === 'ready' ? (
                  <>
                    <ul className="rows" aria-label="Available Collections">
                      {directory.choices.map((choice) => (
                        <li key={choice.source.id} className="row-item row-content">
                          <SourceName choice={choice} peers={available.get(choice.source.id)} />
                          {add(choice)}
                        </li>
                      ))}
                    </ul>
                    {!directory.choices.length && <p>No Collections on this page.</p>}
                    <div className="actions">
                      {directory.next && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={pending}
                          onClick={() => browse(directory.next ?? undefined)}
                        >
                          Next Collections page
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" disabled={pending} onClick={() => setDirectory(undefined)}>
                        Hide Collections
                      </Button>
                    </div>
                  </>
                ) : (
                  <Failure error={problems[directory.status]} />
                ))}
            </div>
          )}
          <h3>Selected sources · {ids.length} of 32</h3>
          {!ids.length && <p className="muted">No sources selected.</p>}
          <ol className="rows" aria-label="Selected sources">
            {selected.map((choice, index) => {
              const { id } = choice.source;
              const current = page?.choice.source.id === id;
              const title = sourceTitle(choice, inUse.get(id));
              return (
                <li key={id} className="grid min-w-0 gap-2">
                  <div className="row-item row-content">
                    <SourceName choice={choice} peers={inUse.get(id)} />
                    <div className="actions">
                      {!receipt && (
                        <>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            disabled={pending || index === 0}
                            aria-label={'Move ' + title + ' up'}
                            onClick={() => move(index, -1)}
                          >
                            <ArrowUp />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            disabled={pending || index === ids.length - 1}
                            aria-label={'Move ' + title + ' down'}
                            onClick={() => move(index, 1)}
                          >
                            <ArrowDown />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            disabled={pending}
                            aria-label={'Remove ' + title}
                            onClick={() => select(ids.filter((item) => item !== id))}
                          >
                            <X />
                          </Button>
                        </>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => read(id)}
                        aria-label={(current ? 'First page of ' : choice.problem ? 'Retry ' : 'Read ') + title}
                      >
                        {current ? 'First page' : choice.problem ? 'Retry' : 'Read'}
                      </Button>
                    </div>
                  </div>
                  <Failure error={choice.problem && problems[choice.problem]} />
                  {current && page && (
                    <Matches
                      title={title}
                      instances={instances}
                      openGame={openGame}
                      page={page}
                      pending={pending}
                      installed={installed}
                      setInstalled={setInstalled}
                      next={() => read(id, page.next ?? undefined)}
                    />
                  )}
                </li>
              );
            })}
          </ol>
          {receipt ? (
            <p role="status">
              {receipt === 'saved'
                ? 'Saved. Reload for the latest revision before editing again.'
                : 'Upload not confirmed. Review or retry this change in the sync queue.'}
            </p>
          ) : !saved ? (
            <p className="muted">Temporary selection. Loading saved sources or leaving this page discards it.</p>
          ) : !saved.writable ? (
            <p className="muted">Revision {saved.revision} is read-only. Edits last until you reload or leave.</p>
          ) : (
            <div className="grid gap-2">
              <p className="muted">
                Revision {saved.revision} · Save these sources in this order to this account. Interrupted uploads stay
                in the sync queue.
              </p>
              {changed && !!saved.ids.length && (
                <details>
                  <summary>Previously saved order</summary>
                  <ol className="list-inside list-decimal text-sm wrap-anywhere">
                    {saved.ids.map((id) => {
                      const choice = original.find((row) => row.source.id === id);
                      return (
                        <li key={id}>
                          {choice ? (
                            <bdi>{sourceTitle(choice, previous.get(id))}</bdi>
                          ) : (
                            <Identifier value={id} peers={saved.ids} label="Source" />
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </details>
              )}
              <Button className="justify-self-start" disabled={pending || !changed} onClick={save}>
                {ids.length || !changed ? 'Save selection' : 'Clear saved selection'}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function CloudPanel(props: CloudProps) {
  return <Sources key={props.accountId} {...props} />;
}
