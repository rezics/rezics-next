import { identityPeers } from '@rezics/ui/short-identifier';
import type { Instance, ThunderstoreSelection } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { FileUp, Plus, Undo2 } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { Failure, Pending, useRemote } from '../../renderer/actions';
import type { LaunchSetupProps } from '../builtin-plugins';
import { Choice, profileId, type ModApi } from './details';
import { ProfileEditor } from './editor';
import { InstalledProfile, PlayConfirmation } from './installed';
import { newDraft, useProfileWorkflow } from './workflow';

type PanelProps = {
  api: ModApi;
  instance: Instance;
  running: boolean;
  refresh(): void;
  resolveLaunchIssue(kind: 'thunderstore'): Promise<void>;
};

export function ModProfiles({ api, instance, running, refresh, resolveLaunchIssue }: PanelProps) {
  const { id, modProfile: active } = instance;
  const flow = useProfileWorkflow(api, id);
  const { pending, play, draft, patch } = flow;
  const busy = !!pending;
  const { data, error, reload } = useRemote(api.listThunderstoreProfiles);
  const profiles = data ?? [];
  const repeated = identityPeers(profiles, profileId, (key) => [key.profile]);
  const status = useContext(Recovery);
  const selected =
    profiles.find((item) => profileId(item) === flow.selected) ??
    (active && profiles.find((item) => profileId(item) === profileId(active))) ??
    profiles[0];
  const current = active ? profileId(active) : 'Original game';
  const recovery = status.pending && !running;
  const blocked = running || !!recovery;
  const title = play
    ? 'Review next launch'
    : flow.review
      ? 'Review profile'
      : draft
        ? draft.share
          ? 'Import shared profile'
          : 'New mod profile'
        : 'Mod profiles';
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(title);
  useEffect(() => {
    if (previous.current !== title) heading.current?.focus();
    previous.current = title;
  }, [title]);

  function preview(selection: ThunderstoreSelection | null) {
    void flow.run('Checking the game and selected files…', async () =>
      patch({ play: await api.previewThunderstorePlay(id, selection) }),
    );
  }
  function refreshed(message: string) {
    patch({ message, play: null, choices: undefined, error: '' });
    reload();
    status.reload();
    refresh();
    void resolveLaunchIssue('thunderstore');
  }
  function confirm() {
    if (!play) return;
    void flow.run('Applying the reviewed selection…', async () => {
      try {
        const result = await api.selectThunderstoreProfile(id, play.revision);
        if (result)
          refreshed(
            result.modProfile ? 'Ready for Play · ' + result.modProfile.profile : 'Play will start the original game.',
          );
      } catch (error) {
        patch({ play: null });
        status.reload();
        reload();
        throw error;
      }
    });
  }
  const editing = !!(draft || play);
  return (
    <section className="stack min-w-0 @container" aria-labelledby="mod-profiles">
      <div className="section-heading">
        <h2 id="mod-profiles" ref={heading} tabIndex={-1}>
          {title}
        </h2>
        {!editing && (
          <div className="actions">
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => patch({ draft: newDraft(active?.community), error: '', message: '' })}
            >
              <Plus />
              New profile
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                void flow.run('Reading the shared profile…', async () => {
                  const share = await api.chooseThunderstoreShare(id);
                  if (share) patch({ draft: newDraft('', share) });
                })
              }
            >
              <FileUp />
              Import .r2z
            </Button>
          </div>
        )}
      </div>
      <Failure error={error} retry={reload} />
      {!data && !error && <Pending>Looking for saved profiles…</Pending>}
      {data || active || recovery ? (
        <>
          {running && <p className="muted">Close {instance.name} before changing the Play selection.</p>}
          {recovery && (
            <div className="stack border-l-2 border-amber-500 pl-3 text-sm">
              <strong>Previous BepInEx session needs recovery</strong>
              <p>
                Close the game and its child processes. Launcher will return only the files it recognizes to the
                previous setup.
              </p>
              <div className="actions">
                <Button
                  disabled={busy}
                  size="sm"
                  onClick={() =>
                    void flow.run('Returning session files…', async () => {
                      await api.recoverThunderstore(id);
                      refreshed('Session files recovered.');
                    })
                  }
                >
                  Recover files
                </Button>
                <Button variant="ghost" disabled={busy} size="sm" onClick={status.reload}>
                  Check again
                </Button>
              </div>
            </div>
          )}
          {flow.message && (
            <p role="status" className="text-sm font-medium wrap-anywhere">
              {flow.message}
            </p>
          )}
          {draft ? (
            <ProfileEditor
              api={api}
              id={id}
              profiles={profiles}
              flow={flow}
              draft={draft}
              saved={(key) => {
                patch({
                  draft: null,
                  review: null,
                  selected: profileId(key),
                  message: 'Saved ' + key.profile + '. Review it for Play to switch.',
                });
                reload();
              }}
              cancel={() =>
                void flow.run('Discarding draft…', async () => {
                  await api.discardThunderstoreDraft(id);
                  patch({ draft: null, review: null });
                })
              }
            />
          ) : play ? (
            <PlayConfirmation
              review={play}
              busy={busy}
              blocked={blocked}
              confirm={confirm}
              back={() =>
                void flow.run('Closing review…', async () => {
                  await api.discardThunderstoreDraft(id);
                  patch({ play: null });
                })
              }
            />
          ) : (
            <>
              {active && !profiles.some((item) => profileId(item) === current) && (
                <p role="alert">The active profile is missing. Choose another setup or switch to the original game.</p>
              )}
              {selected ? (
                <div className="grid min-w-0 grid-cols-1 gap-4 @2xl:grid-cols-[minmax(11rem,15rem)_minmax(0,1fr)] @2xl:gap-6">
                  <div className="flex min-w-0 flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 @2xl:hidden">
                      <div className="min-w-0 flex-1">
                        <Choice
                          label="Viewing profile"
                          disabled={busy}
                          value={profileId(selected)}
                          items={profiles.map((key) => ({
                            label: repeated.has(profileId(key)) ? key.profile + ' · ' + key.community : key.profile,
                            value: profileId(key),
                          }))}
                          change={(selected) => patch({ selected, message: '', error: '' })}
                        />
                      </div>
                    </div>
                    <div className="hidden min-w-0 flex-col gap-1 @2xl:flex" role="group" aria-label="Saved profiles">
                      {profiles.map((key) => (
                        <Button
                          key={profileId(key)}
                          className="h-auto w-full min-w-0 items-start justify-start px-3 py-2 text-left whitespace-normal"
                          variant={profileId(key) === profileId(selected) ? 'secondary' : 'ghost'}
                          disabled={busy}
                          aria-pressed={profileId(key) === profileId(selected)}
                          onClick={() => patch({ selected: profileId(key), message: '', error: '' })}
                        >
                          <span className="grid min-w-0 gap-1 wrap-anywhere">
                            <span className="font-semibold">{key.profile}</span>
                            {(repeated.has(profileId(key)) || profileId(key) === current) && (
                              <span className="muted">
                                {[
                                  repeated.has(profileId(key)) && key.community,
                                  profileId(key) === current && 'Next Play',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            )}
                          </span>
                        </Button>
                      ))}
                    </div>
                    {active ? (
                      <Button
                        variant="ghost"
                        className="self-start"
                        size="sm"
                        disabled={busy || blocked}
                        onClick={() => preview(null)}
                      >
                        <Undo2 />
                        Switch to original game
                      </Button>
                    ) : (
                      <p className="muted @2xl:px-3">Next Play · Original game</p>
                    )}
                  </div>
                  <InstalledProfile
                    key={profileId(selected)}
                    api={api}
                    id={id}
                    selected={selected}
                    active={active && profileId(active) === profileId(selected) ? active : undefined}
                    blocked={blocked}
                    flow={flow}
                    preview={preview}
                  />
                </div>
              ) : (
                <div className="grid max-w-xl gap-1 border-t pt-4 text-sm">
                  {active && (
                    <div className="actions">
                      <Button size="sm" variant="outline" disabled={busy || blocked} onClick={() => preview(null)}>
                        Switch to original game
                      </Button>
                    </div>
                  )}
                  <h3>Play with BepInEx</h3>
                  <p className="muted">
                    For Windows Unity games, create a profile from Thunderstore ZIPs or import a shared REZICS profile.
                    You choose what loads before you play.
                  </p>
                </div>
              )}
            </>
          )}
        </>
      ) : null}
      {pending && <Pending>{pending}</Pending>}
      <Failure error={flow.error} reveal />
    </section>
  );
}

