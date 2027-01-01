import { useSourceRetry } from './source-retry';
import { gameCue } from '../../game-cue';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { identityPeers } from '@rezics/ui/short-identifier';
import { Identifier } from '../../identifier';
import { editionNames } from '../model/library-model';
import { InstallationFilters, matchesInstallation, type InstallationFilter } from '../../installation-filter';
import { CataloguePicker } from '../../platform-picker';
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
  type SourceReview,
} from '../../../shared/library-cloud';
import { Failure, Pending, useAction } from '../../actions';
import type { CloudProps } from '../../cloud-props';
import { problems, SourceName, sourcePeers, sourceTitle } from './source-labels';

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
  const entries = page.entries.map(({ subjectId, ...choice }, index) => ({
    subjectId,
    ...choice,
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
        {visible.map(({ subjectId, title, index, matches, ...choice }) => (
          <li key={index} className="row-item row-content">
            <div className="row-text">
              <strong className="wrap-anywhere">
                <bdi>{title || matches[0]?.name || 'Title unavailable'}</bdi>{' '}
                {gameCue(choice) && <bdi className="muted">{gameCue(choice)} </bdi>}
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
  const { run: perform, pending, error } = useAction();
  const retry = useSourceRetry(pending);
  function run(work: () => Promise<unknown>) {
    retry.clear();
    return perform(work);
  }
  const [review, setReview] = useState<SourceReview>();
  const [original, setOriginal] = useState<SourceChoice[]>([]);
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

  const queued = receipt === 'queued';
  const selected = review?.selected ?? [];
  const inUse = sourcePeers(selected);
  const previous = sourcePeers(original);
  const available = sourcePeers(directory?.status === 'ready' ? directory.choices : []);
  const ids = selected.map(({ source }) => source.id);
  const saved = review?.saved;
  const changed = saved && (ids.length !== saved.ids.length || ids.some((id, i) => saved.ids[i] !== id));

  function browse(next?: string, attempt = 0) {
    if (!review) return;
    void run(async () => {
      setDirectory(undefined);
      const result = await api.listLibraryCollections(review.handle, next);
      if (!retry.schedule(result.status, next, attempt, browse)) setDirectory(result);
    });
  }

  function select(order: string[]) {
    if (review)
      update(async () => {
        const result = await api.selectLibrarySources(review.handle, order);
        setReceipt(undefined);
        return result;
      });
  }

  function move(index: number, delta: number) {
    const order = [...ids];
    const moved = order.splice(index, 1);
    order.splice(index + delta, 0, ...moved);
    select(order);
  }

  function readOwned(platform: PlatformChoice, next?: string, attempt = 0) {
    if (!review) return;
    void run(async () => {
      setPage(undefined);
      setOwned(undefined);
      setDirectory(undefined);
      if (owned?.platform.id !== platform.id) setInstalled('all');
      const result = await api.readOwnedGames(review.handle, platform.id, next);
      if (!retry.schedule(result.status, next, attempt, (cursor, n) => readOwned(platform, cursor, n)))
        setOwned({ platform, result });
    });
  }

  function read(id: string, next?: string, attempt = 0) {
    if (!review) return;
    void run(async () => {
      setPage(undefined);
      setOwned(undefined);
      if (page?.choice.source.id !== id) setInstalled('all');
      setDirectory(undefined);
      const result = await api.readLibrarySource(review.handle, id, next);
      if (retry.schedule(result.choice.problem, next, attempt, (cursor, n) => read(id, cursor, n))) return;
      setReview({ ...review, selected: selected.map((choice) => (choice.source.id === id ? result.choice : choice)) });
      if (!result.choice.problem) setPage(result);
    });
  }

  function save() {
    if (!review) return;
    void run(async () => {
      const session = active.current;
      const result = await api.saveLibrarySources(review.handle);
      if (session !== active.current) return;
      if (result === 'queued') setReceipt('queued');
      else {
        setReview(result);
        setOriginal(result.selected);
        setReceipt('saved');
      }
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
        disabled={pending || included || ids.length >= 32 || queued}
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
      {(!saved || changed || queued || error) && (
        <div className="actions">
          <Button variant={review ? 'outline' : 'default'} disabled={pending} onClick={() => open(true)}>
            {review
              ? changed && !queued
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
      )}
      <Failure error={error} />
      {pending && <Pending>Updating Library sources…</Pending>}
      {!pending && retry.waiting && <Pending>Preparing the requested page…</Pending>}
      {review && (
        <>
          <section className="grid min-w-0 gap-2" aria-label="Games I own">
            <h3>Games I own</h3>
            <p className="muted">
              Search for a platform to see games marked Owned in your private Library, including games you haven’t
              installed.
            </p>
            <CataloguePicker
              key={review.handle}
              disabled={pending}
              run={run}
              search={async (term, cursor) => {
                const page = await api.searchLibraryPlatforms(review.handle, term, cursor);
                setOwned(undefined);
                setPage(undefined);
                return page;
              }}
              clear={() => {
                retry.clear();
                setOwned(undefined);
              }}
              choose={(platform) => readOwned(platform)}
              action={(platform) => (owned?.platform.id === platform.id ? 'First page' : 'Owned on ' + platform.title)}
            />
            {owned && (
              <>
                <h4>
                  Owned on <bdi>{owned.platform.title}</bdi>{' '}
                  <Identifier value={owned.platform.id} label="Platform" full />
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
          {!queued && (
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
                      {!queued && (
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
          {receipt === 'saved' && <p role="status">Saved.</p>}
          {queued ? (
            <p role="status">Upload not confirmed. Review or retry this change in the sync queue.</p>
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
                <NativeDisclosure label="Previously saved order">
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
                </NativeDisclosure>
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
