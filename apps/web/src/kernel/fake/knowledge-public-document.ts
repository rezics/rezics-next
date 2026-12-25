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
let active: { reads: PublicRead[]; withdrawn: boolean } | undefined;

export function knowledgePublicDocumentFixture(withdrawn = false) {
  const reads: PublicRead[] = [];
  const fixture = { reads, withdrawn };
  return {
    reads,
    prepare() {
      reads.length = 0;
      active = fixture;
      return () => {
        if (active === fixture) active = undefined;
      };
    },
  };
}

async function publishedDocument() {
  const canonicalBytes = knowledgeCanonicalBytes();
  const bytes = Uint8Array.from(atob(canonicalBytes), (code) => code.charCodeAt(0));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return knowledgePublicDto({ canonicalBytes, sha256, subjectIds: [knowledgeSubjectId, knowledgeSharedSubjectId] });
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
      return { status, ...(await publishedDocument()), headers };
    },
  },
];
