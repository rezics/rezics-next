import {
  localGameArguments,
  presetLabel,
  presetText,
  visualNovelPresetLimit,
  type Instance,
  type VisualNovelPreset,
  type VisualNovelSession,
  type VisualNovelPresetChange,
  type VisualNovelPresets,
  type VisualNovelPresetsApi,
} from '@rezics/launcher-contract';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { CircleAlert } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { Failure, Pending, useAction, useRemote } from '../../renderer/actions';
import { useGameText, type GameText } from '../../renderer/game-text';
import { PathField } from '../../renderer/instance-fields';
import { LaunchPresetNames } from '../launch-diagnostics';
import type { LaunchSetupProps } from '../builtin-plugins';
import type { DesktopApi } from '../../shared/desktop';

type Port = VisualNovelPresetsApi & Pick<DesktopApi, 'pickPath'>;
type Save = Extract<VisualNovelPresetChange, { action: 'save' }>;
type Draft = { original?: VisualNovelPreset; patch: Save; raw?: string | undefined };
type Props = { api: Port; instance: Instance; running: boolean };

export function useVisualNovelLaunch(api: VisualNovelPresetsApi, instance: Instance) {
  const { id } = instance;
  const read = useRemote(useCallback(async () => api.readVisualNovelPresets(id), [api, id]));
  const [checks, setChecks] = useState(0);
  function recheck() {
    read.reload();
    setChecks((previous) => previous + 1);
  }
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const active = read.data?.presets.find((item) => item.id === read.data?.active);
  const directIssue = !active || active.issue ? read.data?.directIssue : undefined;
  const blocked =
    editing ||
    saving ||
    read.pending ||
    !read.data ||
    !!read.error ||
    read.data.damaged ||
    !!active?.issue ||
    !!directIssue;
  async function apply(change: VisualNovelPresetChange, revision: string) {
    setSaving(true);
    try {
      read.accept(await api.editVisualNovelPresets(id, change, revision));
    } finally {
      setSaving(false);
    }
  }
  return { read, checks, recheck, active, directIssue, blocked, apply, setEditing };
}

type LaunchState = ReturnType<typeof useVisualNovelLaunch>;

export const LaunchPresetContext = createContext<LaunchState | null>(null);

function identity(preset: Pick<VisualNovelPreset | Save, 'label' | 'language' | 'patch'>, patch = 'Patch') {
  return [preset.label, preset.language, preset.patch && patch + ' ' + preset.patch].filter(Boolean).join(' · ');
}

export function sessionSetupName(session: VisualNovelSession, t: GameText) {
  return session.kind === 'direct'
    ? t('Direct launch', '直接启动', '直接啟動')
    : identity(session, t('Patch', '补丁', '修補程式'));
}

export function RestoreSetup({ session }: { session: VisualNovelSession }) {
  const t = useGameText();
  const launch = useContext(LaunchPresetContext);
  if (!launch || launch.read.pending || launch.read.error || !launch.read.data || launch.read.data.damaged)
    return (
      <p>
        {t(
          'Restoring saves leaves the launch setup unchanged. Review it before playing.',
          '恢复存档不会更改启动配置。请在游戏前检查配置。',
          '還原存檔不會變更啟動設定。請在遊玩前檢查設定。',
        )}
      </p>
    );
  const active = launch.active;
  const same =
    session.kind === 'direct'
      ? !active
      : active?.id === session.id &&
        active.label === session.label &&
        active.language === session.language &&
        active.patch === session.patch;
  if (same)
    return (
      <p className="muted">
        {t(
          'Restoring saves leaves the launch setup unchanged.',
          '恢复存档不会更改启动配置。',
          '還原存檔不會變更啟動設定。',
        )}
      </p>
    );
  const previous = session.kind === 'preset' && launch.read.data.presets.find((item) => item.id === session.id);
  return (
    <p>
      {session.kind === 'preset' &&
        (!previous
          ? t('The previous preset is no longer saved. ', '之前的预设已不存在。', '先前的預設已不存在。')
          : identity(previous) !== identity(session)
            ? t('The preset details have changed. ', '预设内容已变更。', '預設內容已變更。')
            : '')}
      {t('Restoring saves keeps the current setup', '恢复存档会保留当前配置', '還原存檔會保留目前的設定')} ·{' '}
      <strong>
        <bdi>
          {active ? identity(active, t('Patch', '补丁', '修補程式')) : t('Direct launch', '直接启动', '直接啟動')}
        </bdi>
      </strong>
    </p>
  );
}

