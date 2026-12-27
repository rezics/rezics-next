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
type ReportVisit = {
  reads: string[];
  withheld: boolean;
  restored: boolean;
  research?: 'steady' | 'withdrawn' | 'interrupt';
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

function paragraph(id: string, text: string): DocumentNode {
  return { type: 'paragraph', attrs: { id }, content: [{ type: 'text', text }] };
}

function encoded(content: DocumentNode[]) {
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

async function publishedDocument({
  canonicalBytes = knowledgeCanonicalBytes(),
  ...details
}: { canonicalBytes?: string; [key: string]: unknown } = {}) {
  const bytes = Uint8Array.from(atob(canonicalBytes), (code) => code.charCodeAt(0));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return knowledgePublicDto({
    ...details,
    canonicalBytes,
    sha256,
    subjectIds: [knowledgeSubjectId, knowledgeSharedSubjectId],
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
  ...reports.map(({ documentId, revisionId, sha256 }, index): FakeRoute => ({
    method: 'GET',
    path: '/v1/knowledge/documents/' + documentId,
    story: async ({ request }) => {
      const visit = active?.reports;
      if (!visit) return;
      const requested = new URL(request.url).searchParams.get('revisionId');
      if (request.headers.has('authorization') || requested !== revisionId)
        return { status: 404, code: 'not_found', headers };
      if (index === 1 && !visit.research && !visit.restored && visit.reads.includes(documentId)) visit.withheld = true;
      visit.reads.push(documentId);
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
