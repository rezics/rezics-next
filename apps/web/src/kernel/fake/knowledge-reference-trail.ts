import { referenceDefinition } from '../../knowledge/reference-model';
import type { FakeRoute } from '../fake-modules';
import { encoded, paragraph, publishedDocument } from './knowledge-public-document';

function pin(n: number, blockId: string, version = n) {
  const id = (suffix: number) => '0192f3a0-6c1e-7b2a-9d4e-000000000' + suffix;
  return {
    documentId: id(300 + n),
    revisionId: id(400 + version),
    publicationId: id(500 + version),
    sha256: version.toString(16).padStart(64, '0'),
    blockId,
  };
}

export const plans = [pin(1, 'benefits'), pin(2, 'risk')];
const synthesis = pin(3, 'estimate');
const original = pin(4, 'result');
const correction = pin(4, 'result', 5);
const stations = Array.from({ length: 5 }, (_, i) => pin(6, 'station-' + (i + 1)));
type Pin = ReturnType<typeof pin>;
type Edge = { link: Pin | null; label: string; role?: string };
type Mode = 'open' | 'interrupted' | 'withdrawn' | 'lost-link';
let visit: { mode: Mode; reviewReads: number; attempted: boolean } | undefined;

export function trailFixture(mode: Mode) {
  return () => {
    const active = { mode, reviewReads: 0, attempted: false };
    visit = active;
    return () => {
      if (visit === active) visit = undefined;
    };
  };
}

function paper(address: Pin, title: string, text: string, edges: Edge[] = []) {
  const { documentId, revisionId, publicationId, sha256, blockId } = address;
  const references = edges.map(({ link, role }, i) => ({
    id: 'source-' + i,
    role: role ?? 'cites',
    sourceBlockId: blockId,
    target: link && {
      kind: 'revision',
      documentId: link.documentId,
      revisionId: link.revisionId,
      sha256: link.sha256,
      blockId: link.blockId,
    },
  }));
  return publishedDocument({
    documentId,
    revisionId,
    publicationId,
    sourceSha256: sha256,
    title,
    references,
    publishedAt: address === correction ? '2026-11-14T12:00:00.000Z' : '2026-10-20T12:00:00.000Z',
    canonicalBytes: encoded([
      paragraph(blockId, text),
      ...(address === stations[0]
        ? stations
            .slice(1)
            .map(({ blockId }, i) => paragraph(blockId, 'Station ' + (i + 2) + ' recorded ' + (19 + i) + ' storms.'))
        : []),
      ...references.map(({ id }, i) => ({
        type: 'extensionBlock',
        attrs: {
          id: 'label-' + i,
          definition: referenceDefinition,
          version: '1',
          payload: { referenceId: id },
          fallback: edges[i]!.link ? edges[i]!.label : 'Unavailable reference',
        },
      })),
    ]),
  });
}

const study = 'Wetland restoration and peak flow';
const all = [...plans, synthesis, original, correction, stations[0]!];
const headers = { 'cache-control': 'private, no-store' };
export const routes: FakeRoute[] = [...new Set(all.map((row) => row.documentId))].map((documentId) => ({
  method: 'GET',
  path: '/v1/knowledge/documents/' + documentId,
  story: async ({ request }) => {
    if (!visit) return;
    const revision = new URL(request.url).searchParams.get('revisionId');
    const selected = all.findLast((row) => row.documentId === documentId && (!revision || row.revisionId === revision));
    const missing = { status: 404, code: 'not_found', headers };
    if (!selected || request.headers.has('authorization')) return missing;
    if (selected === original && (visit.mode === 'withdrawn' || visit.mode === 'interrupted') && !visit.attempted) {
      visit.attempted = true;
      return visit.mode === 'withdrawn' ? missing : { status: 503, code: 'unavailable', headers };
    }
    const hidden = visit.mode === 'withdrawn' && visit.attempted;
    if (selected === original && hidden) return missing;
    // The regional review is first read, compared, then checked once more on addition.
    if (selected === synthesis) visit.reviewReads++;
    const lost = visit.mode === 'lost-link' && visit.reviewReads >= 3;
    const shared = { link: synthesis, label: 'Regional evidence review' };
    const document =
      selected === plans[0]
        ? paper(selected, 'River basin plan', 'Restoring wetlands should cut summer peak flow by 12%.', [
            shared,
            { link: null, label: '' },
          ])
        : selected === plans[1]
          ? paper(selected, 'Flood risk assessment', 'The review reports a smaller effect after the correction.', [
              ...stations.map((link) => ({ link, label: 'Monitoring records', role: 'uses' })),
              shared,
            ])
          : selected === synthesis
            ? paper(
                selected,
                shared.label,
                'The original estimate was revised after duplicate readings were removed.',
                [
                  { link: hidden || lost ? null : original, label: study },
                  { link: correction, label: study },
                ],
              )
            : selected === stations[0]
              ? paper(selected, 'Monitoring records', 'Station 1 recorded 18 storms.')
              : paper(
                  selected,
                  study,
                  selected === original
                    ? 'Peak flow fell by 12%. The interval excludes zero.'
                    : 'Correction. Peak flow fell by 2%. The interval includes zero.',
                );
    return { status: 200, ...(await document), headers };
  },
}));