export function VisualNovelSetup({ api, instance, children }: LaunchSetupProps) {
  const launch = useVisualNovelLaunch(api, instance);
  const { data, pending, error } = launch.read;
  const names =
    data && !pending && !error && !data.damaged ? new Map(data.presets.map((item) => [item.id, item.label])) : null;
  return (
    <LaunchPresetContext value={launch}>
      <LaunchPresetNames value={names}>
        {children({
          checking: pending,
          blocked: launch.blocked,
          issue: launch.directIssue ?? launch.active?.issue,
          revision: launch.read.data?.revision,
          refresh: launch.read.reload,
          control: (open) => (
            <VisualNovelLaunchChoice
              launch={launch}
              open={() => open('presets', 'vn-launch-presets')}
              settings={() => open('settings', 'vn-game-settings')}
            />
          ),
        })}
      </LaunchPresetNames>
    </LaunchPresetContext>
  );
}

function VisualNovelLaunchChoice({
  launch,
  open,
  settings,
}: {
  launch: LaunchState;
  open: () => void;
  settings: () => void;
}) {
  const { active, read } = launch;
  const locate = !read.error && !read.data?.damaged && launch.directIssue;
  const saveIssue = !read.error && read.data?.saveIssue;
  const issue = read.error || read.data?.damaged || active?.issue;
  const name = read.error || read.data?.damaged ? 'Launch presets' : active ? identity(active) : 'Direct launch';
  if (read.pending)
    return (
      <p role="status" className="muted">
        Checking launch presets…
      </p>
    );
  const known = !read.error && !read.data?.damaged && active;
  return (
    <div className="mt-2 grid min-w-0 gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-x-3">
        <strong className="wrap-anywhere">
          <bdi>{known ? known.label : name}</bdi>
        </strong>
        <Button
          variant="link"
          size="sm"
          className="h-auto px-0 text-[var(--tint)] underline underline-offset-4"
          aria-label={locate ? 'Locate game' : (issue ? 'Review ' : 'Change setup · ') + name}
          onClick={locate ? settings : open}
        >
          {locate ? 'Locate game' : issue ? 'Review' : 'Change setup'}
        </Button>
      </div>
      {known && (known.language || known.patch) && (
        <div className="flex flex-wrap gap-x-3 text-xs wrap-anywhere">
          {known.language && <bdi>{known.language}</bdi>}
          {known.patch && (
            <span>
              <span className="muted">Patch </span>
              <bdi>{known.patch}</bdi>
            </span>
          )}
        </div>
      )}
      {(locate || issue) && (
        <p role="status" className="text-xs text-destructive">
          {locate ||
            (known && known.issue ? known.issue : 'Setup unavailable. Review the launch presets before playing.')}
        </p>
      )}
      {(locate || saveIssue || (known && known.issue)) && (
        <div className="flex flex-wrap items-center gap-x-3">
          {!locate && saveIssue && (
            <>
              <span className="text-xs">{saveIssue}</span>
              <Button variant="link" className="h-auto px-0" size="sm" onClick={settings}>
                Check save folder
              </Button>
            </>
          )}
          <Button variant="outline" size="xs" onClick={launch.recheck}>
            Check again
          </Button>
        </div>
      )}
    </div>
  );
}

export function VisualNovelPresetsPanel({
  api,
  instance,
  running,
  resolveLaunchIssue,
}: Props & { resolveLaunchIssue?: (kind: 'executable') => Promise<void> }) {
  const launchPresets = useContext(LaunchPresetContext);
  if (!launchPresets) throw new Error('Launch presets require the current game workspace.');
  const { read, apply } = launchPresets;
  return (
    <section id="vn-launch-presets" tabIndex={-1} className="stack" aria-label="Launch presets">
      {read.pending && <Pending>Checking launch presets…</Pending>}
      <Failure error={read.error} retry={read.reload} />
      {read.data && !read.error && (
        <Presets
          key={instance.id}
          api={api}
          running={running}
          instance={instance}
          data={read.data}
          setEditing={launchPresets.setEditing}
          save={async (change, revision) => {
            await apply(change, revision);
            await resolveLaunchIssue?.('executable');
          }}
          reload={read.reload}
        />
      )}
    </section>
  );
}

