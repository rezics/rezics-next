import {
  localGameArguments,
  presetLabel,
  presetText,
  visualNovelPresetChange,
  visualNovelPresetLimit,
  type VisualNovelPresetsApi,
  type VisualNovelPresets,
} from '@rezics/launcher-contract';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import * as v from 'valibot';
import { LaunchFailure, visualNovelExecutableIssue, visualNovelPresetIssue } from '../launch-issues.ts';
import { readBounded, revisionOf } from '../extensions/registry.ts';
import type { Instances, LocalInstance } from '../instances.ts';
import { fileInfo, pathnameId, writeJson, type Locks } from '../storage.ts';
import { checkedPath } from './local-game-paths.ts';
import { PresetLocationError, presetPath, presetTarget } from './visual-novel-presets-paths.ts';

const idSchema = v.pipe(v.string(), v.uuid());
const stored = v.strictObject({
  id: idSchema,
  label: v.pipe(v.unknown(), v.transform(presetLabel)),
  language: v.optional(
    v.pipe(
      v.unknown(),
      v.transform((value) => presetText(value, 'language label')),
    ),
  ),
  patch: v.optional(
    v.pipe(
      v.unknown(),
      v.transform((value) => presetText(value, 'patch label')),
    ),
  ),
  executable: v.optional(v.pipe(v.unknown(), v.transform(presetPath))),
  workingDirectory: v.optional(v.pipe(v.unknown(), v.transform(presetPath))),
  args: v.pipe(v.unknown(), v.transform(localGameArguments)),
  stamp: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
});
const schema = v.strictObject({
  active: v.nullable(idSchema),
  presets: v.pipe(v.array(stored), v.maxLength(visualNovelPresetLimit)),
});
type Preset = v.InferOutput<typeof stored>;
type State = v.InferOutput<typeof schema>;
const empty = (): State => ({ active: null, presets: [] });
const maxBytes = 512 * 1024;
const changed = 'The game files or settings changed. Review and save the preset again.';
const damagedMessage = 'The preset file is damaged. Open Launch presets to reset it.';

