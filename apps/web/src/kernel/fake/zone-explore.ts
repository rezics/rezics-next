import { planReads, platformRegistry, UI_LOCALES } from '@rezics/composition';
import type { ZonePublic } from '../../zones/appearance';
import { exploreZoneConfiguration } from '../../zones/examples/explore';
import { receiveZonePage } from '../../zones/receive';
import type { KernelRecording } from '../fake';
import { answerFakeRoute } from '../fake-modules';
import { reviewBooks, reviewSummary } from '../fixtures/collection-showcase';

export const exploreZonePreviewId = '0193c901-0000-7000-8000-000000000001';
export const exploreZonePreviewPath = '/zones/' + exploreZonePreviewId;
const configuration = exploreZoneConfiguration();
const zone: ZonePublic = {
  id: exploreZonePreviewId,
  revision: '1',
  labels: configuration.labels,
  primaryLanguage: configuration.primaryLanguage ?? null,
  visibility: 'public',
  appearance: {},
  navigation: configuration.pages.map(({ route }) => ({ route })),
};
const staleCursor = { status: 409, code: 'stale_cursor' };

/** Use the same catalogue identities, language fallback and local artwork as the Books page story. */
function bookWindow(route: string, locale: string, limit: number, cursor: string | null) {
  const rows = reviewBooks.map((book) => {
    const summary = reviewSummary(book, locale);
    return { id: book.id, type: book.type, labels: { [summary.label.language]: summary.label.value }, summary };
  });
  rows.sort((a, b) => {
    if (route !== 'subjects') {
      const byName = a.summary.label.value.localeCompare(b.summary.label.value, locale);
      if (byName) return byName;
    }
    return a.id.localeCompare(b.id);
  });
  const token = (id: string) => `explore-${route || 'home'}-${locale}-${limit}-${id}`;
  const start = cursor === null ? 0 : rows.findIndex((row, i) => i > 0 && i % limit === 0 && token(row.id) === cursor);
  if (start < 0) return;
  const following = rows[start + limit];
  return { subjects: rows.slice(start, start + limit), next: following ? token(following.id) : null };
}

/** Only the Storybook/development fake transport binds this ID. An installed Zone has its own native ID. */
export function readExploreZonePreview(
  route: string,
  language: unknown,
  cursor: string | null,
): KernelRecording | undefined {
  const selected = configuration.pages.find((page) => page.route === route);
  if (!selected) return;
  const locale = UI_LOCALES.find((value) => value === language) ?? 'en';
  const plan = planReads(platformRegistry, selected.document, { subject: null });
  const key = plan.nodes.books;
  const read = key ? plan.reads[key] : undefined;
  const reads: Record<string, { status: number; body: unknown }> = {};
  if (key && read?.kind === 'search') {
    const body = bookWindow(route, locale, read.body.limit, cursor);
    if (!body) return staleCursor;
    reads[key] = { status: 200, body };
  }
  return {
    status: 200,
    profile: 'sha256:explore-zone-preview',
    document: selected.document,
    template: { scope: 'route', key: route },
    reads,
    zone,
  };
}

export function exploreZoneSubjects(query: URLSearchParams): KernelRecording {
  const limit = Number(query.get('limit') ?? 20);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) return { status: 400, code: 'invalid_request' };
  const body = bookWindow('subjects', 'en', limit, query.get('cursor'));
  return body ? { status: 200, ...body } : staleCursor;
}

/** The catalogue owns the Subject document. Only its eight seeded books belong to this preview. */
export async function exploreBookPage(request: Request, subject: unknown) {
  if (!reviewBooks.some((book) => book.id === subject)) return;
  return answerFakeRoute('story', request);
}

export async function exploreZoneBook(request: Request, body: unknown, subject: string) {
  const catalogueRequest = new Request(new URL('/v1/pages:read', request.url), {
    method: 'POST',
    headers: request.headers,
    body: JSON.stringify(body),
  });
  const recorded = await exploreBookPage(catalogueRequest, subject);
  if (recorded?.status !== 200 || recorded.subject !== subject) return;
  const page = receiveZonePage({ ...recorded, zone });
  return page && { status: 200, ...page };
}