function paths(direct: VisualNovelPresets['direct'], original?: VisualNovelPreset, patch?: Save) {
  return {
    executable: (patch?.executable === undefined ? original?.executable : patch.executable) ?? direct.executable,
    workingDirectory:
      (patch?.workingDirectory === undefined ? original?.workingDirectory : patch.workingDirectory) ??
      direct.workingDirectory,
    argumentCount: patch?.args?.length ?? original?.argumentCount ?? 0,
  };
}

function Target({ target }: { target: ReturnType<typeof paths> }) {
  return (
    <dl className="grid gap-1 text-sm [overflow-wrap:anywhere]">
      <div>
        <dt className="muted">Game executable</dt>
        <dd className="select-text">
          <bdi>{target.executable}</bdi>
        </dd>
      </div>
      <div>
        <dt className="muted">Working folder</dt>
        <dd className="select-text">
          <bdi>{target.workingDirectory}</bdi>
        </dd>
      </div>
      <div className="actions">
        <dt className="muted">Launch arguments</dt>
        <dd>{target.argumentCount ? target.argumentCount + ' private' : 'None'}</dd>
      </div>
    </dl>
  );
}

function Presets({
  api,
  running,
  data,
  save,
  setEditing,
  reload,
}: Props & {
  data: VisualNovelPresets;
  save: LaunchState['apply'];
  setEditing: LaunchState['setEditing'];
  reload: () => void;
}) {
  const id = useId();
  const action = useAction();
  const [draft, setDraft] = useState<Draft>();
  const [review, setReview] = useState<VisualNovelPresetChange>();
  const [notice, setNotice] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const step = review ? 'review' : draft ? 'edit' : 'list';
  const previousStep = useRef(step);
  useEffect(() => {
    setEditing(step !== 'list');
    if (previousStep.current !== step) heading.current?.focus();
    previousStep.current = step;
    return () => setEditing(false);
  }, [step, setEditing]);
  const disabled = running || action.pending;
  const current = data.presets.find((item) => item.id === data.active);
  const selected = review && review.action !== 'reset' ? data.presets.find((item) => item.id === review.id) : undefined;
  const label = review?.action === 'save' ? review.label : (selected?.label ?? 'Direct launch');

  function edit(original?: VisualNovelPreset) {
    setNotice('');
    setDraft({
      ...(original && { original }),
      patch: {
        action: 'save',
        label: original?.label ?? '',
        ...(original && { id: original.id, language: original.language ?? null, patch: original.patch ?? null }),
      },
    });
  }

  function discard() {
    setDraft(undefined);
    setReview(undefined);
    setNotice('');
    reload();
  }

  function pick(key: 'executable' | 'workingDirectory') {
    if (!draft) return;
    void action.run(async () => {
      const value = await api.pickPath(key);
      if (value) setDraft({ ...draft, patch: { ...draft.patch, [key]: value } });
    });
  }

  function prepare() {
    if (!draft) return;
    void action.run(async () => {
      const label = presetLabel(draft.patch.label);
      const lines = draft.raw?.replace(/\r\n/g, '\n').split('\n');
      if (lines?.at(-1) === '') lines.pop();
      const change = { ...draft.patch, label, ...(lines && { args: localGameArguments(lines) }) };
      for (const key of ['language', 'patch'] as const) {
        const text = change[key];
        if (text !== undefined) change[key] = text?.trim() ? presetText(text, key + ' label') : null;
      }
      setReview(change);
    });
  }

  function apply() {
    if (!review || disabled) return;
    void action.run(async () => {
      await save(review, data.revision);
      setDraft(undefined);
      setReview(undefined);
      setNotice(
        review.action === 'remove'
          ? 'Preset removed.'
          : review.action === 'reset'
            ? 'Direct launch restored.'
            : 'Ready for your next launch.',
      );
    });
  }

  const confirmation =
    review?.action === 'remove'
      ? 'Remove preset'
      : review?.action === 'reset'
        ? 'Reset presets'
        : review?.action === 'save'
          ? 'Save and use'
          : selected
            ? 'Use preset'
            : 'Use direct launch';
  return (
    <>
      <header className="section-heading">
        <h2 tabIndex={-1} ref={heading}>
          {review ? 'Review launch preset' : draft ? (draft.original ? 'Edit preset' : 'New preset') : 'Launch presets'}
        </h2>
        {!review && !draft && !data.damaged && (
          <Button size="sm" disabled={disabled || data.presets.length >= visualNovelPresetLimit} onClick={() => edit()}>
            New preset
          </Button>
        )}
      </header>
      {running && <p role="status">Close the game before changing launch presets.</p>}
      {review ? (
        <>
          {review.action === 'reset' ? (
            <p>
              Replace the damaged preset file with an empty list and restore direct launch? This removes all saved
              launch options for this game.
            </p>
          ) : review.action === 'remove' ? (
            <p>
              Remove “{label}”? {data.active === review.id ? 'Play will use direct launch. ' : ''}The installation and
              saves stay in place.
            </p>
          ) : (
            <>
              <h3 className="wrap-anywhere">
                {review.action === 'save' ? identity(review) : selected ? identity(selected) : label}
              </h3>
              <Target target={paths(data.direct, selected, review.action === 'save' ? review : undefined)} />
              <p>
                Play will start this file directly. Use a trusted game binary that stays open while you play. A patch
                can change where the game writes saves. Check its instructions first.
              </p>
              <p className="muted text-sm">
                {data.saveDirectory ? (
                  <>
                    Configured backup folder · <bdi className="wrap-anywhere">{data.saveDirectory}</bdi>.{' '}
                  </>
                ) : (
                  'Backup settings stay unchanged. '
                )}
                Saving this choice does not start the game.
              </p>
            </>
          )}
          <div className="actions">
            <Button
              variant={review.action === 'remove' || review.action === 'reset' ? 'destructive' : 'default'}
              disabled={disabled}
              onClick={apply}
            >
              {confirmation}
            </Button>
            {draft && (
              <Button variant="outline" disabled={action.pending} onClick={() => setReview(undefined)}>
                Edit details
              </Button>
            )}
            <Button variant="ghost" disabled={action.pending} onClick={discard}>
              Cancel
            </Button>
          </div>
        </>
      ) : draft ? (
        <>
          <Field>
            <FieldLabel htmlFor={id + 'label'}>Preset name</FieldLabel>
            <Input
              id={id + 'label'}
              name="presetName"
              value={draft.patch.label}
              maxLength={60}
              disabled={disabled}
              placeholder="Translation patch"
              onChange={(event) => setDraft({ ...draft, patch: { ...draft.patch, label: event.target.value } })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            {(['language', 'patch'] as const).map((key) => (
              <Field key={key}>
                <FieldLabel htmlFor={id + key}>
                  {key === 'language' ? 'Language' : 'Patch name or version'} (optional)
                </FieldLabel>
                <Input
                  id={id + key}
                  name={'preset-' + key}
                  maxLength={60}
                  disabled={disabled}
                  placeholder={key === 'language' ? 'English' : 'Harbor 1.4'}
                  value={draft.patch[key] ?? ''}
                  onChange={(event) => setDraft({ ...draft, patch: { ...draft.patch, [key]: event.target.value } })}
                />
              </Field>
            ))}
          </div>
          <p className="muted text-sm">
            These labels describe your setup. Use the game’s own files or options to apply a patch or change language.
          </p>
          {(['executable', 'workingDirectory'] as const).map((key) => {
            const value = draft.patch[key] === undefined ? draft.original?.[key] : draft.patch[key];
            return (
              <PathField
                key={key}
                name={key === 'executable' ? 'Alternate game executable' : 'Working folder'}
                disabled={disabled}
                path={value ?? undefined}
                fallback={data.direct[key]}
                pick={() => pick(key)}
                clear={() => setDraft({ ...draft, patch: { ...draft.patch, [key]: null } })}
              />
            );
          })}
          <p className="muted text-sm">
            Unchanged paths follow the game’s Settings. Choose the patched game itself, never an installer or locale
            tool.
          </p>
          {!!draft.original?.argumentCount && draft.raw === undefined ? (
            <div className="actions">
              <span>Keeping {draft.original.argumentCount} private arguments.</span>
              <Button variant="outline" disabled={disabled} onClick={() => setDraft({ ...draft, raw: '' })}>
                Replace arguments
              </Button>
            </div>
          ) : (
            <Field>
              <FieldLabel htmlFor={id + 'args'}>Arguments (one per line)</FieldLabel>
              <Textarea
                id={id + 'args'}
                name="presetArguments"
                disabled={disabled}
                autoComplete="off"
                spellCheck={false}
                value={draft.raw ?? ''}
                className="max-h-56 font-mono"
                onChange={(event) => setDraft({ ...draft, raw: event.target.value })}
              />
              <FieldDescription>
                Spaces stay within a line. Use switches documented by the game. Arguments are stored locally in plain
                text and may be visible to other processes. Never enter credentials. Game output is hidden when
                arguments are present.
              </FieldDescription>
              {!!draft.original?.argumentCount && (
                <Button variant="outline" disabled={disabled} onClick={() => setDraft({ ...draft, raw: undefined })}>
                  Keep saved arguments
                </Button>
              )}
            </Field>
          )}
          <div className="actions">
            <Button disabled={disabled || !draft.patch.label.trim()} onClick={prepare}>
              Review preset
            </Button>
            <Button variant="ghost" disabled={action.pending} onClick={discard}>
              Discard changes
            </Button>
          </div>
        </>
      ) : data.damaged ? (
        <>
          <Failure error="The saved launch presets are damaged. Reset them to use direct launch again." />
          <Button className="self-start" disabled={disabled} onClick={() => setReview({ action: 'reset' })}>
            Review reset
          </Button>
        </>
      ) : (
        <>
          <p>
            Presets share this installation’s journal, play time and backup settings. A patch can write saves elsewhere.
          </p>
          {notice && <p role="status">{notice}</p>}
          {data.directIssue && <Failure error={'Direct launch · ' + data.directIssue + ' Check Settings.'} />}
          {current?.issue && !data.directIssue && (
            <Alert variant="destructive" className="failure">
              <CircleAlert aria-hidden="true" />
              <AlertTitle className="wrap-anywhere">
                Active preset · <bdi>{identity(current)}</bdi>
              </AlertTitle>
              <AlertDescription className="col-start-2 wrap-anywhere">{current.issue}</AlertDescription>
              <Button
                size="sm"
                variant="outline"
                className="col-start-2 mt-1 justify-self-start text-foreground"
                aria-label={'Edit active preset · ' + identity(current)}
                disabled={disabled}
                onClick={() => edit(current)}
              >
                Edit active preset
              </Button>
            </Alert>
          )}
          <article className="grid gap-3 border-b pb-4">
            <div className="section-heading">
              <h3>Direct launch</h3>
              {current ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={disabled || !!data.directIssue}
                  onClick={() => setReview({ action: 'select', id: null })}
                >
                  Switch to direct
                </Button>
              ) : (
                <span className="muted text-sm">Active</span>
              )}
            </div>
            <Target target={paths(data.direct)} />
          </article>
          {data.presets.map((preset) => (
            <article className="grid gap-3 border-b pb-4" key={preset.id}>
              <div className="section-heading">
                <h3 className="[overflow-wrap:anywhere]">{identity(preset)}</h3>
                {current === preset && (
                  <span className="muted text-sm">
                    {preset.issue && !data.directIssue ? 'Active · Check files' : 'Active'}
                  </span>
                )}
              </div>
              <Target target={paths(data.direct, preset)} />
              {current !== preset && <Failure error={preset.issue} />}
              <div className="actions">
                {current !== preset && (
                  <Button
                    size="sm"
                    disabled={disabled || !!preset.issue}
                    onClick={() => setReview({ action: 'select', id: preset.id })}
                  >
                    Select preset
                  </Button>
                )}
                <Button size="sm" variant="outline" disabled={disabled} onClick={() => edit(preset)}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled}
                  onClick={() => setReview({ action: 'remove', id: preset.id })}
                >
                  Remove
                </Button>
              </div>
            </article>
          ))}
          <p className="muted text-sm">
            Use up to {visualNovelPresetLimit} presets for patched game files or game-specific launch options. Presets
            do not emulate locales or change system settings.
          </p>
          <Button variant="outline" size="sm" className="self-start" disabled={action.pending} onClick={reload}>
            Check files again
          </Button>
        </>
      )}
      <Failure error={action.error} />
    </>
  );
}