function parse(bytes: Buffer) {
  const state = v.parse(schema, JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  const ids = new Set(state.presets.map((item) => item.id));
  const labels = new Set(state.presets.map((item) => item.label.toLowerCase()));
  if (ids.size !== state.presets.length || labels.size !== ids.size || (state.active && !ids.has(state.active)))
    throw new Error();
  return state;
}

export function createVisualNovelPresets(
  root: string,
  instances: Pick<Instances, 'visualNovel' | 'directory' | 'localRegistrations'>,
  locks: Locks,
  closed: (id: string) => void,
) {
  async function read(instance: LocalInstance) {
    if (instance.kind !== 'visual-novel') throw new Error('Choose a visual novel.');
    const file = join(instances.directory(instance.id), 'visual-novel-presets.json');
    const info = await fileInfo(file);
    let state = empty();
    let damaged = false;
    let fingerprint = '';
    if (info) {
      if (!info.isFile() || info.nlink !== 1) throw new Error('The launch preset file must be a regular local file.');
      if (info.size > maxBytes) {
        damaged = true;
        fingerprint = revisionOf(info.ino, info.size, info.mtimeMs, info.ctimeMs);
      } else {
        const bytes = await readBounded(file, maxBytes);
        fingerprint = revisionOf(bytes.toString('base64'));
        try {
          state = parse(bytes);
        } catch {
          damaged = true;
        }
      }
    }
    const revision = revisionOf(
      instance.id,
      instance.executable,
      instance.workingDirectory,
      instance.saveDirectory,
      instance.renpySaveName,
      fingerprint,
    );
    // Share a fresh scan across the presets in this one operation, never across Play calls.
    let owners: ReturnType<Instances['localRegistrations']> | undefined;
    const registrations = () => (owners ??= instances.localRegistrations());
    return { file, state, revision, damaged, registrations };
  }

  async function resolve(instance: LocalInstance, preset: Preset, registrations: Instances['localRegistrations']) {
    const { executable, workingDirectory, stamp } = await presetTarget(root, instance, preset, registrations);
    if (stamp !== preset.stamp) throw new Error(changed);
    const { id, label, language, patch } = preset;
    const session = { kind: 'preset' as const, id, label, ...(language && { language }), ...(patch && { patch }) };
    return { session, executable, workingDirectory, args: preset.args };
  }

  async function directIssue(instance: LocalInstance) {
    try {
      await checkedPath(instance.executable, 'executable', root);
      await checkedPath(instance.workingDirectory, 'workingDirectory', root);
    } catch (error) {
      return error instanceof Error ? error.message : 'Check the game executable and working folder.';
    }
  }

  async function view(
    instance: LocalInstance,
    snapshot: Awaited<ReturnType<typeof read>>,
  ): Promise<VisualNovelPresets> {
    const { state, damaged, revision } = snapshot;
    const issue = await directIssue(instance);
    const missingSave =
      instance.saveDirectory && !(await checkedPath(instance.saveDirectory, 'saveDirectory', root).catch(() => null));
    const presets = await Promise.all(
      state.presets.map(async (preset) => {
        const { id, label, language, patch, executable, workingDirectory, args } = preset;
        const issue = await resolve(instance, preset, snapshot.registrations).then(
          () => null,
          (error: unknown) => (error instanceof PresetLocationError ? error.message : changed),
        );
        return {
          id,
          label,
          ...(language && { language }),
          ...(patch && { patch }),
          ...(executable && { executable }),
          ...(workingDirectory && { workingDirectory }),
          argumentCount: args.length,
          ...(issue && { issue }),
        };
      }),
    );
    return {
      revision,
      damaged,
      ...(issue && { directIssue: issue }),
      ...(missingSave && { saveIssue: 'The selected save folder is unavailable.' }),
      ...(instance.saveDirectory && { saveDirectory: instance.saveDirectory }),
      direct: { executable: instance.executable, workingDirectory: instance.workingDirectory },
      active: state.active,
      presets,
    };
  }

  const api: VisualNovelPresetsApi = {
    readVisualNovelPresets(id) {
      return locks.run('instance:' + pathnameId(id), async () => {
        const instance = await instances.visualNovel(id);
        return view(instance, await read(instance));
      });
    },
    editVisualNovelPresets(id, input, revision) {
      return locks.run('instance:' + pathnameId(id), async () => {
        closed(id);
        const instance = await instances.visualNovel(id);
        const snapshot = await read(instance);
        if (snapshot.revision !== revision)
          throw new Error('Launch presets changed. Reload and review your selection.');
        const change = visualNovelPresetChange(input, presetPath);
        if (snapshot.damaged !== (change.action === 'reset'))
          throw new Error('Review the current preset file before editing.');
        const state = snapshot.state;
        const key = change.action === 'reset' ? null : change.id;
        const previous = state.presets.find((item) => item.id === key);
        if (key && !previous) throw new Error('Choose a saved launch preset.');
        switch (change.action) {
          case 'save': {
            if (!previous && state.presets.length >= visualNovelPresetLimit)
              throw new Error('Remove a preset before adding another.');
            if (
              state.presets.some((item) => item !== previous && item.label.toLowerCase() === change.label.toLowerCase())
            ) {
              throw new Error('Choose a different preset name.');
            }
            const executable = change.executable === undefined ? previous?.executable : change.executable;
            const workingDirectory =
              change.workingDirectory === undefined ? previous?.workingDirectory : change.workingDirectory;
            const language = change.language === undefined ? previous?.language : change.language;
            const patch = change.patch === undefined ? previous?.patch : change.patch;
            const options = { ...(executable && { executable }), ...(workingDirectory && { workingDirectory }) };
            const { stamp } = await presetTarget(root, instance, options, snapshot.registrations);
            const preset = {
              id: previous?.id ?? randomUUID(),
              label: change.label,
              ...(language && { language }),
              ...(patch && { patch }),
              ...options,
              args: change.args ?? previous?.args ?? [],
              stamp,
            };
            if (previous) state.presets[state.presets.indexOf(previous)] = preset;
            else state.presets.push(preset);
            state.active = preset.id;
            break;
          }
          case 'select':
            if (previous) await resolve(instance, previous, snapshot.registrations);
            state.active = change.id;
            break;
          case 'remove':
            state.presets = state.presets.filter((item) => item !== previous);
            if (state.active === change.id) state.active = null;
            break;
          case 'reset':
            break;
        }
        if (Buffer.byteLength(JSON.stringify(state)) > maxBytes) throw new Error('Choose shorter launch settings.');
        await writeJson(snapshot.file, state);
        return view(instance, await read(instance));
      });
    },
  };

  // The session already owns the instance lock. Do not re-enter it during Play.
  async function launch(instance: LocalInstance, expectedRevision?: string) {
    const { state, damaged, registrations, revision } = await read(instance).catch(() => {
      throw new LaunchFailure({
        ...visualNovelPresetIssue,
        summary: 'Cannot read the launch presets. Check the preset file before playing.',
      });
    });
    if (expectedRevision !== undefined && expectedRevision !== revision)
      throw new LaunchFailure({
        ...visualNovelPresetIssue,
        summary: 'Launch setup changed. Review the current preset before playing.',
      });
    if (damaged) throw new LaunchFailure({ ...visualNovelPresetIssue, summary: damagedMessage });
    if (!state.active) {
      const issue = await directIssue(instance);
      if (issue) throw new LaunchFailure({ ...visualNovelExecutableIssue, summary: issue }, null);
      return;
    }
    try {
      const current = await instances.visualNovel(instance.id);
      if (current.executable !== instance.executable || current.workingDirectory !== instance.workingDirectory) {
        throw new Error(changed);
      }
      return await resolve(
        instance,
        state.presets.find((item) => item.id === state.active)!,
        registrations,
      );
    } catch (error) {
      // A moved installation can invalidate every preset. Repair the original location first.
      const location = await directIssue(instance);
      if (location)
        throw new LaunchFailure(
          { ...visualNovelExecutableIssue, summary: 'Check the original installation in Settings. ' + location },
          state.active,
        );
      throw new LaunchFailure(
        { ...visualNovelPresetIssue, summary: error instanceof PresetLocationError ? error.message : changed },
        state.active,
      );
    }
  }
  return { api, launch };
}
