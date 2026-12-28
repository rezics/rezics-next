import { useCallback, useEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { pageHeadContext } from '../shell/head-context';
import type { SettingsOperationAdmission } from './ports/shell';
import type { ProfileLink } from './profile-model';
import { SeriesCheck, seriesCount } from './profile-series';
import { readProfileShowcase } from './profile-showcase-read';
import {
  showcaseIdentifier,
  showcaseTarget,
  targetPath,
  type ShowcaseResult,
  type ShowcaseTarget,
} from './profile-showcase';

export function kindName(target: ShowcaseTarget) {
  if (target.kind === 'guide')
    return target.id.includes('?focus=') ? m.profile_guide_section() : m.profile_guide_page();
  if (target.kind === 'note') return m.profile_showcase_note();
  if (target.kind === 'series') return m.knowledge_series_title();
  return target.kind === 'collections' ? m.library_collection_identity() : m.own_drafts_thread();
}

type Reading = { key: string; results: ShowcaseResult[] };
type Row = { target: ShowcaseTarget; result: ShowcaseResult | undefined } | 'invalid' | undefined;

/** Check identifiers only. Editing a label or moving a row cannot associate it with a neighbour's response. */
export function useProfileShowcase(
  accountId: string,
  links: ProfileLink[],
  collections: SettingsOperationAdmission,
  mode: 'visitor' | 'editor',
) {
  const origin = links.length ? pageHeadContext('/').origin : '';
  const targets = links.slice(0, 5).map((link) => showcaseTarget(link.url, origin));
  const unique = new Map<string, ShowcaseTarget>();
  for (const target of targets) {
    if (!target || target === 'invalid' || (target.kind === 'collections' && collections !== 'available')) continue;
    if (mode === 'visitor' && target.kind === 'series') continue;
    unique.set(targetPath(target), target);
  }
  const refreshOnReturn = [...unique.values()].some(
    ({ kind }) => kind === 'series' || kind === 'note' || kind === 'guide',
  );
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
    const visibility = () => {
      if (document.visibilityState === 'hidden') retire();
      else refresh();
    };
    if (refreshOnReturn) document.addEventListener('visibilitychange', visibility);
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
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', retire);
      window.removeEventListener('pageshow', restore);
    };
  }, [key, selections, refreshOnReturn]);

  const rows = targets.map((target): Row => {
    if (!target || target === 'invalid') return target;
    // A visitor opens the exact order. Only the notebook reader may resolve its contents.
    if (mode === 'visitor' && target.kind === 'series')
      return { target, result: { state: 'public', title: seriesCount(target.id) } };
    const index = paths.indexOf(targetPath(target));
    if (pending) return { target, result: undefined };
    if (index < 0) return { target, result: { state: collections === 'unavailable' ? 'failed' : 'hidden' } };
    return { target, result: reading?.key === key ? reading.results[index] : undefined };
  });
  const recheck = useCallback(() => retry((value) => value + 1), []);
  return { rows, retry: recheck };
}

export function availableLink(row: Row) {
  return !row || (row !== 'invalid' && row.result?.state === 'public');
}

export function LinkCheck({
  id,
  row,
  retry,
  edit,
  addressShown,
  guideInput,
}: {
  id?: string | undefined;
  row: Row;
  retry: () => void;
  edit?: ((path: string) => void) | undefined;
  addressShown?: boolean;
  guideInput?: boolean;
}) {
  if (!row) return null;
  if (row !== 'invalid' && row.target.kind === 'series')
    return <SeriesCheck id={row.target.id} result={row.result} retry={retry} edit={edit} />;
  if (addressShown && row !== 'invalid' && row.target.kind === 'note' && row.result?.state === 'public')
    return (
      <div role="status">
        <bdi>{row.result.title}</bdi>
      </div>
    );
  return (
    <div id={id} className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm wrap-anywhere" role="status">
      {row === 'invalid' ? (
        guideInput ? (
          m.profile_guide_invalid()
        ) : (
          m.profile_showcase_exact()
        )
      ) : !row.result ? (
        m.author_erasure_checking()
      ) : row.result.state === 'public' ? (
        <>
          <span>
            {kindName(row.target)} · <bdi>{row.result.title}</bdi>
          </span>
          {row.target.kind === 'guide' ? (
            edit && (
              <a
                href={row.target.id}
                target="_blank"
                rel="noreferrer"
                className="ui-control inline-flex items-center underline underline-offset-4"
              >
                {m.zone_find_open()}
              </a>
            )
          ) : (
            <ResourceIdentifier
              value={showcaseIdentifier(row.target)}
              label={row.target.kind === 'note' ? m.knowledge_publication_identity() : row.result.title}
            />
          )}
          {edit && row.target.kind === 'note' && (
            <a
              href={row.target.id}
              target="_blank"
              rel="noreferrer"
              className="ui-control inline-flex items-center underline underline-offset-4"
            >
              {m.knowledge_publication_exact()}
            </a>
          )}
        </>
      ) : row.result.state === 'hidden' ? (
        row.target.kind === 'guide' ? (
          m.profile_guide_hidden()
        ) : row.target.kind === 'note' ? (
          m.profile_showcase_note_hidden()
        ) : (
          m.profile_showcase_hidden()
        )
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
