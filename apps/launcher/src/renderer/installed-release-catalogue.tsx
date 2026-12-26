import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Identifier } from './identifier';
import type { InstalledOpenSourceRelease, Instance, OpenSourceArtifactIdentity } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pager, Pending, useCatalogueRead, usePaging } from './actions';
import { OpenSourceReleaseReview, openSourceTarget, type OpenSourceReviewApi } from './open-source-release-review';

type InstalledReleaseApi = Pick<DesktopApi, 'readInstalledOpenSourceRelease'> & OpenSourceReviewApi;

const installedStatus: Record<InstalledOpenSourceRelease['status'], string> = {
  published: 'The exact installed build is still listed.',
  'metadata-changed': 'The catalogue entry differs from the installed build.',
  unknown: 'The catalogue could not confirm whether the installed release is still listed.',
  unavailable: 'The installed release is no longer listed in the REZICS catalogue.',
};
const number = new Intl.NumberFormat();

function describeBuild(artifact: OpenSourceArtifactIdentity) {
  return `${openSourceTarget(artifact)} · ${number.format(artifact.size)} bytes`;
}

export function InstalledReleaseCatalogue({
  api,
  instance,
  back,
  backLabel = 'Back to game',
  inDialog = false,
  onInstall,
}: {
  api: InstalledReleaseApi;
  instance: Instance;
  back: () => void;
  backLabel?: string;
  inDialog?: boolean;
  onInstall?: (instance: Instance) => void;
}) {
  const paging = usePaging();
  const { cursor } = paging;
  const load = useCallback(() => api.readInstalledOpenSourceRelease(instance.id, cursor), [api, cursor, instance.id]);
  const scope = useMemo(() => ({ api, instanceId: instance.id }), [api, instance.id]);
  const read = useCatalogueRead(load, scope, inDialog ? 'cover' : 'activity');
  const result = read.error ? undefined : read.data;
  const installed = read.data?.installed;
  const replacements = onInstall && result?.status === 'unavailable' ? result.replacements : undefined;
  const peers = identityPeers(
    replacements?.items ?? [],
    (item) => item.id,
    (item) => [item.version, item.publisher, describeBuild(item.artifact)],
  );
  const nextCursor = replacements?.nextCursor;
  const [selected, setSelected] = useState<string>();
  const returnFocus = useRef<HTMLButtonElement>(null);

  function closeReview() {
    returnFocus.current?.focus();
    setSelected(undefined);
  }

  return (
    <div className="stack">
      <div className="section-heading">
        <h3 className="wrap-anywhere">{instance.name} installed release</h3>
        <Button variant="outline" onClick={back}>
          {backLabel}
        </Button>
      </div>
      {installed && (
        <dl className="grid min-w-0 gap-2 text-sm">
          <div className="wrap-anywhere">
            <dt className="muted">Installed version</dt>
            <dd>
              {installed.version} · {describeBuild(installed.artifact)}
            </dd>
          </div>
          <div className="wrap-anywhere">
            <dt className="sr-only">Installed release</dt>
            <dd>
              <NativeDisclosure label="Verify installed release and SHA-256">
                <p>
                  Package <Identifier full value={installed.packageId} label="Package" />
                </p>
                <p>
                  Release <Identifier full value={installed.releaseId} label="Release" />
                </p>
                <p>
                  SHA-256 <Identifier full value={installed.artifact.sha256} label="SHA-256" />
                </p>
              </NativeDisclosure>
            </dd>
          </div>
        </dl>
      )}
      {inDialog && read.pending && <Pending>Checking published releases…</Pending>}
      <Failure error={read.error} retry={read.reload} />
      {result?.status === 'unknown' ? (
        <Failure error={installedStatus.unknown} retry={read.reload} />
      ) : (
        result && (
          <p className="muted" role="status">
            {installedStatus[result.status]}
          </p>
        )
      )}
      {replacements === null && <Failure error="Could not check compatible replacements." retry={read.reload} />}
      {replacements && installed && onInstall && (
        <section className="stack" aria-labelledby="compatible-replacements" aria-busy={read.pending || undefined}>
          <h4 id="compatible-replacements">Compatible replacements</h4>
          {replacements.items.length === 0 && (
            <p className="muted">
              {cursor || replacements.nextCursor
                ? 'No compatible replacements on this page.'
                : 'No compatible replacement is currently available.'}
            </p>
          )}
          <ul className="rows">
            {replacements.items.map(({ id, version, publisher, provenance, artifact }) => (
              <li className="row-item" key={id}>
                <div className="row-content">
                  <div className="row-text">
                    <strong>{version}</strong>
                    {peers.has(id) && <Identifier value={id} peers={peers.get(id)} label="Release" />}
                    <span className="muted">
                      {publisher} · {describeBuild(artifact)}
                    </span>
                  </div>
                  <Button
                    ref={selected === id ? returnFocus : undefined}
                    variant="outline"
                    aria-label={
                      'Review replacement ' +
                      version +
                      (peers.has(id) ? ' ' + shortenIdentifier(id, peers.get(id)) : '')
                    }
                    aria-expanded={selected === id}
                    aria-disabled={selected === id || undefined}
                    disabled={read.pending || (selected !== undefined && selected !== id)}
                    onClick={() => setSelected(id)}
                  >
                    Review replacement
                  </Button>
                </div>
                {selected === id ? (
                  <OpenSourceReleaseReview
                    api={api}
                    packageId={installed.packageId}
                    releaseId={id}
                    cancel={closeReview}
                    done={onInstall}
                  />
                ) : (
                  <NativeDisclosure label="Verify source and SHA-256" className="muted mb-2 wrap-anywhere">
                    <p>
                      {provenance.license} · {provenance.repository} · <code>{provenance.commit}</code>
                    </p>
                    <p>
                      Release <Identifier value={id} full label="Release" />
                    </p>
                    <p>
                      SHA-256 <Identifier full value={artifact.sha256} label="SHA-256" />
                    </p>
                  </NativeDisclosure>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!selected && !read.pending && (cursor || nextCursor) && (
        <Pager
          cursor={cursor}
          previous={paging.previous}
          next={nextCursor ? () => paging.next(nextCursor) : undefined}
        />
      )}
    </div>
  );
}
