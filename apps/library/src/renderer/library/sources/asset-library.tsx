import { useSourceRetry } from './source-retry';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowLeft, ArrowRight, ExternalLink, FileCheck2, FolderOpen } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  assetKinds,
  type AssetEntry,
  type AssetFileReview,
  type AssetPage,
  type SourceProblem,
} from '../../../shared/library-cloud';
import { Failure, Pending, useAction } from '../../actions';
import type { CloudProps } from '../../cloud-props';
import { Identifier } from '../../identifier';

const problems: Record<SourceProblem, string> = {
  denied: 'Allow “Read online collections” and “Read Subjects for collections and activity” in device access.',
  revoked: 'Access expired. Sign in to this device again.',
  missing: 'This Library is no longer available to this account.',
  preparing: 'Your assets are being prepared. Try again shortly.',
  stale: 'Your Library changed. Return to the first page.',
  unavailable: 'Could not open your assets. Check your connection and try again.',
};

type Selection = { asset: AssetEntry; file: AssetFileReview; destination?: string };

export function AssetLibrary(props: CloudProps) {
  const [attempt, setAttempt] = useState(0);
  return <AssetResults key={attempt} {...props} restart={() => setAttempt((value) => value + 1)} />;
}

function AssetResults({ api, accountId, restart }: CloudProps & { restart(): void }) {
  const [page, setPage] = useState<AssetPage>();
  const [selection, setSelection] = useState<Selection>();
  const [continuation, setContinuation] = useState<string>();
  const handle = useRef<string | undefined>(undefined);
  const summary = useRef<HTMLHeadingElement>(null);
  const origin = useRef<string | undefined>(undefined);
  const action = useAction();
  const retry = useSourceRetry(action.pending);
  const external = useRef(false);
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    const back = () => {
      if (!external.current || document.visibilityState === 'hidden') return;
      external.current = false;
      setReturned(true);
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, []);
  useVisibleRead(returned, returned && !action.pending && !selection ? 0 : null, () => read());

  const firstPage = useEffectEvent((result: AssetPage) => {
    if (!retry.schedule(result.status, undefined, 0, read)) setPage(result);
  });

  useEffect(() => {
    const request = crypto.randomUUID();
    let active = true;
    async function start() {
      const review = await api.openLibrarySources(accountId, false, request);
      if (!active) return;
      handle.current = review.handle;
      const first = await api.readLibraryAssets(review.handle);
      if (active) firstPage(first);
    }
    void start().catch(() => {
      if (active) setPage({ status: 'unavailable' });
    });
    return () => {
      active = false;
      handle.current = undefined;
      void api.closeLibrarySources(request).catch(() => {});
    };
  }, [api, accountId]);

  useEffect(() => {
    if (selection || page) {
      if (!selection && origin.current) {
        document.getElementById(origin.current)?.focus();
        origin.current = undefined;
      } else summary.current?.focus({ preventScroll: !continuation && !selection });
    }
  }, [selection, page, continuation]);

  function read(next?: string, attempt = 0) {
    external.current = false;
    setReturned(false);
    retry.clear();
    setPage(undefined);
    setContinuation(next);
    const reader = handle.current;
    if (!reader) {
      restart();
      return;
    }
    void action.run(async () => {
      try {
        const result = await api.readLibraryAssets(reader, next);
        if (reader === handle.current && !retry.schedule(result.status, next, attempt, read)) setPage(result);
      } catch {
        if (reader === handle.current) setPage({ status: 'unavailable' });
      }
    });
  }

  function choose(asset: AssetEntry, id: string) {
    external.current = false;
    setReturned(false);
    const reader = handle.current;
    if (!reader) return;
    void action.run(async () => {
      const file = await api.reviewLibraryAsset(reader, asset.subjectId);
      if (reader !== handle.current || !file) return;
      origin.current = id;
      setSelection({ file, asset });
    });
  }

  function save(selected: Selection) {
    const reader = handle.current;
    if (!reader) return;
    void action.run(async () => {
      try {
        const destination = await api.addAssetToProject(reader, selected.file.ticket);
        if (reader === handle.current && destination) setSelection({ ...selected, destination });
      } catch (error) {
        setSelection(undefined);
        throw error;
      }
    });
  }

  const entries = page?.status === 'ready' ? page.entries : [];
  const peers = identityPeers(
    entries,
    (asset) => asset.subjectId,
    (asset) => [asset.title, asset.type],
  );
  return (
    <section className="grid min-w-0 gap-3 border-t border-border pt-5" aria-labelledby="asset-library-title">
      <div className="section-heading">
        <h2 ref={summary} tabIndex={-1} id="asset-library-title">
          {selection ? (selection.destination ? 'Added to project' : 'Review local file') : 'My assets'}
        </h2>
        {selection
          ? selection.destination && (
              <Button size="sm" variant="outline" disabled={action.pending} onClick={() => setSelection(undefined)}>
                <ArrowLeft aria-hidden /> My assets
              </Button>
            )
          : page &&
            (continuation || page.status !== 'ready') && (
              <Button
                size="sm"
                variant="outline"
                disabled={action.pending}
                onClick={() => (page.status === 'ready' ? read() : restart())}
              >
                {continuation ? 'First page' : 'Retry'}
              </Button>
            )}
      </div>
      <Failure error={action.error} reveal />
      {!page ? (
        <Pending>{retry.waiting ? 'Preparing your assets…' : 'Reading your assets…'}</Pending>
      ) : page.status !== 'ready' ? (
        <div className="grid justify-items-start gap-2">
          <p role="status">{problems[page.status]}</p>
          {continuation && page.status !== 'stale' && <Button onClick={() => read(continuation)}>Retry page</Button>}
        </div>
      ) : selection ? (
        <>
          <div className="grid min-w-0 gap-1 wrap-anywhere">
            <strong>
              <bdi>{selection.asset.title ?? assetKinds[selection.asset.type]}</bdi>{' '}
              <Identifier
                value={selection.file.subjectId}
                label="Catalogue reference"
                peers={peers.get(selection.file.subjectId)}
              />
            </strong>
            {selection.asset.description && (
              <span className="muted">
                <bdi>{selection.asset.description}</bdi>
              </span>
            )}
          </div>
          <div className="grid min-w-0 gap-1 wrap-anywhere">
            <strong>
              <bdi>{selection.file.name}</bdi>
            </strong>
            <span className="muted">
              {selection.file.format}
              {!selection.file.measured && ' (extension)'} · {selection.file.size.toLocaleString()} bytes
            </span>
            <span className="text-sm">
              {selection.file.evidence === 'matched'
                ? 'SHA-256 matches the catalogue.'
                : 'No catalogue checksum. You are linking this file manually.'}
            </span>
            <code className="muted select-all" dir="ltr">
              {selection.file.sha256}
            </code>
          </div>
          {selection.destination ? (
            <div role="status" className="grid gap-1 wrap-anywhere">
              <strong className="actions">
                <FileCheck2 aria-hidden size={18} /> Project folder{' '}
                <bdi className="select-text">{selection.destination}</bdi>
              </strong>
              <span className="muted">
                Your copy is in files. Keep project.json and source.json for offline review.
              </span>
            </div>
          ) : (
            <>
              <p className="muted">
                Choose a project outside the source folder. A new folder will hold the copy and its records. Check the
                licence before use.
              </p>
              <div className="actions">
                <Button disabled={action.pending} onClick={() => save(selection)}>
                  <FolderOpen aria-hidden /> Add to project
                </Button>
                <Button
                  variant="outline"
                  disabled={action.pending}
                  onClick={() => {
                    setSelection(undefined);
                    if (handle.current)
                      void api.discardAssetReview(handle.current, selection.file.ticket).catch(() => {});
                  }}
                >
                  Cancel
                </Button>
              </div>
              {action.pending && <Pending>Checking the file and copying…</Pending>}
            </>
          )}
        </>
      ) : (
        <>
          {entries.length ? (
            <p className="muted">
              Choose a file you already have for a saved version or release. Files stay on this device.
            </p>
          ) : (
            <p role="status">
              {continuation || page.next
                ? 'No visible assets on this page.'
                : 'Save an asset, version or package to your REZICS Library to see it here.'}
            </p>
          )}
          <ul className="rows" aria-label="Saved assets">
            {entries.map((asset) => {
              const { type, title, subjectId } = asset;
              const specific = type === 'rezics:AssetVersion' || type === 'rezics:PackageRelease';
              const id = 'asset-file-' + subjectId;
              const link = specific ? 'Details' : type === 'rezics:CreativeAsset' ? 'View versions' : 'View releases';
              const suffix =
                !title || peers.has(subjectId) ? ' ' + shortenIdentifier(subjectId, peers.get(subjectId)) : '';
              const label = (title ?? assetKinds[type]) + suffix + (asset.description ? ' · ' + asset.description : '');
              return (
                <li key={subjectId} className="row-item row-content">
                  <div className="row-text">
                    <strong className="wrap-anywhere">
                      <bdi>{title ?? 'Untitled'}</bdi>
                      {suffix && (
                        <>
                          {' '}
                          <Identifier value={subjectId} peers={peers.get(subjectId)} label="Catalogue reference" />
                        </>
                      )}
                    </strong>
                    <span className="muted wrap-anywhere">
                      {assetKinds[type]}
                      {asset.description && (
                        <>
                          {' '}
                          · <bdi>{asset.description}</bdi>
                        </>
                      )}
                    </span>
                  </div>
                  <div className="actions">
                    <Button
                      size="sm"
                      variant={specific ? 'ghost' : 'outline'}
                      disabled={action.pending}
                      aria-label={link + ' for ' + label + ' on REZICS'}
                      onClick={() =>
                        void action.run(async () => {
                          external.current = true;
                          try {
                            await api.openLibraryAsset(handle.current!, subjectId);
                          } catch (error) {
                            external.current = false;
                            setReturned(false);
                            throw error;
                          }
                        })
                      }
                    >
                      {link} <ExternalLink aria-hidden />
                    </Button>
                    {specific && (
                      <Button
                        id={id}
                        size="sm"
                        variant="outline"
                        aria-label={'Choose file for ' + label}
                        disabled={action.pending}
                        onClick={() => choose(asset, id)}
                      >
                        Choose file
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {action.pending && <Pending>Checking the selection…</Pending>}
          {page.next && (
            <Button
              className="justify-self-start"
              variant="outline"
              disabled={action.pending}
              onClick={() => read(page.next!)}
            >
              Next page <ArrowRight aria-hidden />
            </Button>
          )}
        </>
      )}
    </section>
  );
}
