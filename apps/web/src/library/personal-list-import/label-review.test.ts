import { expect, test } from 'bun:test';
import { dispatchLabelReview, labelCommand, labelSources, type LabelCommand } from './label-review';
import {
  VNDB_LIFECYCLE_REVIEW,
  VNDB_LIFECYCLE_TARGET,
  VNDB_LIFECYCLE_UPLOAD,
  vndbLifecycleReviewedRow,
} from './lifecycle';
import { vndbReviewBody } from './requests';

test('explicit retain carries the matched VN into a separate label review without mapping Playing', () => {
  const row = vndbLifecycleReviewedRow();
  const saved = { ordinal: row.ordinal, action: 'retain', targetId: VNDB_LIFECYCLE_TARGET };
  expect(vndbReviewBody(saved)).toEqual(saved);
  row.match = { status: 'unmatched', candidates: [] };
  row.labels = ['Playing', 'Holiday', 'Holiday', 'Rain'];
  row.decision = { ...row.decision!, status: 'unsupported', action: 'retain', state: null };
  expect(labelSources(row)).toEqual(['Holiday', 'Rain']);
  const command = {
    kind: 'review' as const,
    key: VNDB_LIFECYCLE_UPLOAD,
    body: {
      rows: [{ ordinal: row.ordinal, reviewId: VNDB_LIFECYCLE_REVIEW }],
      mappings: [
        { source: 'Holiday', target: { labelId: VNDB_LIFECYCLE_TARGET, revision: 4 } },
        { source: 'Rain', target: { name: 'Rainy days' } },
      ],
    },
  };
  expect(labelCommand(command)).toEqual(command);
  command.body.mappings[0]!.source = 'Playing';
  expect(() => labelCommand(command)).toThrow();
  expect(labelSources({ ...row, decision: null })).toEqual([]);
});

test('the ninth assignment retries only its original item after lost acknowledgement and only reads after success', async () => {
  const body = { previewId: VNDB_LIFECYCLE_REVIEW, items: [8] };
  const command = labelCommand({ kind: 'apply', body });
  const first = await dispatchLabelReview(
    command,
    7,
    () => true,
    async () => {
      throw new TypeError('lost acknowledgement');
    },
  );
  expect(first?.retry).toEqual({ kind: 'apply', body });
  const sent: LabelCommand[] = [];
  const again = await dispatchLabelReview(
    first!.retry!,
    7,
    () => true,
    async (value) => {
      sent.push(value);
      if (value.kind === 'page') throw new TypeError('lost page');
      return { kind: 'saved', previewId: body.previewId };
    },
  );
  expect(sent).toEqual([command, { kind: 'page', after: 7 }]);
  expect(again?.retry).toBeNull();
  expect(again?.read.kind).toBe('unknown');
  expect(() => labelCommand({ kind: 'apply', body: { ...body, items: [8, 8] } })).toThrow();
});
