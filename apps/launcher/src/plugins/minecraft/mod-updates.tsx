import type { InstalledPackage } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Failure, Pending, useAction } from '../../renderer/actions';
import { CatalogInstallReview, ModrinthInstallReview } from '../../renderer/package-install-review';
import type { PackagesApi } from '../../renderer/packages';

type Release = { id: string; version: string };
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

export async function suggestedUpdate(
  api: Pick<PackagesApi, 'modVersions' | 'listReleases'>,
  instanceId: string,
  gameVersion: string,
  item: InstalledPackage,
) {
  if (item.source === 'local' || !item.releaseId) return;
  let options: Release[];
  if (item.source === 'modrinth') {
    const project = item.id.slice('modrinth:'.length);
    options = (await api.modVersions(instanceId, project)).filter(
      (candidate) => candidate.projectId === project && candidate.channel === 'release',
    );
  } else {
    options = (await api.listReleases(item.id)).items.filter(
      (candidate) =>
        candidate.packageId === item.id &&
        candidate.compatibility.kind === 'minecraft-mod' &&
        candidate.compatibility.loader === 'fabric' &&
        candidate.compatibility.gameVersion === gameVersion,
    );
  }
  let best: Release | undefined;
  for (const release of options) {
    if (release.id !== item.releaseId && compare(release.version, best?.version ?? item.version) > 0) best = release;
  }
  return best;
}

export function ModUpdates({
  api,
  instanceId,
  target,
  gameVersion,
  items,
  locked,
  done,
}: {
  api: PackagesApi;
  instanceId: string;
  target: string;
  gameVersion: string;
  items: InstalledPackage[];
  locked: boolean;
  done: () => void;
}) {
  const candidates = items.filter((item) => item.source !== 'local' && item.releaseId);
  const [updates, setUpdates] = useState<Update[]>([]);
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
      const start = count === candidates.length ? 0 : count;
      if (!start) {
        setUpdates([]);
        setCount(0);
      }
      for (const item of candidates.slice(start, start + batch)) {
        if (controller.signal.aborted) return;
        const release = await suggestedUpdate(api, instanceId, gameVersion, item);
        if (controller.signal.aborted) return;
        if (release) setUpdates((previous) => [...previous, { item, release }]);
        setCount((before) => before + 1);
      }
    });
  }
  const more = count > 0 && count < candidates.length;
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
            {more ? 'Continue checking' : 'Check for updates'}
          </Button>
        )}
        {!action.pending && count > 0 && (
          <p role="status" className="muted">
            {count} checked · {updates.length} suggested updates
          </p>
        )}
      </div>
      <p className="muted">
        Checks up to {batch} visible provider mods at a time. Suggestions use higher numeric versions from stable
        Modrinth releases and the first REZICS page. Open Versions for other builds.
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