const Recovery = createContext<{ pending: boolean; reload(): void }>({ pending: false, reload() {} });
export function LocalGameSetup({ api, instance, children }: LaunchSetupProps) {
  const { modProfile: active, id, openSource } = instance;
  const { data, reload } = useRemote(
    useCallback(
      () => (openSource || !active ? Promise.resolve(false) : api.hasThunderstoreRecovery(id)),
      [api, id, openSource, active],
    ),
  );
  useEffect(() => {
    if (!active) return;
    const stop = api.onAutomaticBackup((instanceId, status) => {
      if (instanceId === id && status.state !== 'running') reload();
    });
    const stopSession = api.onSession((session) => {
      if (!session) reload();
    });
    return () => {
      stop();
      stopSession();
    };
  }, [api, id, active, reload]);
  const pending = data === true;
  return (
    <Recovery.Provider value={{ pending, reload }}>
      {children({
        blocked: pending,
        refresh: reload,
        revision: active?.revision ?? null,
        control: (open) =>
          active && (
            <Button
              size="sm"
              variant="link"
              className="h-auto max-w-full gap-1 p-0"
              title={'Next Play · ' + active.profile}
              onClick={() => open('thunderstore', 'mod-profiles')}
            >
              {pending ? (
                <span className="font-medium text-destructive">Recover BepInEx files</span>
              ) : (
                <>
                  <span className="truncate">BepInEx · {active.profile}</span>
                  <span className="shrink-0">· {active.enabled} enabled</span>
                </>
              )}
            </Button>
          ),
      })}
    </Recovery.Provider>
  );
}
