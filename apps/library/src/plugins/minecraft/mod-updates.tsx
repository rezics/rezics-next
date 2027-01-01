import type { InstalledPackage } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Failure, Pending, useAction } from '../../renderer/actions';
import { CatalogInstallReview, ModrinthInstallReview } from '../../renderer/package-install-review';
import type { PackagesApi } from '../../renderer/packages';

type Release = { id: string; version: string };
type PageProgress = { cursor: string; best: Release | undefined; pages: number };
type Update = { item: InstalledPackage; release: Release };
const batch = 20;

// Arbitrary provider version strings are not ordered. Only recommend a strictly higher numeric build.
function compare(left: string, right: string) {
  const numeric = /^\d{1,9}(?:\.\d{1,9}){0,4}$/u;
  if (!numeric.test(left) || !numeric.test(right)) return 0;
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const delta = (a[i] ?? 0) - (b[i] ?? 0);
    if (delta) return delta;
  }
  return 0;
}

async function updatePage(
  api: Pick<PackagesApi, 'modVersions' | 'listReleases'>,
  instanceId: string,
  gameVersion: string,
  item: InstalledPackage,
  progress: PageProgress | undefined,
) {
  if (item.source === 'local' || !item.releaseId) throw new Error('Select a provider mod.');
  let cursor: string | null = null;
  let options: Release[];
  if (item.source === 'modrinth') {
    const project = item.id.slice('modrinth:'.length);
    options = (await api.modVersions(instanceId, project)).filter(
      (candidate) => candidate.projectId === project && candidate.channel === 'release',
    );
  } else {
    const page = await api.listReleases(item.id, progress?.cursor);
    if (page.nextCursor !== null && (!page.nextCursor || page.nextCursor === progress?.cursor))
      throw new Error('Release listing stopped. Refresh the mod list and try again.');
    cursor = page.nextCursor;
    options = page.items.filter(
      (candidate) =>
        candidate.packageId === item.id &&
        candidate.compatibility.kind === 'minecraft-mod' &&
        candidate.compatibility.loader === 'fabric' &&
        candidate.compatibility.gameVersion === gameVersion,
    );
  }
  let best = progress?.best;
  for (const release of options) {
    if (release.id !== item.releaseId && compare(release.version, best?.version ?? item.version) > 0) best = release;
  }
  return { best, cursor };
}

export function ModUpdates({
  api,
  instanceId,
  target,
  gameVersion,
  items,
  subscribed,
  locked,
  done,
}: {
  api: PackagesApi;
  instanceId: string;
  target: string;
  gameVersion: string;
  items: InstalledPackage[];
  subscribed?: boolean;
  locked: boolean;
  done: () => void;
}) {
  const candidates = items.filter((item) => item.source !== 'local' && item.releaseId);
  const [updates, setUpdates] = useState<Update[]>([]);
  const [partial, setPartial] = useState<PageProgress>();
  const [count, setCount] = useState(0);
  const [review, setReview] = useState<string>();
  const request = useRef<AbortController | undefined>(undefined);
  const action = useAction();
  useEffect(() => () => request.current?.abort(), []);
  if (!candidates.length) return null;
  function check() {
    void action.run(async () => {
      const controller = new AbortController();
      request.current = controller;
      let index = count;
      let progress = partial;
      if (index === candidates.length) {
        setUpdates([]);
        setCount(0);
        index = 0;
      }
      for (let calls = 0; calls < batch && index < candidates.length; calls++) {
        if (controller.signal.aborted) return;
        const item = candidates[index]!;
        const { best, cursor } = await updatePage(api, instanceId, gameVersion, item, progress);
        if (controller.signal.aborted) return;
        if (cursor) {
          progress = { cursor, best, pages: (progress?.pages ?? 0) + 1 };
          setPartial(progress);
          continue;
        }
        if (best) setUpdates((previous) => [...previous, { item, release: best }]);
        progress = undefined;
        setPartial(undefined);
        setCount(++index);
      }
    });
  }
  const more = !!partial || (count > 0 && count < candidates.length);
  return (
    <div className="grid min-w-0 gap-2">
      <div className="actions">
        {action.pending ? (
          <>
            <Pending>
              Checking versions · {count} of {candidates.length}
            </Pending>
            <Button variant="ghost" size="sm" onClick={() => request.current?.abort()}>
              Stop checking
            </Button>
          </>
        ) : (
          <Button variant="outline" size="sm" disabled={!!review} onClick={check}>
            <RefreshCw aria-hidden="true" />
            {more ? 'Continue checking' : subscribed ? 'Check subscriptions' : 'Check for updates'}
          </Button>
        )}
        {!action.pending && count > 0 && (
          <p role="status" className="muted">
            {count} checked · {updates.length} suggested updates
          </p>
        )}
      </div>
      {partial && (
        <p role="status" className="wrap-anywhere">
          Partially checked · {candidates[count]?.title} · {partial.pages} pages.{' '}
          {action.pending ? 'Checking more releases…' : 'Continue to finish this mod.'}
        </p>
      )}
      <p className="muted">
        Checks up to {batch} release pages at a time. Suggestions use higher numeric versions from stable Modrinth
        releases and compatible REZICS builds. Open Versions for other builds.
      </p>
      <Failure error={action.error} />
      {!!updates.length && (
        <ul className="rows" aria-label="Suggested updates">
          {updates.map(({ item, release }) => {
            const controls = {
              api,
              target,
              instanceId,
              locked,
              cancel: () => setReview(undefined),
              done: () => {
                setReview(undefined);
                done();
              },
            };
            return (
              <li key={item.id} className="row-item">
                <div className="row-content">
                  <div className="row-text">
                    <strong>{item.title}</strong>
                    <span className="muted">
                      {item.version} → {release.version}
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={'Review update for ' + item.title}
                    aria-haspopup="dialog"
                    disabled={locked || action.pending || (!!review && review !== item.id)}
                    onClick={() => setReview(item.id)}
                  >
                    Review update
                  </Button>
                </div>
                {review === item.id &&
                  (item.source === 'modrinth' ? (
                    <ModrinthInstallReview
                      {...controls}
                      versionId={release.id}
                      projectId={item.id.slice('modrinth:'.length)}
                      projectTitle={item.title}
                    />
                  ) : (
                    <CatalogInstallReview {...controls} packageId={item.id} releaseId={release.id} />
                  ))}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
