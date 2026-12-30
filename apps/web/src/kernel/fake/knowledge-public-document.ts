import { normalizeDocument, serializeDocument, type DocumentNode } from '@rezics/document';
import { referenceDefinition } from '../../knowledge/reference-model';
import {
  knowledgeCanonicalBytes,
  knowledgeDocumentId,
  knowledgePublicDto,
  knowledgeRevisionId,
  knowledgeSharedSubjectId,
  knowledgeSubjectId,
} from '../../stories/content/knowledge/knowledge-document-fixtures';
import type { FakeRoute } from '../fake-modules';

type PublicRead = { revisionId: string | null; authorized: boolean; status: 200 | 404 };
export const argumentBlock = 'printing-credit';
const firstReport = '0192f3a0-6c1e-7b2a-9d4e-000000000081';
const secondReport = '0192f3a0-6c1e-7b2a-9d4e-000000000082';
const reports = [
  { documentId: firstReport, revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000083', sha256: 'c'.repeat(64) },
  {
    documentId: secondReport,
    revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000084',
    sha256: 'd'.repeat(64),
    blockId: 'errata',
  },
];
export const paper = {
  documentId: '0192f3a0-6c1e-7b2a-9d4e-000000000191',
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000192',
  publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000193',
  sha256: 'e'.repeat(64),
};
export const correctedPaper = {
  ...paper,
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000194',
  publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000195',
  sha256: 'f'.repeat(64),
};
const companions = [
  ['Upper basin controls', 'The upper basin recorded 11% lower peak flow after restoration.'],
  ['Storm records at the delta', 'The summer series includes only two storms at the delta.'],
  ['Downstream flood peaks', 'Downstream gauges showed a 4% increase in peak flow.'],
] as const;
const basinPins = companions.map((_, i) => ({
  documentId: '0192f3a0-6c1e-7b2a-9d4e-00000000021' + i,
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-00000000022' + i,
  publicationId: '0192f3a0-6c1e-7b2a-9d4e-00000000023' + i,
  sha256: String(i + 1).repeat(64),
}));
export const basinReview = [basinPins[0]!, paper, basinPins[1]!, basinPins[2]!];
type ReportVisit = {
  reads: string[];
  withheld: boolean;
  restored: boolean;
  research?:
    | 'steady'
    | 'withdrawn'
    | 'interrupt'
    | 'paper'
    | 'offline'
    | 'withdrawCorrection'
    | 'stations'
    | 'basin'
    | 'lostOriginal'
    | 'changedCorrection'
    | 'lostAtAppend';
};
export const researchReports = reports.map((row, i) => ({
  ...row,
  publicationId: i ? '0192f3a0-6c1e-7b2a-9d4e-000000000086' : '0192f3a0-6c1e-7b2a-9d4e-000000000085',
}));
let active: { reads: PublicRead[]; withdrawn: boolean; reports?: ReportVisit } | undefined;

export function conflictingSourcesFixture(research?: ReportVisit['research']) {
  const visit: ReportVisit = { reads: [], withheld: false, restored: false, ...(research ? { research } : {}) };
  return { ...knowledgePublicDocumentFixture(false, visit), reports: visit.reads };
}

export function knowledgePublicDocumentFixture(withdrawn = false, reports?: ReportVisit) {
  const reads: PublicRead[] = [];
  const fixture = { reads, withdrawn, ...(reports ? { reports } : {}) };
  return {
    reads,
    prepare() {
      reads.length = 0;
      if (reports) {
        reports.reads.length = 0;
        reports.withheld = reports.restored = false;
      }
      active = fixture;
      return () => {
        if (active === fixture) active = undefined;
      };
    },
  };
}

export function paragraph(id: string, text: string): DocumentNode {
  return { type: 'paragraph', attrs: { id }, content: [{ type: 'text', text }] };
}

export function encoded(content: DocumentNode[]) {
  const body = normalizeDocument({ version: 'rezics-document-v1', profile: 'blocks', doc: { type: 'doc', content } });
  return btoa(serializeDocument(body));
}

function analysis(hidden: boolean) {
  const references = reports.map((report, index) => ({
    id: 'report-' + index,
    sourceBlockId: argumentBlock,
    role: 'cites',
    target: hidden && index === 1 ? null : { kind: 'revision', ...report },
  }));
  const canonicalBytes = encoded([
    paragraph('first-printing', 'The first printing credits Elin Park. The library records follow that title page.'),
    paragraph(
      argumentBlock,
      'The second printing credits Elin Park too, but its correction names Ana Bell as the translator.',
    ),
    ...references.map(({ id, target }) => ({
      type: 'extensionBlock',
      attrs: {
        id: 'component-' + id,
        definition: referenceDefinition,
        version: '1',
        payload: { referenceId: id },
        fallback: target ? 'Translation notes' : 'Unavailable reference',
      },
    })),
  ]);
  return { title: 'Who translated The Last Ferry?', references, canonicalBytes };
}

export async function publishedDocument({
  canonicalBytes = knowledgeCanonicalBytes(),
  ...details
}: { canonicalBytes?: string; [key: string]: unknown } = {}) {
  const bytes = Uint8Array.from(atob(canonicalBytes), (code) => code.charCodeAt(0));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return knowledgePublicDto({
    subjectIds: [knowledgeSubjectId, knowledgeSharedSubjectId],
    ...details,
    canonicalBytes,
    sha256,
  });
}

const headers = { 'cache-control': 'private, no-store' };

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/knowledge/documents/${knowledgeDocumentId}`,
    story: async ({ request }) => {
      const fixture = active;
      if (!fixture) return;
      const revisionId = new URL(request.url).searchParams.get('revisionId');
      const authorized = request.headers.has('authorization');
      const status =
        !fixture.withdrawn && !authorized && (revisionId === null || revisionId === knowledgeRevisionId) ? 200 : 404;
      fixture.reads.push({ revisionId, authorized, status });
      if (status === 404) return { status, code: 'not_found', headers };
      const visit = fixture.reports;
      if (!visit) return { status, ...(await publishedDocument()), headers };
      if (!revisionId && visit.reads.length > 1) return { status: 404, code: 'not_found', headers };
      const response = await publishedDocument(analysis(visit.withheld));
      if (visit.withheld) {
        visit.withheld = false;
        visit.restored = true;
      }
      return { status, ...response, headers };
    },
  },
  {
    method: 'GET',
    path: '/v1/knowledge/documents/' + paper.documentId,
    story: async ({ request }) => {
      const visit = active?.reports;
      if (!visit?.research) return;
      const requested = new URL(request.url).searchParams.get('revisionId');
      if (
        request.headers.has('authorization') ||
        (requested && ![paper.revisionId, correctedPaper.revisionId].includes(requested))
      )
        return { status: 404, code: 'not_found', headers };
      if (
        visit.research === 'lostAtAppend' &&
        requested === paper.revisionId &&
        visit.reads.filter((value) => value === requested).length >= 2
      )
        return { status: 404, code: 'not_found', headers };
      if (visit.research === 'withdrawCorrection') {
        // Withdraw only the paper. The neighboring translation reports keep their original addresses.
        if (!requested) visit.reads.push('check-paper');
        if (visit.reads.filter((read) => read === 'check-paper').length > 1)
          return { status: 404, code: 'not_found', headers };
      }
      if (
        visit.research === 'lostOriginal' &&
        requested === paper.revisionId &&
        visit.reads.includes(correctedPaper.revisionId)
      )
        return { status: 404, code: 'not_found', headers };
      const rolledBack = visit.research === 'changedCorrection' && !requested && visit.reads.includes('current');
      visit.reads.push(requested ?? 'current');
      if (!requested && visit.research === 'offline') return { status: 503, code: 'unavailable', headers };
      const corrected = !rolledBack && requested !== paper.revisionId;
      const selected = corrected ? correctedPaper : paper;
      const document = await publishedDocument({
        title: 'Do restored wetlands reduce summer flooding?',
        documentId: selected.documentId,
        revisionId: selected.revisionId,
        publicationId: selected.publicationId,
        sourceSha256: selected.sha256,
        publishedAt: corrected ? '2026-11-14T12:00:00.000Z' : '2026-10-20T12:00:00.000Z',
        canonicalBytes: encoded([
          paragraph('abstract', 'We compared peak flow at 42 monitoring stations before and after restoration.'),
          ...Array.from({ length: 42 }, (_, i) =>
            paragraph('station-' + i, 'Station ' + (i + 1) + ' recorded ' + (18 + (i % 6)) + ' storms.'),
          ),
          ...(visit.research === 'stations'
            ? ['upper', 'lower'].flatMap((site) => [
                { type: 'heading', attrs: { id: site, level: 2 }, content: [{ type: 'text', text: 'Calibration' }] },
                paragraph('gauge-' + site, 'We checked the ' + site + ' gauge after the storm.'),
                paragraph('record-' + site, 'The recorder stopped at midnight.'),
              ])
            : []),
          ...(corrected ? [] : [paragraph('model', 'The preliminary model includes all recorded storms.')]),
          paragraph(
            'result',
            corrected
              ? 'Correction. After removing duplicate readings, peak flow fell by 2%. The interval includes zero.'
              : 'Peak flow fell by 12%. The interval excludes zero.',
          ),
        ]),
      });
      return { status: 200, ...document, headers };
    },
  },
  ...basinPins.map(({ sha256, ...pin }, i): FakeRoute => ({
    method: 'GET',
    path: '/v1/knowledge/documents/' + pin.documentId,
    story: async ({ request }) => {
      const mode = active?.reports?.research;
      if (mode !== 'basin' && mode !== 'lostOriginal' && mode !== 'changedCorrection') return;
      const revision = new URL(request.url).searchParams.get('revisionId');
      if (request.headers.has('authorization') || (revision !== null && revision !== pin.revisionId))
        return { status: 404, code: 'not_found', headers };
      const [title, result] = companions[i]!;
      const document = await publishedDocument({
        ...pin,
        title,
        sourceSha256: sha256,
        canonicalBytes: encoded([paragraph('result', result)]),
      });
      return { status: 200, ...document, headers };
    },
  })),
  ...reports.map(({ documentId, revisionId, sha256 }, index): FakeRoute => ({
    method: 'GET',
    path: '/v1/knowledge/documents/' + documentId,
    story: async ({ request }) => {
      const visit = active?.reports;
      if (!visit) return;
      const requested = new URL(request.url).searchParams.get('revisionId');
      if (request.headers.has('authorization') || (requested !== revisionId && !(visit.research && requested === null)))
        return { status: 404, code: 'not_found', headers };
      if (index === 1 && !visit.research && !visit.restored && visit.reads.includes(documentId)) visit.withheld = true;
      if (
        visit.research === 'interrupt' &&
        index === 1 &&
        !requested &&
        visit.reads.filter((x) => x === documentId).length === 1
      )
        return { status: 503, code: 'unavailable', headers };
      visit.reads.push(requested ? documentId : 'current');
      if (index === 1 && (visit.withheld || visit.research === 'withdrawn'))
        return { status: 404, code: 'not_found', headers };
      if (index === 1 && visit.research === 'interrupt' && visit.reads.filter((x) => x === documentId).length === 2)
        return { status: 503, code: 'unavailable', headers };
      const document = await publishedDocument({
        title: 'Translation notes',
        documentId,
        revisionId,
        publicationId:
          visit.restored && index === 1
            ? '0192f3a0-6c1e-7b2a-9d4e-000000000087'
            : researchReports[index]!.publicationId,
        sourceSha256: sha256,
        canonicalBytes: encoded(
          index
            ? [
                paragraph('imprint', 'Second printing, September 1932.'),
                paragraph('errata', 'Correction. Ana Bell translated the second printing. Elin Park edited it.'),
              ]
            : [paragraph('catalogue', 'Elin Park translated both printings, according to the library index.')],
        ),
      });
      return { status: 200, ...document, headers };
    },
  })),
];
