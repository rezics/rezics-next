import { dependencyUnavailable, problem, problemResponse } from '../media/kernel.ts';
import { isPlatformClosedError } from '../kernel/platform-closed';
import type { SessionEnv } from '../session/client';
import { conditionTypeExtends } from './condition-targets';
import { parseSearchResourceScope } from './advanced-scope';
import { suggestSubjects } from './subject-suggestions';
import { withPickerTargets, suggestionParameters } from './suggestion-query';

const subjectIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ConditionEntityLabelRead =
  | Readonly<{
      state: 'ready';
      id: string;
      labels: Record<string, string>;
      type: string;
      typeLabels: Record<string, string>;
    }>
  | Readonly<{ state: 'withheld'; id: string }>;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function invalidEntityRead(): never {
  throw problem(400, 'invalid_request', 'Invalid condition entity read');
}

function admittedConditionTargets(filter: string): string[] {
  let document: unknown;
  try {
    document = JSON.parse(filter);
  } catch {
    return invalidEntityRead();
  }
  const clauses =
    record(document) && Object.keys(document).length === 1 && Array.isArray(document.and) ? document.and : [document];
  const typeClauses = clauses.filter((clause) => record(clause) && Object.hasOwn(clause, 'type'));
  if (typeClauses.length !== 1) return invalidEntityRead();
  const typeClause = typeClauses[0]!;
  if (
    !record(typeClause) ||
    Object.keys(typeClause).length !== 1 ||
    !record(typeClause.type) ||
    Object.keys(typeClause.type).length !== 1 ||
    !Array.isArray(typeClause.type.in) ||
    typeClause.type.in.length < 1 ||
    typeClause.type.in.length > 64 ||
    typeClause.type.in.some((target) => typeof target !== 'string' || target.length === 0 || target.length > 256)
  )
    return invalidEntityRead();
  const parsedScope = parseSearchResourceScope(filter);
  if (parsedScope.invalidInput) return invalidEntityRead();
  const extras = clauses.filter((clause) => clause !== typeClause);
  if (extras.length !== (parsedScope.scope ? 1 : 0)) return invalidEntityRead();
  if (parsedScope.scope) {
    const extra = extras[0];
    if (
      !record(extra) ||
      Object.keys(extra).length !== 1 ||
      !record(extra[parsedScope.scope.kind]) ||
      Object.keys(extra[parsedScope.scope.kind] as Record<string, unknown>).length !== 1 ||
      (extra[parsedScope.scope.kind] as Record<string, unknown>).id !== parsedScope.scope.id
    )
      return invalidEntityRead();
  }
  return typeClause.type.in as string[];
}

/** Read one admitted identity through the existing public subject.get operation; never substitute a name match. */
export async function readConditionEntityLabel(id: string, request: Request): Promise<ConditionEntityLabelRead> {
  if (!subjectIdPattern.test(id)) return invalidEntityRead();
  request.signal.throwIfAborted();
  const searchParams = new URL(request.url).searchParams;
  const filters = searchParams.getAll('filter');
  const releases = searchParams.getAll('release');
  if (filters.length !== 1 || releases.length !== 1) return invalidEntityRead();
  const targets = admittedConditionTargets(filters[0]!);
  const { kernelClient, requestLocale } = await import('../kernel/client.ts');
  const { readRelease } = await import('../subject/definitions.ts');
  const { viewerCredential } = await import('../session/request.ts');
  const locale = searchParams.get('locale') ?? requestLocale(request) ?? 'en';
  const release = await readRelease().catch(() => undefined);
  request.signal.throwIfAborted();
  if (!release) throw dependencyUnavailable();
  const expectedRelease = releases[0]!;
  if (release.digest !== expectedRelease) throw problem(409, 'search_restart_required', 'Search definitions changed');
  if (targets.some((target) => !Object.hasOwn(release.types, target)))
    throw problem(409, 'search_restart_required', 'Search definitions changed');

  request.signal.throwIfAborted();
  const credential = viewerCredential(request);
  const result = await kernelClient(locale)
    .subjects({ id })
    .get({
      query: { language: locale },
      headers: credential ? { authorization: credential } : {},
      fetch: { signal: request.signal, redirect: 'manual' },
    });
  request.signal.throwIfAborted();
  if (result.status === 404 || result.status === 308) return { state: 'withheld', id };
  if (result.error || result.status !== 200) {
    const body = result.error?.value as { code?: unknown } | undefined;
    const failure = problem(
      result.status,
      typeof body?.code === 'string' ? body.code : 'dependency_unavailable',
      'Subject label unavailable',
    );
    const retryAfter = new Headers(result.headers).get('retry-after');
    if (retryAfter !== null) throw Object.assign(failure, { headers: { 'retry-after': retryAfter } });
    throw failure;
  }
  const subject = result.data?.subject;
  if (!subject || subject.id.toLowerCase() !== id.toLowerCase()) return { state: 'withheld', id };
  if (!Object.hasOwn(release.types, subject.type))
    throw problem(409, 'search_restart_required', 'Search definitions changed');
  if (!targets.some((target) => conditionTypeExtends(release.types, subject.type, target)))
    return { state: 'withheld', id };
  return {
    state: 'ready',
    id,
    labels: subject.labels,
    type: subject.type,
    typeLabels: release.types[subject.type]?.labels ?? {},
  };
}

