import {
  isThunderstoreName,
  isThunderstoreNamespace,
  thunderstoreRoots,
  type ThunderstoreProfile,
} from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ExternalLink, FolderOpen, Trash2 } from 'lucide-react';
import { useCallback, useId, useState } from 'react';
import { ConfigFiles } from './config-files';
import { ManualModCollection } from '../../renderer/manual-mod-collection';
import type { ProfilePreview } from '../../shared/thunderstore';
import { Choice, FileList, Packages, profileId, type ModApi } from './details';
import { pinFor, type Archive, type Draft, type Workflow } from './workflow';

function inspectSelection(archives: Archive[]) {
  const pins = archives.map(pinFor);
  const have = new Set(pins);
  const missing = [...new Set(archives.flatMap((pkg) => pkg.dependencies))].filter((pin) => !have.has(pin));
  const identities = new Set(archives.map(({ namespace, name }) => (namespace + '-' + name).toLowerCase()));
  const loaderCount = archives.filter((pkg) => pkg.loaderRoot).length;
  const issue =
    archives.length > 256
      ? 'Choose up to 256 packages.'
      : loaderCount > 1
        ? 'Keep only one loader pack.'
        : archives.some((pkg) => !isThunderstoreNamespace(pkg.namespace))
          ? 'Check each publisher namespace on its package page. Use letters, numbers, underscores and internal hyphens.'
          : identities.size !== archives.length
            ? 'Keep one version of each package from the same publisher.'
            : archives.some((pkg) => pkg.loaderRoots.length && !pkg.loaderRoot)
              ? 'Choose a loader folder.'
              : '';
  return { pins, missing, loaderCount, issue };
}
function ArchiveList({
  api,
  draft,
  update,
  add,
  flow,
  selection,
}: {
  api: ModApi;
  selection: ReturnType<typeof inspectSelection>;
  draft: Draft;
  update(patch: Partial<Draft>): void;
  add(): void;
  flow: Workflow;
}) {
  const { archives, community } = draft;
  const { missing, loaderCount, issue } = selection;
  const [limit, setLimit] = useState(20);
  const validCommunity = isThunderstoreName(community);
  const busy = !!flow.pending;
  function open(pin?: string) {
    void flow.run('Opening Thunderstore…', () => api.openThunderstorePackage(community, pin));
  }
  return (
    <>
      <div className="section-heading">
        <h3>Thunderstore packages{archives.length > 0 && ' · ' + archives.length}</h3>
        <div className="actions">
          {validCommunity && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => open()}>
              Browse Thunderstore <ExternalLink />
            </Button>
          )}
          <Button size="sm" variant="outline" disabled={busy} onClick={add}>
            <FolderOpen />
            {archives.length ? 'Add more ZIPs' : 'Choose ZIPs'}
          </Button>
        </div>
      </div>
      {!archives.length && (
        <p className="muted">
          Select the original ZIPs for the Windows BepInEx pack, your mods and their dependencies. You can choose
          several at once.
        </p>
      )}
      {archives.length > 0 && (
        <>
          {loaderCount === 0 && <p className="muted">Add a Windows BepInEx pack to use this profile for Play.</p>}
          {issue && <p role="alert">{issue}</p>}
          {missing.length > 0 && (
            <div className="grid gap-1 border-l-2 border-amber-500 pl-3 text-sm" role="status">
              <strong>Missing exact versions · {missing.length}</strong>
              {missing.slice(0, limit).map((pin) => (
                <div className="flex flex-wrap items-center justify-between gap-1 wrap-anywhere" key={pin}>
                  <span className="select-text">{pin}</span>
                  {validCommunity && (
                    <Button
                      size="sm"
                      variant="link"
                      disabled={busy}
                      aria-label={'Open ' + pin + ' on Thunderstore'}
                      onClick={() => open(pin)}
                    >
                      Package page <ExternalLink />
                    </Button>
                  )}
                </div>
              ))}
              {missing.length > limit && (
                <Button variant="outline" size="sm" onClick={() => setLimit(limit + 20)}>
                  Show more versions ({missing.length - limit} left)
                </Button>
              )}
              <span className="muted">Download the listed versions, then add their ZIPs here.</span>
            </div>
          )}
          <ul className="divide-y border-y">
            {archives.map((pkg, i) => {
              const patch = (next: Partial<Archive>) =>
                update({ archives: archives.map((item) => (item === pkg ? { ...item, ...next } : item)) });
              return (
                <li
                  key={pkg.ticket}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,0.5fr)_auto]"
                >
                  <div className="grid min-w-0 gap-1 text-sm wrap-anywhere">
                    <strong>
                      {pkg.name} · {pkg.version}
                    </strong>
                    <span className="muted">{pkg.filename}</span>
                    {pkg.loaderRoots.length === 1 && (
                      <span className="muted">Loader · {pkg.loaderRoot === '.' ? 'ZIP root' : pkg.loaderRoot}</span>
                    )}
                    {pkg.loaderRoots.length > 1 && (
                      <Choice
                        label={'Loader folder for ' + pkg.name}
                        disabled={busy}
                        value={pkg.loaderRoot}
                        items={[
                          { label: 'Choose loader folder', value: '' },
                          ...pkg.loaderRoots.map((root) => ({ value: root, label: root === '.' ? 'ZIP root' : root })),
                        ]}
                        change={(loaderRoot) => patch({ loaderRoot })}
                      />
                    )}
                  </div>
                  <Field className="col-span-2 row-start-2 min-w-0 gap-1 sm:col-span-1 sm:row-start-auto">
                    <FieldLabel htmlFor={'mod-owner-' + i}>Publisher namespace</FieldLabel>
                    <Input
                      id={'mod-owner-' + i}
                      disabled={busy}
                      maxLength={128}
                      value={pkg.namespace}
                      aria-invalid={!isThunderstoreNamespace(pkg.namespace)}
                      placeholder="From the package page"
                      onChange={(event) => patch({ namespace: event.target.value.trim() })}
                    />
                  </Field>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={'Remove ' + pkg.filename}
                    disabled={busy}
                    onClick={() => update({ archives: archives.filter((item) => item !== pkg) })}
                  >
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

type EditorProps = {
  api: ModApi;
  id: string;
  profiles: ThunderstoreProfile[];
  flow: Workflow;
  draft: Draft;
  saved(key: ThunderstoreProfile): void;
  cancel(): void;
};
export function ProfileEditor({ api, id, profiles, flow, draft, saved, cancel }: EditorProps) {
  const { share, community, profile, archives, job } = draft;
  const input = useId();
  const busy = !!flow.pending;
  const update = (patch: Partial<Draft>) => flow.patch({ draft: { ...draft, ...patch }, error: '', review: null });
  const ready = useCallback(
    (job: string, ready: boolean) => {
      if (draft.job === job && draft.ready !== ready) flow.patch({ draft: { ...draft, ready } });
    },
    [flow.patch, draft],
  );
  const sources = profiles.filter((item) => item.community === community);
  const duplicate = sources.some((item) => item.profile === profile);
  const invalidName = (!!community && !isThunderstoreName(community)) || (!!profile && !isThunderstoreName(profile));
  const valid = community && profile && !invalidName && !duplicate;
  const selection = inspectSelection(archives);
  const complete = share ? draft.ready : archives.length > 0 && !selection.issue && !selection.missing.length;
  function add() {
    void flow.run('Inspecting ZIPs…', async () => {
      const selected = await api.chooseThunderstorePackages(id);
      if (!selected.length) return;
      const byHash = new Map(archives.map((pkg) => [pkg.sha256, pkg]));
      for (const pkg of selected)
        byHash.set(pkg.sha256, { ...pkg, loaderRoot: pkg.loaderRoots.length === 1 ? pkg.loaderRoots[0]! : '' });
      update({ archives: [...byHash.values()] });
    });
  }
  function review(exportConfig: string[] = []) {
    void flow.run('Verifying packages and resolving dependencies…', async () => {
      const key = { community, profile, exportConfig };
      const checked = await api.previewThunderstoreProfile(
        id,
        share
          ? { ...key, share: share.ticket, importConfig: draft.importConfig }
          : {
              ...key,
              packages: archives.map(({ ticket, namespace, loaderRoot }) => ({
                ticket,
                namespace,
                ...(loaderRoot && { loaderRoot }),
              })),
              roots: thunderstoreRoots(
                archives.map((pkg) => ({ pin: pinFor(pkg), dependencies: pkg.dependencies })),
                selection.pins,
              ),
              ...(draft.copyConfigFrom && { copyConfigFrom: draft.copyConfigFrom }),
            },
      );
      flow.patch({ review: checked });
    });
  }
  const checked = flow.review;
  if (checked)
    return (
      <ProfileReview
        key={checked.revision}
        api={api}
        id={id}
        checked={checked}
        busy={busy}
        review={review}
        back={() =>
          void flow.run('Closing review…', async () => {
            await api.discardThunderstoreDraft(id, checked.revision);
            flow.patch({ review: null });
          })
        }
        save={(revision) =>
          void flow.run('Saving the profile…', async () => {
            try {
              saved(await api.saveThunderstoreProfile(id, revision));
            } catch (error) {
              flow.patch({ review: null });
              throw error;
            }
          })
        }
      />
    );
  return (
    <>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field className="min-w-0">
          <FieldLabel htmlFor={input + '-community'}>Thunderstore community</FieldLabel>
          <Input
            id={input + '-community'}
            value={community}
            disabled={busy || !!share}
            aria-invalid={!!community && !isThunderstoreName(community)}
            placeholder="e.g. riskofrain2"
            maxLength={64}
            onChange={(event) => update({ community: event.target.value.trim().toLowerCase(), copyConfigFrom: '' })}
          />
        </Field>
        <Field className="min-w-0">
          <FieldLabel htmlFor={input + '-profile'}>New profile name</FieldLabel>
          <Input
            id={input + '-profile'}
            value={profile}
            disabled={busy}
            placeholder="e.g. weekend"
            maxLength={64}
            onChange={(event) => update({ profile: event.target.value.toLowerCase() })}
            aria-invalid={duplicate || (!!profile && !isThunderstoreName(profile))}
          />
        </Field>
      </div>
      <p className="muted">
        {duplicate
          ? 'This profile exists. Choose another name to keep both.'
          : invalidName
            ? 'Use lowercase letters, numbers, underscores and hyphens. Avoid reserved filenames and start with a letter or number.'
            : 'Use lowercase letters, numbers, underscores and hyphens. Start with a letter or number.'}
      </p>
      {share ? (
        <>
          <div className="grid gap-1 text-sm wrap-anywhere">
            <strong>
              {share.profileName}.r2z · {share.pins.length} packages
            </strong>
            <span className="muted">The file lists exact versions. Supply their ZIPs separately.</span>
            <Packages packages={share.packages} />
          </div>
          {share.config.length > 0 && (
            <div className="grid min-w-0 gap-2">
              <h3>Optional settings</h3>
              <p className="muted">Read each file before importing. Unchecked files use the package defaults.</p>
              <ConfigFiles
                api={api}
                id={id}
                source={{ kind: 'share', ticket: share.ticket }}
                files={share.config}
                selection={{ paths: draft.importConfig, change: (importConfig) => update({ importConfig }) }}
                busy={busy}
              />
            </div>
          )}
          {job ? (
            <ManualModCollection
              api={api}
              job={job}
              onAvailability={ready}
              onRemoved={() => update({ job: '', ready: false })}
            />
          ) : (
            <div className="actions">
              <Button
                disabled={busy}
                onClick={() =>
                  void flow.run('Checking for verified ZIPs…', async () =>
                    update({ job: await api.collectThunderstorePackages(id, share.ticket) }),
                  )
                }
              >
                Collect packages
              </Button>
            </div>
          )}
        </>
      ) : (
        <>
          <ArchiveList selection={selection} api={api} draft={draft} update={update} add={add} flow={flow} />
          {sources.length > 0 && (
            <div className="grid min-w-0 gap-1 text-sm sm:max-w-md">
              <span>Starting settings</span>
              <Choice
                label="Starting settings"
                disabled={busy}
                value={draft.copyConfigFrom}
                change={(copyConfigFrom) => update({ copyConfigFrom })}
                items={[
                  { label: 'Package defaults', value: '' },
                  ...sources.map((item) => ({ value: item.profile, label: 'Copy from ' + item.profile })),
                ]}
              />
              {draft.copyConfigFrom && (
                <p className="muted">
                  Copies the saved profile settings and Doorstop configuration. Later changes from playing stay
                  separate.
                </p>
              )}
            </div>
          )}
        </>
      )}
      <div className="actions border-t pt-3">
        {(!share || job) && (
          <Button disabled={busy || !valid || !complete} onClick={() => review()}>
            Review profile
          </Button>
        )}
        <Button variant="outline" disabled={busy} onClick={cancel}>
          Discard draft
        </Button>
      </div>
    </>
  );
}

function ProfileReview({
  api,
  id,
  checked,
  busy,
  review,
  back,
  save,
}: {
  api: ModApi;
  id: string;
  checked: ProfilePreview;
  busy: boolean;
  review(config: string[]): void;
  back(): void;
  save(revision: string): void;
}) {
  const settings = checked.files.filter((file) => file.path.startsWith('BepInEx/config/'));
  const [share, select] = useState(checked.portable.config);
  const changed =
    share.length !== checked.portable.config.length || share.some((path) => !checked.portable.config.includes(path));
  return (
    <>
      <div className="grid gap-1 text-sm wrap-anywhere">
        <strong>
          {profileId(checked)} · {checked.packages.length} packages · {checked.files.length} files
        </strong>
        <p>Save a separate copy in Launcher. This keeps the current Play selection.</p>
        <span className="muted select-text">{checked.directory}</span>
        {checked.imported && (
          <p>
            {checked.matchesImported
              ? 'The files match the shared profile.'
              : 'Your settings differ from the shared profile.'}
          </p>
        )}
      </div>
      <Packages packages={checked.packages} />
      <FileList files={checked.files} />
      {settings.length > 0 && (
        <NativeDisclosure label={'Settings included in exports · ' + share.length}>
          <div className="grid min-w-0 gap-2 py-2 text-sm">
            <p className="muted">
              Choose files to include in this profile’s .r2z archive. Settings can contain private data or keys. Only
              share files you have checked.
            </p>
            <ConfigFiles
              api={api}
              id={id}
              source={{ kind: 'review', revision: checked.revision }}
              files={settings}
              selection={{ paths: share, change: select }}
              busy={busy}
            />
          </div>
        </NativeDisclosure>
      )}
      <p role="status" className="muted">
        {changed
          ? 'Review the new export selection before saving.'
          : checked.portable.matchesLocal
            ? 'With the same package ZIPs, the export reproduces these files.'
            : 'Private settings will stay on this device. Imports use the package defaults for those files.'}
      </p>
      <div className="actions">
        {changed ? (
          <Button disabled={busy} onClick={() => review(share)}>
            Update review
          </Button>
        ) : (
          <Button disabled={busy} onClick={() => save(checked.revision)}>
            Save profile
          </Button>
        )}
        <Button disabled={busy} variant="outline" onClick={back}>
          Back to files
        </Button>
      </div>
    </>
  );
}
