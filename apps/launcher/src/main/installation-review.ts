import {
  installedFrom,
  isInstallPlatform,
  rezicsSubjectIdPattern,
  visualNovelJournalLimits,
  type VisualNovelSession,
} from '@rezics/launcher-contract';
import type { RegisteredAutomationHandler } from './automation-types';
import { record, text } from './rpc-values';

function sameSetup(saved: VisualNovelSession | undefined, current: VisualNovelSession | undefined) {
  if (!saved || !current) return 'unknown';
  if (saved.kind === 'direct' || current.kind === 'direct') return saved.kind === current.kind ? 'direct' : 'different';
  if (saved.id !== current.id) return 'different';
  return saved.label === current.label && saved.language === current.language && saved.patch === current.patch
    ? 'same-labels'
    : 'changed-labels';
}

export const installationReview = {
  'check-installations': {
    input: 'json',
    description: 'Compare all linked installations of one Subject with the chosen local source.',
    async run(core, argument) {
      const { subjectId, platform } = record(argument);
      if (
        typeof subjectId !== 'string' ||
        !rezicsSubjectIdPattern.test(subjectId) ||
        subjectId !== subjectId.toLowerCase()
      )
        throw new Error('Choose a game Subject ID.');
      if (!isInstallPlatform(platform)) throw new Error('Choose an installation source.');
      const installations = (await core.listInstances()).flatMap((game) => {
        const source = installedFrom(game);
        return game.subjectId === subjectId && source
          ? [{ instanceId: game.id, source, matches: source === platform }]
          : [];
      });
      return { value: { subjectId, platform, installations } };
    },
  },
  'read-game-atlas': {
    input: 'text',
    argument: 'instance-id',
    description: 'Read the exact saved Atlas revision for this installation.',
    async run(core, argument) {
      const instanceId = text(argument);
      const { version, link } = await core.readGameAtlas(instanceId);
      return { value: { instanceId, link }, partial: version !== null && !link };
    },
  },
  'backup-setups': {
    input: 'text',
    argument: 'instance-id',
    description: 'Compare historical visual novel session labels with the current launch selection.',
    async run(core, argument) {
      const instanceId = text(argument);
      const { revision } = await core.readVisualNovelPresets(instanceId);
      const history = await core.readSnapshotHistory(instanceId);
      const setup = await core.readVisualNovelPresets(instanceId);
      if (setup.revision !== revision) throw new Error('Launch setup changed. Review it again.');
      const active = setup.presets.find((preset) => preset.id === setup.active);
      let current: VisualNovelSession | undefined;
      if (!setup.damaged && !setup.saveIssue) {
        if (setup.active === null && !setup.directIssue) current = { kind: 'direct' };
        else if (active && !active.issue) {
          const { id, label, language, patch } = active;
          current = { kind: 'preset', id, label, ...(language && { language }), ...(patch && { patch }) };
        }
      }
      const snapshots = history.snapshots.map(({ id, createdAt, visualNovelSession }) => ({
        id,
        createdAt,
        saved: visualNovelSession ?? null,
        comparison: sameSetup(visualNovelSession, current),
      }));
      return {
        value: { instanceId, current: current ?? null, snapshots, issues: history.issues },
        partial: !current || history.issues.length > 0,
      };
    },
  },
  'draft-route-note': {
    input: 'json',
    description: 'Prepare a private journal copy with an explicit guide, slot and backup reference.',
    async run(core, argument) {
      const fields = record(argument);
      if (fields.includePrivateNotes !== true) throw new Error('Review inclusion of the existing private notes.');
      const instanceId = text(fields.instanceId);
      const snapshotId = text(fields.snapshotId);
      const guide = text(fields.guide, 120);
      const slot = text(fields.slot, 120);
      if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(guide + slot)) throw new Error('Use one line for each reference.');
      const game = (await core.listInstances()).find((row) => row.id === instanceId && row.kind === 'visual-novel');
      if (!game) throw new Error('Choose an installed visual novel.');
      const snapshot = (await core.listSnapshots(instanceId)).find((row) => row.id === snapshotId);
      if (!snapshot) throw new Error('Choose a readable backup of this installation.');
      const { status, rating, routes, notes } = await core.visualNovelJournal.read(instanceId);
      const entry = JSON.stringify({ guide, slot, snapshotId, setup: snapshot.visualNovelSession ?? null });
      const draft = { status, rating, routes, notes: notes ? notes + '\n' + entry : entry };
      if (draft.notes.length > visualNovelJournalLimits.notes) throw new Error('Shorten the journal first.');
      return { value: { format: 'rezics-visual-novel-journal', version: 1, title: game.name, draft } };
    },
  },
  'preview-replaced-backup': {
    input: 'json',
    description: 'Preview the displaced checkpoint from one restore receipt without restoring it.',
    async run(core, argument) {
      const receipt = record(argument);
      if (receipt.status !== 'restored' || !receipt.recoverySnapshotId)
        throw new Error('Choose a restore receipt with a recovery snapshot.');
      return { value: await core.previewRestore(text(receipt.instanceId), text(receipt.recoverySnapshotId)) };
    },
  },
} satisfies Record<string, RegisteredAutomationHandler>;
