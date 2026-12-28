import { normalizeDocument, type DocumentNode } from '@rezics/document';
import type { MemoDetail } from '../../../knowledge/memo';
import { readMemoExport } from '../../../knowledge/memo-export';
import { templateBody } from '../../../knowledge/memo-template';

function report(
  day: number,
  station: string,
  fish: string,
  note: string,
  variant?: 'changed' | 'repeated' | 'hidden' | 'extra' | 'survey',
) {
  const labels =
    variant === 'survey'
      ? ['Station', 'Survey Day', 'Fish']
      : ['Station', variant === 'changed' ? 'Nests' : variant === 'repeated' ? 'Station' : 'Fish', 'Notes'];
  const body = templateBody(
    `2025-05-0${day} · 06:30`,
    labels.map((label) => ({ label, blank: true })),
  );
  const answers = [station, fish, note];
  const content = body.doc.content!.map((node, index): DocumentNode => {
    if (!index) return node;
    return {
      ...node,
      content: [
        node.content![0]!,
        {
          type: 'text',
          text: ' ' + answers[index - 1],
          ...(variant === 'hidden' && index === 3 ? { marks: [{ type: 'spoiler' }] } : {}),
        },
      ],
    };
  });
  if (variant === 'extra')
    content.push({
      type: 'paragraph',
      attrs: { id: crypto.randomUUID() },
      content: [{ type: 'text', text: 'Extra writing after the last field.' }],
    });
  return normalizeDocument({ ...body, doc: { ...body.doc, content } });
}

// Exercise the actual template structure and JSON producer without reading an account.
export async function riverSurveys() {
  const bodies = [
    report(1, 'North', '2', 'Gate: open'),
    report(1, 'South', '12', 'Tide rising'),
    report(2, 'South', '0', 'Low water'),
    report(3, 'North', '___', 'No reading'),
    report(4, 'North', 'about 4', 'Check counter'),
    report(1, 'North', '2', 'Gate: open'),
    report(4, 'North', '1', 'Above the bank', 'changed'),
    report(5, 'North', '8', 'Two station labels', 'repeated'),
    report(6, 'South', '3', 'Concealed station note', 'hidden'),
    report(7, 'South', '7', 'Last field', 'extra'),
  ];
  return exportReports(bodies);
}

export function correctedSurveys() {
  return exportReports([
    report(1, 'North', 'May 1', '1', 'survey'),
    report(1, 'North', 'May 1', '4', 'survey'),
    report(1, 'South', 'May 1', '0', 'survey'),
    report(2, 'East', 'May 2', '7', 'survey'),
    report(2, 'West', 'May 2', '9', 'survey'),
    report(2, 'West', 'May 2', '2', 'survey'),
    report(1, 'North', '___', '1', 'survey'),
    report(4, 'Bay', 'May 4', '4', 'survey'),
    report(4, 'South', 'May 4', 'about 3', 'survey'),
    report(5, 'South', 'May 5', '5', 'survey'),
  ]);
}

async function exportReports(bodies: ReturnType<typeof report>[]) {
  const memos = bodies.map((body, i): MemoDetail => ({
    memoId: crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
    versionId: crypto.randomUUID(),
    createdAt: `2025-06-12T13:0${i}:00.000Z`,
    savedAt: `2025-06-13T14:0${i}:00.000Z`,
    originalCapturedAt: i === 0 ? '2025-05-10T09:20:00.000Z' : null,
    tags: ['River'],
    pinned: false,
    links: [],
    body,
  }));
  const review = await readMemoExport(
    {
      can: () => true,
      current: () => true,
      async read(request) {
        const detail = request.kind === 'read' && memos.find((item) => item.memoId === request.memoId);
        return detail ? { state: 'detail', detail } : { state: 'missing' };
      },
    },
    memos.map((item) => ({ ...item, excerpt: '' })),
    () => true,
    () => {},
  );
  if (!review || !('files' in review) || !review.files.json) throw new Error('Missing river surveys');
  const { content, filename, mediaType } = review.files.json;
  return new File([content], filename, { type: mediaType });
}
