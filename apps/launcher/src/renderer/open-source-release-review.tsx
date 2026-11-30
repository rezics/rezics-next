import type { Instance, OpenSourceArtifact } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLink } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, type ReactNode } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useAction, useRemote } from './actions';

type ReviewApi = Pick<DesktopApi, 'reviewOpenSourceRelease' | 'installOpenSourceRelease' | 'openOpenSourceCommit'>;
const number = new Intl.NumberFormat();

export function openSourceTarget({ platform, arch }: Pick<OpenSourceArtifact, 'platform' | 'arch'>) {
  return `${platform === 'win32' ? 'Windows' : 'Linux'} ${arch}`;
}

function ReviewDetail({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`grid min-w-0 content-start gap-0.5 ${wide ? 'col-span-full' : ''}`}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="m-0 min-w-0 wrap-anywhere">{children}</dd>
    </div>
  );
}

export function OpenSourceReleaseReview({
  api,
  packageId,
  releaseId,
  cancel,
  done,
}: {
  api: ReviewApi;
  packageId: string;
  releaseId: string;
  cancel: () => void;
  done: (instance: Instance) => void;
}) {
  const heading = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    headingRef.current?.focus();
    return () => {
      active.current = false;
    };
  }, []);
  const load = useCallback(() => api.reviewOpenSourceRelease({ packageId, releaseId }), [api, packageId, releaseId]);
  const review = useRemote(load);
  const install = useAction();
  const source = useAction();
  const reviewed = review.pending || review.error ? undefined : review.data;

  return (
    <section className="my-2 grid min-w-0 gap-3 rounded-lg border p-3" aria-labelledby={heading}>
      <h4 className="text-sm font-semibold" id={heading} ref={headingRef} tabIndex={-1}>
        Review game installation
      </h4>
      {review.pending && <Pending>Checking this release for your platform…</Pending>}
      <Failure error={review.error} retry={review.reload} />
      {reviewed && (
        <dl className="grid min-w-0 grid-cols-2 gap-3 text-sm lg:grid-cols-4">
          <ReviewDetail label="Publisher">{reviewed.package.publisher}</ReviewDetail>
          <ReviewDetail label="Release">{reviewed.release.version}</ReviewDetail>
          <ReviewDetail label="Compatible build">
            {openSourceTarget(reviewed.artifact)} · {number.format(reviewed.artifact.size)} bytes
          </ReviewDetail>
          <ReviewDetail label="Declared source licence">{reviewed.release.provenance.license}</ReviewDetail>
          <ReviewDetail label="Source repository" wide>
            {reviewed.release.provenance.repository}
          </ReviewDetail>
          <ReviewDetail label="Source commit" wide>
            <code>{reviewed.release.provenance.commit}</code>
            <Button
              className="ml-2 inline-flex h-auto px-0"
              size="sm"
              variant="link"
              disabled={source.pending}
              onClick={() =>
                void source.run(() => api.openOpenSourceCommit({ packageId, releaseId, revision: reviewed.revision }))
              }
            >
              Open source commit <ExternalLink aria-hidden="true" data-icon="inline-end" />
            </Button>
          </ReviewDetail>
          <ReviewDetail label="Artifact SHA-256" wide>
            <code>{reviewed.artifact.sha256}</code>
          </ReviewDetail>
        </dl>
      )}
      <Failure error={source.error} />
      {install.pending && <Pending>Downloading and verifying the game…</Pending>}
      <Failure error={install.error} retry={() => void install.run(async () => review.reload())} />
      <div className="actions">
        <Button variant="ghost" onClick={cancel} disabled={install.pending}>
          Cancel
        </Button>
        <Button
          disabled={!reviewed || install.pending || Boolean(install.error)}
          onClick={() => {
            if (!reviewed) return;
            void install.run(async () => {
              const instance = await api.installOpenSourceRelease({
                packageId,
                releaseId,
                revision: reviewed.revision,
              });
              if (active.current) done(instance);
            });
          }}
        >
          Confirm install
        </Button>
      </div>
    </section>
  );
}
