import { useEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { pageHeadContext } from '../shell/head-context';
import type { SettingsOperationAdmission } from './ports/shell';
import type { ProfileLink } from './profile-model';
import { readProfileShowcase } from './profile-showcase-read';
import { showcaseTarget, targetPath, type ShowcaseResult, type ShowcaseTarget } from './profile-showcase';

export function kindName(target: ShowcaseTarget) {
  return target.kind === 'collections' ? m.library_collection_identity() : m.own_drafts_thread();
}

type Reading = { key: string; results: ShowcaseResult[] };
type Row = { target: ShowcaseTarget; result: ShowcaseResult | undefined } | 'invalid' | undefined;

/** Check identifiers only. Editing a label or moving a row cannot associate it with a neighbour's response. */
export function useProfileShowcase(accountId: string, links: ProfileLink[], collections: SettingsOperationAdmission) {
  const origin = links.length ? pageHeadContext('/').origin : '';
  const targets = links.slice(0, 5).map((link) => showcaseTarget(link.url, origin));
  const unique = new Map<string, ShowcaseTarget>();
  for (const target of targets) {
    if (!target || target === 'invalid' || (target.kind === 'collections' && collections !== 'available')) continue;
    unique.set(targetPath(target), target);
  }
  const paths = [...unique.keys()].sort();
  const [attempt, retry] = useState(0);
  const [reading, setReading] = useState<Reading>();
  const pending =
    collections === 'unknown' &&
    targets.some((target) => target && target !== 'invalid' && target.kind === 'collections');
  const selections = JSON.stringify(pending ? [] : paths.map((path) => unique.get(path)));
  const key = JSON.stringify([accountId, selections, attempt]);
  useEffect(() => {
    setReading(undefined);
    if (selections === '[]') return;
    const controller = new AbortController();
    const { signal } = controller;
    const data: ShowcaseTarget[] = JSON.parse(selections);
    const refresh = () => retry((value) => value + 1);
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    const retire = () => {
      controller.abort();
      setReading(undefined);
    };
    window.addEventListener('pagehide', retire);
    window.addEventListener('pageshow', restore);
    void readProfileShowcase({ data, signal })
      .then((results) => {
        if (!signal.aborted) setReading({ key, results });
      })
      .catch(() => {
        if (!signal.aborted) setReading({ key, results: data.map(() => ({ state: 'failed' })) });
      });
    return () => {
      controller.abort();
      window.removeEventListener('pagehide', retire);
      window.removeEventListener('pageshow', restore);
    };
  }, [key, selections]);

  const rows = targets.map((target): Row => {
    if (!target || target === 'invalid') return target;
    const index = paths.indexOf(targetPath(target));
    if (pending) return { target, result: undefined };
    if (index < 0) return { target, result: { state: collections === 'unavailable' ? 'failed' : 'hidden' } };
    return { target, result: reading?.key === key ? reading.results[index] : undefined };
  });
  return { rows, retry: () => retry((value) => value + 1) };
}

export function availableLink(row: Row) {
  return !row || (row !== 'invalid' && row.result?.state === 'public');
}

export function LinkCheck({ row, retry }: { row: Row; retry: () => void }) {
  if (!row) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm wrap-anywhere" role="status">
      {row === 'invalid' ? (
        m.profile_showcase_exact()
      ) : !row.result ? (
        m.author_erasure_checking()
      ) : row.result.state === 'public' ? (
        <>
          <span>
            {kindName(row.target)} · <bdi>{row.result.title}</bdi>
          </span>
          <ResourceIdentifier value={row.target.id} label={row.result.title} />
        </>
      ) : row.result.state === 'hidden' ? (
        m.profile_showcase_hidden()
      ) : (
        <>
          <span>{m.profile_showcase_failed()}</span>
          <Button variant="outline" className="ui-control" type="button" onClick={retry}>
            {m.changes_retry()}
          </Button>
        </>
      )}
    </div>
  );
}
