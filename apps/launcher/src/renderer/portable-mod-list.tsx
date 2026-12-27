import { editionNames } from './library/model/library-model';
import type { Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import type { PortableModApi, PortableModReview } from '../shared/manual-mods';
import { Failure, Pending, useAction, useRemote } from './actions';
import { InstallationPicker } from './installation-picker';
import { instanceMetadata } from './library/shelf/installed-games';
import { ManifestSummary } from './mod-manifest';

type ListApi = PortableModApi & Pick<DesktopApi, 'workbenchContext'>;

function LoaderOptions({
  api,
  instance,
  pending,
  review,
}: {
  api: ListApi;
  instance: Instance;
  pending: boolean;
  review(loader: string): void;
}) {
  const loaders = useRemote(
    useCallback(
      async () =>
        instance.minecraft
          ? [{ id: instance.minecraft.loader, title: 'Minecraft' }]
          : (await api.workbenchContext(instance.id)).loaders,
      [api, instance],
    ),
  );
  if (loaders.error) return <Failure error={loaders.error} retry={loaders.reload} />;
  if (!loaders.data) return <Pending>Checking installed loaders…</Pending>;
  if (!loaders.data.length)
    return <p className="muted">Review a compatible mod loader in Extensions before exporting a list.</p>;
  return (
    <div className="actions">
      {loaders.data.map(({ id, title }) => (
        <Button
          variant="outline"
          disabled={pending}
          key={id}
          className="h-auto min-h-8 whitespace-normal wrap-anywhere"
          onClick={() => review(id)}
        >
          Review {title} list for export
        </Button>
      ))}
    </div>
  );
}

export function PortableModList({
  api,
  games,
  collect,
}: {
  api: ListApi;
  games: Instance[];
  collect(job: string, game: Instance): void;
}) {
  const [id, select] = useState('');
  const [review, setReview] = useState<PortableModReview>();
  const [message, setMessage] = useState('');
  const action = useAction();
  const instance = games.find((game) => game.id === id);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [id, review]);
  if (!instance)
    return (
      <div className="grid min-w-0 gap-2">
        <p className="muted">Choose an installation to compare or export a portable mod list. Close the game first.</p>
        <InstallationPicker games={games.filter((game) => game.kind !== 'visual-novel')} choose={select} />
      </div>
    );

  const inspect = (loader?: string) =>
    void action.run(async () => {
      setMessage('');
      setReview((await api.reviewPortableModList(instance.id, loader)) ?? undefined);
    });
  const apply = () =>
    void action.run(async () => {
      if (!review) return;
      const result = await api.applyPortableModList(review.key).finally(() => setReview(undefined));
      if (!result) return;
      if ('job' in result) collect(result.job, instance);
      else setMessage('Saved the mod list to ' + result.file + '. Keep the original mod files separately.');
    });
  return (
    <div className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      <div className="section-heading">
        <div className="row-text">
          <h3 ref={heading} tabIndex={-1}>
            <bdi>{instance.name}</bdi>
          </h3>
          <span className="muted">
            {[...new Set([...instanceMetadata(instance), editionNames(games).get(instance.id)].filter(Boolean))].join(
              ' · ',
            )}
          </span>
        </div>
        <Button
          size="sm"
          variant="ghost"
          disabled={action.pending}
          onClick={() => {
            select('');
            setReview(undefined);
            setMessage('');
          }}
        >
          Change installation
        </Button>
      </div>
      {action.pending && <Pending>Reading the mod list…</Pending>}
      <Failure error={action.error} />
      {message && <p role="status">{message}</p>}
      {!review ? (
        <>
          <p>
            Compare a JSON list from another device to find missing files. Export your own list to share versions,
            dependencies and checksums without sharing game files.
          </p>
          <div className="actions">
            <Button disabled={action.pending} onClick={() => inspect()}>
              Choose mod list
            </Button>
            <LoaderOptions api={api} instance={instance} pending={action.pending} review={inspect} />
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {review.incoming && (
              <section className="grid min-w-0 content-start gap-1 rounded-md border p-3">
                <h3>Selected list</h3>
                <ManifestSummary value={review.incoming} />
              </section>
            )}
            <section className="grid min-w-0 content-start gap-1 rounded-md border p-3">
              <h3>This computer</h3>
              {review.local ? <ManifestSummary value={review.local} /> : <p>Mod list unavailable</p>}
            </section>
          </div>
          {review.warnings.length > 0 && (
            <ul className="grid max-h-44 gap-1 overflow-auto" aria-label="Review warnings">
              {review.warnings.map((value, i) => (
                <li key={i}>{value}</li>
              ))}
            </ul>
          )}
          {review.incoming ? (
            review.requested ? (
              <p>
                Collect {review.requested} {review.requested === 1 ? 'file' : 'files'} on this device. This leaves the
                installation alone.
              </p>
            ) : (
              !review.warnings.length && <p>No missing files. Review enabled mods and their order in the game.</p>
            )
          ) : (
            review.local && (
              <p>
                Check the list before sharing it. This saves a new JSON file with no device paths, permissions or mod
                files.
              </p>
            )
          )}
          <div className="actions">
            <Button variant="ghost" disabled={action.pending} onClick={() => setReview(undefined)}>
              Back
            </Button>
            {review.local && (!review.incoming || review.requested > 0) && (
              <Button disabled={action.pending} onClick={apply}>
                {review.incoming ? 'Collect missing files' : 'Export mod list'}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
