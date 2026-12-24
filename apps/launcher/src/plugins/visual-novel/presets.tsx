import {
  localGameArguments,
  presetLabel,
  visualNovelPresetLimit,
  type Instance,
  type VisualNovelPreset,
  type VisualNovelPresetChange,
  type VisualNovelPresets,
  type VisualNovelPresetsApi,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useCallback, useId, useState } from 'react';
import { Failure, Pending, useAction, useRemote } from '../../renderer/actions';
import { PathField } from '../../renderer/instance-fields';
import type { DesktopApi } from '../../shared/desktop';

type Port = VisualNovelPresetsApi & Pick<DesktopApi, 'pickPath'>;
type Save = Extract<VisualNovelPresetChange, { action: 'save' }>;
type Draft = { original?: VisualNovelPreset; patch: Save; raw?: string | undefined };
type Props = { api: Port; instance: Instance; running: boolean };

export function VisualNovelPresetsPanel({ api, instance, running }: Props) {
  const read = useRemote(useCallback(() => api.readVisualNovelPresets(instance.id), [api, instance.id]));
  return (
    <section className="stack" aria-label="Launch presets">
      {read.pending && <Pending>Checking launch presets…</Pending>}
      <Failure error={read.error} retry={read.reload} />
      {read.data && (
        <Presets
          key={instance.id}
          api={api}
          running={running}
          instance={instance}
          data={read.data}
          accept={read.accept}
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
  instance,
  running,
  data,
  accept,
  reload,
}: Props & {
  data: VisualNovelPresets;
  accept: (next: VisualNovelPresets) => void;
  reload: () => void;
}) {
  const id = useId();
  const action = useAction();
  const [draft, setDraft] = useState<Draft>();
  const [review, setReview] = useState<VisualNovelPresetChange>();
  const [notice, setNotice] = useState('');
  const disabled = running || action.pending;
  const current = data.presets.find((item) => item.id === data.active);
  const selected = review && review.action !== 'reset' ? data.presets.find((item) => item.id === review.id) : undefined;
  const label = review?.action === 'save' ? review.label : (selected?.label ?? 'Direct launch');

  function edit(original?: VisualNovelPreset) {
    setNotice('');
    setDraft({
      ...(original && { original }),
      patch: { action: 'save', label: original?.label ?? '', ...(original && { id: original.id }) },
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
      setReview({ ...draft.patch, label, ...(lines && { args: localGameArguments(lines) }) });
    });
  }

  function apply() {
    if (!review || disabled) return;
    void action.run(async () => {
      accept(await api.editVisualNovelPresets(instance.id, review, data.revision));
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
        <h2>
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
              <h3>{label}</h3>
              <Target target={paths(data.direct, selected, review.action === 'save' ? review : undefined)} />
              <p>
                Play will start this file directly. Use a trusted game binary that stays open while you play. A patch
                can change where the game writes saves. Check its instructions first.
              </p>
              <p className="muted text-sm">
                The installation and backup folders stay unchanged. Saving this choice does not start the game.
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
            Play uses <strong>{current?.label ?? 'Direct launch'}</strong>. Presets belong to this installation and
            share its journal, saves and play time.
          </p>
          {notice && <p role="status">{notice}</p>}
          {current?.issue && (
            <Failure error="The active preset needs review. Edit it or choose direct launch before playing." />
          )}
          <article className="grid gap-3 border-b pb-4">
            <div className="section-heading">
              <h3>Direct launch</h3>
              {current ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={disabled}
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
                <h3 className="[overflow-wrap:anywhere]">{preset.label}</h3>
                {current === preset && <span className="muted text-sm">Active</span>}
              </div>
              <Target target={paths(data.direct, preset)} />
              <Failure error={preset.issue} />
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