/** The shell and subject pickers share the ordinary, private no-store BFF route. */
export async function suggestionResponse(
  request: Request,
  env: Partial<SessionEnv>,
  read = suggestSubjects,
  readEntity = readConditionEntityLabel,
): Promise<Response> {
  const privateNoStore = (response: Response) => {
    const headers = new Headers(response.headers);
    headers.set('cache-control', 'private, no-store');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
  if (request.method !== 'GET') return privateNoStore(new Response(null, { status: 405, headers: { allow: 'GET' } }));
  try {
    const { prepareSession, viewerCredential } = await import('../session/request.ts');
    const { carriesSession } = await import('../session/csrf.ts');
    const stale = await prepareSession(request, env);
    if (stale) throw problem(401, 'invalid_credentials', 'Sign in again');
    if (carriesSession(request) && !viewerCredential(request))
      throw problem(503, 'dependency_unavailable', 'Session unavailable');
    const searchParams = new URL(request.url).searchParams;
    const conceptIds = searchParams.getAll('concept');
    const entityIds = searchParams.getAll('id');
    if (searchParams.has('match') || searchParams.has('page') || searchParams.has('cursor')) {
      const id = searchParams.get('match');
      const cursor = searchParams.get('cursor');
      if (
        conceptIds.length ||
        entityIds.length ||
        searchParams.has('limit') ||
        ['q', 'match', 'page', 'cursor', 'locale'].some((key) => searchParams.getAll(key).length > 1) ||
        (id !== null
          ? !subjectIdPattern.test(id) || searchParams.has('q') || searchParams.has('page') || cursor !== null
          : searchParams.get('page') !== '1' || !searchParams.get('q')?.trim())
      )
        return invalidEntityRead();
      const { kernelClient, requestLocale } = await import('../kernel/client.ts');
      const { readRelease } = await import('../subject/definitions.ts');
      const locale = searchParams.get('locale') ?? requestLocale(request) ?? 'en';
      const current = searchParams.get('picker') === 'relation' ? await readRelease() : undefined;
      const { parameters, targets } = suggestionParameters(
        id ?? searchParams.get('q')!,
        searchParams,
        locale,
        current?.types,
      );
      const release = current ? () => Promise.resolve(current) : readRelease;
      const client = kernelClient(locale, viewerCredential(request) ?? undefined);
      const signal = request.signal;
      const page =
        id !== null
          ? await (
              await import('../subject/picker-point')
            ).readPickerPoint(client, parameters, { locale, signal, id: id.toLowerCase() }, release)
          : await (
              await import('./picker-reads')
            ).readPickerMatches(client, parameters, { signal, cursor: cursor ?? undefined }, release);
      return privateNoStore(Response.json(withPickerTargets(page, targets)));
    }
    if (searchParams.has('picker') && (conceptIds.length || entityIds.length))
      throw problem(400, 'invalid_request', 'Use a picker only for suggestions');
    if (conceptIds.length) {
      if (
        conceptIds.length !== 1 ||
        entityIds.length > 0 ||
        searchParams.has('q') ||
        searchParams.has('filter') ||
        searchParams.has('release')
      )
        throw problem(400, 'invalid_request', 'Use one Concept read without a scoped filter');
      const digests = searchParams.getAll('digest');
      if (digests.length !== 1 || !digests[0]) throw problem(400, 'invalid_request', 'Use one definitions release');
      const { readConditionConcept } = await import('./condition-concept-read');
      return Response.json(await readConditionConcept(request, conceptIds[0]!, digests[0]), {
        headers: { 'cache-control': 'private, no-store' },
      });
    }
    if (entityIds.length) {
      if (entityIds.length !== 1 || searchParams.has('q'))
        throw problem(400, 'invalid_request', 'Use one suggestion or entity read');
      return Response.json(await readEntity(entityIds[0]!, request), {
        headers: { 'cache-control': 'private, no-store' },
      });
    }
    const query = searchParams.get('q') ?? '';
    return Response.json(await read(query, request), { headers: { 'cache-control': 'private, no-store' } });
  } catch (error) {
    if (isPlatformClosedError(error))
      return privateNoStore(problemResponse(problem(403, 'platform_closed', 'Not open yet')));
    return privateNoStore(problemResponse(error));
  }
}
