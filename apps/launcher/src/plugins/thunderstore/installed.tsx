import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import {
  thunderstoreSelection,
  thunderstoreRoots,
  type ActiveThunderstoreProfile,
  type Instance,
  type ThunderstoreProfile,
  type ThunderstoreSelection,
} from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Copy, Download, FileCheck2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Failure, Pending, useRemote } from '../../renderer/actions';
import type { PlayReview, ProfileHealth, SavedProfile } from '../../shared/thunderstore';
import { FileList, Packages, packageName, profileId, toggle, type ModApi } from './details';
import { ConfigFiles } from './config-files';
import { newDraft, type Workflow } from './workflow';

type ProfileProps = {
  api: ModApi;
  id: string;
  selected: ThunderstoreProfile;
  name: string;
  active: ActiveThunderstoreProfile | undefined;
  flow: Workflow;
  blocked: boolean;
  preview(selection: ThunderstoreSelection): void;
};

function ModSelection({
  data,
  name,
  active,
  flow,
  blocked,
  preview,
}: {
  data: SavedProfile;
  name: string;
  active: ActiveThunderstoreProfile | undefined;
  flow: Workflow;
  blocked: boolean;
  preview(input: ThunderstoreSelection): void;
}) {
  const { community, profile, portable } = data;
  const available = active?.roots.every((pin) => portable.pins.includes(pin));
  const defaults = active && available ? active.roots : (data.previousRoots ?? portable.roots);
  const key = [profileId(data), portable.sha256, active?.revision, defaults.join(',')].join('/');
  const busy = !!flow.pending;
  const roots = flow.choices?.key === key ? flow.choices.roots : thunderstoreRoots(portable.packages, defaults);
  const choose = (roots: string[]) => flow.patch({ choices: { key, roots }, message: '', error: '' });
  const { selected, requiredBy, loader } = thunderstoreSelection(portable.packages, roots);
  const initial = thunderstoreSelection(portable.packages, defaults).selected;
  const validActive = available && initial.size === active?.enabled;
  const removed = portable.pins.filter((pin) => initial.has(pin) && !selected.has(pin));
  const added = portable.pins.filter((pin) => !initial.has(pin) && selected.has(pin));
  const same = validActive && !added.length && !removed.length;
  return (
    <>
      <div className="section-heading">
        <h3 className="text-sm">
          {selected.size} of {portable.packages.length} packages selected
        </h3>
        <Button
          size="sm"
          className="h-auto min-h-8 max-w-full py-1 wrap-anywhere whitespace-normal"
          disabled={busy || blocked || !loader}
          onClick={() => preview({ community, profile, roots })}
        >
          {same ? 'Review current setup' : active ? 'Review changes to ' + name : 'Review switch to ' + name}
        </Button>
      </div>
      {!active && data.previousRoots && !added.length && !removed.length && (
        <p className="muted">Using the last selection for this game. Review it before switching.</p>
      )}
      {active && !validActive && (
        <p role="alert">This profile changed. Review the available packages again before playing.</p>
      )}
      {(added.length > 0 || removed.length > 0) && (
        <p role="status" className="text-sm wrap-anywhere">
          {added.length > 0 && 'Enable · ' + added.map((pin) => packageName(pin).name).join(', ')}
          {removed.length > 0 && ' Disable · ' + removed.map((pin) => packageName(pin).name).join(', ')}
        </p>
      )}
      {!loader && (
        <p role="status" className="muted">
          Create a profile with a Windows BepInEx pack to use it for Play. You can still check and export this one.
        </p>
      )}
      <ul className="divide-y border-y">
        {portable.packages.map((pkg) => {
          const { name, version, publisher } = packageName(pkg.pin);
          const isLoader = loader?.pin === pkg.pin;
          const required = requiredBy.get(pkg.pin);
          const locked = isLoader || (!!required && !roots.includes(pkg.pin));
          const reason = isLoader
            ? 'BepInEx loader'
            : required && 'Required by ' + required.map((pin) => packageName(pin).name).join(', ');
          return (
            <li key={pkg.pin}>
              <label className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm wrap-anywhere">
                <Checkbox
                  checked={selected.has(pkg.pin)}
                  disabled={locked || busy}
                  aria-label={'Enable ' + pkg.pin}
                  onCheckedChange={(checked) =>
                    choose(thunderstoreRoots(portable.packages, toggle(roots, pkg.pin, checked)))
                  }
                />
                <span className="min-w-0 flex-1 basis-40">
                  <strong>{name}</strong>{' '}
                  <span className="muted">
                    {version} · {publisher}
                  </span>
                </span>
                {reason && <span className="text-xs text-muted-foreground max-sm:ml-7">{reason}</span>}
              </label>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function InstalledProfile(props: ProfileProps) {
  const {
    api,
    id,
    selected: { community, profile },
    active,
    flow,
    blocked,
    preview,
  } = props;
  const { data, pending, error, reload } = useRemote(
    useCallback(() => api.readThunderstoreProfile(id, { community, profile }), [api, id, community, profile]),
  );
  const [health, report] = useState<ProfileHealth>();
  const [exporting, setExporting] = useState(false);
  const busy = !!flow.pending;
  if (!data) return pending ? <Pending>Reading profile…</Pending> : <Failure error={error} retry={reload} />;
  const key = { community, profile };
  const privateSettings = data.portable.outputSha256 !== data.overlaySha256;
  return (
    <div className="stack min-w-0">
      <ModSelection
        key={active?.revision ?? data.overlaySha256}
        data={data}
        name={props.name}
        active={active}
        flow={flow}
        blocked={blocked}
        preview={preview}
      />
      <div className="actions">
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void flow.run('Checking the profile and rebuild files…', async () => {
              report(undefined);
              report(await api.checkThunderstoreProfile(id, key));
            })
          }
        >
          <FileCheck2 />
          Check files
        </Button>
        <Dialog
          open={exporting}
          onOpenChange={(open) => {
            if (busy) return;
            if (open) flow.patch({ error: '' });
            setExporting(open);
          }}
        >
          <DialogTrigger disabled={busy} render={<Button variant="outline" size="sm" />}>
            <Download />
            Export profile
          </DialogTrigger>
          <DialogContent
            showCloseButton={!busy}
            className="max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto wrap-anywhere sm:max-w-xl"
          >
            <DialogTitle className="pe-6 leading-snug">Export {profile}.r2z</DialogTitle>
            <Failure error={flow.error || undefined} />
            <p>
              {data.portable.config.length
                ? 'Includes the saved package list and the settings below. Check for private data before sharing.'
                : 'Includes the saved package list without settings.'}{' '}
              ZIPs, changes from playing and per-game switches stay on this device.
            </p>
            {data.portable.config.length > 0 && (
              <ConfigFiles
                api={api}
                id={id}
                source={{ kind: 'saved', key, digest: data.portable.sha256 }}
                files={data.portable.config}
                busy={busy}
              />
            )}
            <div className="actions">
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void flow.run('Exporting the profile…', async () => {
                    if (await api.exportThunderstoreProfile(id, key, data.portable.sha256)) {
                      setExporting(false);
                      flow.patch({ message: 'Exported ' + profile + '.r2z.' });
                    }
                  })
                }
              >
                Save .r2z file
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setExporting(false)}>
                Cancel
              </Button>
            </div>
          </DialogContent>
        </Dialog>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() =>
            void flow.run('Reading saved package versions…', async () => {
              const share = await api.copyThunderstoreProfile(id, key, data.portable.sha256);
              flow.patch({ draft: { ...newDraft('', share), profile: profile.slice(0, 59) + '-copy' } });
            })
          }
        >
          <Copy />
          Rebuild a copy
        </Button>
      </div>
      {health && (
        <div role="status" className="grid gap-1 text-sm wrap-anywhere">
          <strong>
            {health.available ? 'Profile files verified' : 'Profile files changed'} ·{' '}
            {health.rebuildable
              ? 'Rebuild files verified'
              : privateSettings
                ? 'Private settings needed for an exact copy'
                : 'Rebuild files unavailable'}
          </strong>
          {health.unavailable.map((item) => (
            <span key={item.scope}>{item.reason}</span>
          ))}
          {!health.rebuildable && (
            <span className="muted">
              {privateSettings
                ? 'Keep this profile. To reuse its settings, create a new profile in the same community and choose it under Starting settings.'
                : 'Use Rebuild a copy to collect the exact ZIPs again.'}
            </span>
          )}
        </div>
      )}
      <NativeDisclosure label="Saved profile details">
        <div className="stack min-w-0 py-2">
          <p className="muted select-text wrap-anywhere">{data.directory}</p>
          <Packages packages={data.portable.packages} />
          <FileList files={data.files} />
        </div>
      </NativeDisclosure>
    </div>
  );
}

export function PlayConfirmation({
  review,
  instance,
  busy,
  blocked,
  confirm,
  back,
}: {
  review: PlayReview;
  instance: Instance;
  busy: boolean;
  blocked: boolean;
  confirm(): void;
  back(): void;
}) {
  const { current, selection, executable, existing, runtime, files, skipped } = review;
  const active = instance.modProfile;
  const changed = review.game !== instance.name || current?.revision !== active?.revision;
  const describe = (setup: ActiveThunderstoreProfile | null | undefined) =>
    setup ? profileId(setup) + ' · ' + setup.enabled + '\u00a0enabled' : 'Original game';
  return (
    <>
      <div className="grid min-w-0 gap-1 text-sm wrap-anywhere">
        <p className="muted select-text">{executable}</p>
        <p>Current · {describe(active)}</p>
        <h3>Proposed · {describe(selection)}</h3>
        {changed && !busy && (
          <p role="alert" className="text-destructive">
            The game or Play selection changed. Go back and review this setup again.
          </p>
        )}
      </div>
      {selection ? (
        <div className="grid max-w-2xl gap-2 text-sm">
          <p>
            {existing ? 'Keep this setup’s settings.' : 'Prepare a copy outside the game folder.'} Launcher returns the
            loader and mods to their folder when tracking ends.
          </p>
          <p className="font-medium">
            Use only trusted mods for this game and build. They run with your access to files. Switch back to the
            original game for protected play.
          </p>
        </div>
      ) : (
        <p className="text-sm">
          Switching to the original game skips BepInEx. Its files and settings stay available if you switch back.
        </p>
      )}
      <div className="actions">
        <Button disabled={busy || blocked || changed} onClick={confirm}>
          {selection ? 'Use profile' : 'Use original game'}
        </Button>
        <Button variant="outline" disabled={busy} onClick={back}>
          Back
        </Button>
      </div>
      {selection && (
        <div className="grid gap-1 border-t pt-2">
          <p className="muted">During play · BepInEx/, winhttp.dll and doorstop_config.ini in the game folder</p>
          <Packages packages={review.packages} />
          <NativeDisclosure label="Setup folder">
            <p className="muted select-text wrap-anywhere">{runtime}</p>
          </NativeDisclosure>
          <FileList files={files} />
          {skipped.length > 0 && (
            <NativeDisclosure label={'Left out of the game folder (' + skipped.length + ')'}>
              <ul className="list-inside list-disc text-sm wrap-anywhere">
                {skipped.map((path) => (
                  <li key={path}>{path}</li>
                ))}
              </ul>
            </NativeDisclosure>
          )}
        </div>
      )}
    </>
  );
}
