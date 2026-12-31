import type { ViewerActionResource, ViewerActionResources } from '../access/viewer-actions.ts';
import { prepareReadDecisions } from './access-port.ts';
import { prepareThreadReadDecisions, type ThreadReadDecisions } from './interactive-audience.ts';
import type { AccessClient, ReadDecisions } from '../request/access.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import type { AuthoritativeTime } from '../command/command.ts';
import { discussionActionWindow } from './reads.ts';
import { manuscriptActionCandidates } from './manuscript-authority.ts';
import sources from './viewer-actions.sql';
import containers from './viewer-actions-containers.sql';
import editions from './viewer-actions-edition.sql';

// Native chain() admits the selected post and at most 32 reply ancestors.
// Each of 100 references has one thread and at most one Realm, creator and subject.
export const CONTENT_VIEWER_REFERENCE_LIMIT = 100;
export const CONTENT_VIEWER_CHAIN_LIMIT = 33;
export const CONTENT_VIEWER_POST_LIMIT = CONTENT_VIEWER_REFERENCE_LIMIT * CONTENT_VIEWER_CHAIN_LIMIT;
export const CONTENT_VIEWER_POST_PAGES = CONTENT_VIEWER_POST_LIMIT / CONTENT_VIEWER_REFERENCE_LIMIT;
// Access's documented preparation <=6 statements and each formula page <=2.
// One source, container and edition-evidence statement. Subjects may all have
// different released types, requiring at most 100 homogeneous formula pages.
export const CONTENT_VIEWER_SUBJECT_PAGES = CONTENT_VIEWER_REFERENCE_LIMIT;
export const CONTENT_VIEWER_FORMULA_PAGES = CONTENT_VIEWER_POST_PAGES + 4 + CONTENT_VIEWER_SUBJECT_PAGES;
// One optional pilot gate formula, Global partition and direct grants for actor and principal.
export const CONTENT_VIEWER_STATEMENT_LIMIT = 6 + 3 + 2 * CONTENT_VIEWER_FORMULA_PAGES + 5;

type Kind = 'thread' | 'post' | 'edition';
type Source = {
  id: string;
  publication_place_id: string;
  thread_id: string;
  thread_visibility: string;
  interactive_pilot: boolean;
  creator_id: string | null;
  subject_id: string | null;
  state: string | null;
  unrestricted?: boolean | null;
  posts: { id: string; public: boolean; selected: boolean }[];
};
type Container = {
  id: string;
  realm_id: string | null;
  realm_public: boolean | null;
  unbanned: boolean;
};
type Evidence = { id: string; type: string; public: boolean };
const unique = (ids: readonly string[]) => [...new Set(ids)];
const routes = (ids: readonly string[]) => ids.map((id) => routeOf(id)!);

/** Evaluate captured native rows through the existing formula, in finite pages.
 * No resource-role, author, staff or membership inference supplies permission.
 */
async function allowed(
  decisions: ReadDecisions,
  client: AccessClient,
  time: AuthoritativeTime,
  action: string,
  type: string,
  evidence: readonly Pick<Evidence, 'id' | 'public'>[],
): Promise<Set<string>> {
  const floors = new Map(evidence.map((row) => [row.id, row.public]));
  const ids = [...floors.keys()];
  const result = new Set<string>();
  for (let start = 0; start < ids.length; start += CONTENT_VIEWER_REFERENCE_LIMIT) {
    const page = ids.slice(start, start + CONTENT_VIEWER_REFERENCE_LIMIT);
    const answers = await decisions.decide(
      client,
      {
        action,
        resourceType: type,
        ids: page,
        eligibility: async () => Object.fromEntries(page.map((id) => [id, floors.get(id) === true])),
      },
      time,
    );
    for (const id of page) if (answers[id]?.allowed) result.add(id);
  }
  return result;
}

type Preparation = Parameters<NonNullable<ViewerActionResource['prepare']>>[0];
type Discussion = {
  threadId: string;
  posts: readonly { id: string; sourceRevisionId?: string }[];
  preparation?: { input: Preparation; decisions: ThreadReadDecisions };
  result?: {
    client: AccessClient;
    time: AuthoritativeTime;
    at: string;
    decisions: ReadDecisions;
    posts: Record<string, boolean>;
  };
};

function resource(kind: Kind, discussion?: Discussion): ViewerActionResource {
  const readAction = `${kind}:read`;
  return {
    readAction,
    async read() {
      throw new Error('Content viewer actions require native preparation');
    },
    async prepare(input) {
      const { pool, access, actor, deadline, ids } = input;
      const page =
        discussion &&
        actor.kind === 'account' &&
        actor.requestedBy === null &&
        (kind === 'thread'
          ? ids.length === 1 && ids[0] === discussion.threadId
          : ids.length === discussion.posts.length && ids.every((id, i) => discussion.posts[i]!.id === id))
          ? discussion
          : undefined;
      const previous = kind === 'post' && page?.preparation;
      // A single native action invocation prepares the identical formula set
      // before checkout. Only its two exact owners may share that preparation.
      const decisions =
        previous &&
        previous.input.pool === pool &&
        previous.input.access === access &&
        previous.input.actor === actor &&
        previous.input.deadline === deadline
          ? previous.decisions
          : await prepareThreadReadDecisions(access, {
              actor,
              actions: new Set(['thread:read', 'post:read', 'realm:read', 'subject:read']),
              context: { pool, deadline },
            });
      if (page && kind === 'thread') page.preparation = { input, decisions };
      return {
        readAction,
        async read(client, ids, at, time, work) {
          if (!time) throw new Error('Content viewer actions require the shared read time');
          if (ids.length > CONTENT_VIEWER_REFERENCE_LIMIT) throw new RangeError('Too many Content references');
          const current =
            !work && page && ids.length === input.ids.length && ids.every((id, i) => input.ids[i] === id)
              ? page
              : undefined;
          if (current && kind === 'post') {
            const saved = current.result;
            delete current.result;
            if (
              saved &&
              saved.client === client &&
              saved.time === time &&
              saved.at === at &&
              saved.decisions === decisions
            )
              return saved.posts;
          }
          const window =
            current && kind === 'thread'
              ? await discussionActionWindow(client, current.threadId, current.posts)
              : undefined;
          const candidates: Source[] =
            window ??
            (
              await client.query<Source>(
                sources.sql,
                nativeQueryValues(sources, {
                  keys: ids.map((id) => ({ route: routeOf(id)!, id })),
                  global_id: GLOBAL_CONTEXT,
                  kind,
                  max_posts: CONTENT_VIEWER_CHAIN_LIMIT,
                  actor_id: actor.kind === 'account' ? actor.accountId : null,
                }),
              )
            ).rows;
          const rows =
            candidates.some((row) => row.interactive_pilot) &&
            (kind === 'edition' || !(await decisions.allowsPilot(client, actor)))
              ? candidates.filter((row) => !row.interactive_pilot)
              : candidates;
          if (window && !rows.length) return {};
          const containerKeys = (window ? [window[0]!] : rows).map(({ id, publication_place_id: place }) => ({
            id,
            place_route: routeOf(place)!,
            place_id: place,
          }));
          const accounts =
            actor.kind === 'account'
              ? unique([
                  actor.accountId,
                  ...(actor.requestedBy?.split(':')[3] ? [actor.requestedBy.split(':')[3]!] : []),
                ])
              : [];
          const containerInput = { keys: JSON.stringify(containerKeys), accounts, at, global_id: GLOBAL_CONTEXT };
          const parents = (
            await client.query<Container>(
              containers.sql,
              containers.params.map((name) => containerInput[name as keyof typeof containerInput]),
            )
          ).rows;
          const liveParents = parents.filter((row) => row.unbanned);
          const realms = await allowed(
            decisions,
            client,
            time,
            'realm:read',
            'community.realm',
            liveParents.flatMap((row) =>
              row.realm_id ? [{ id: row.realm_id, public: row.realm_public === true }] : [],
            ),
          );
          const readableParents = liveParents.filter((row) => !row.realm_id || realms.has(row.realm_id));
          const parentMap = new Map(readableParents.map((row) => [row.id, row]));
          const threadAccess = await allowed(
            decisions,
            client,
            time,
            'thread:read',
            'content.thread',
            rows.map((row) => ({ id: row.thread_id, public: row.thread_visibility === 'published' })),
          );
          const postAccess = await allowed(
            decisions,
            client,
            time,
            'post:read',
            'content.post',
            rows.flatMap((row) => row.posts.filter((post) => !(row.state === 'published' && post.selected))),
          );
          let editionEvidence: Evidence[] = [];

          const subjects = new Set<string>();
          if (kind === 'edition') {
            const subjectIds = unique(rows.flatMap((row) => (row.subject_id ? [row.subject_id] : [])));
            const creators = unique(rows.flatMap((row) => (row.creator_id ? [row.creator_id] : [])));
            const params = {
              subjects: subjectIds,
              subject_routes: routes(subjectIds),
              creators,
              creator_routes: routes(creators),
            };
            editionEvidence = (
              await client.query<Evidence>(
                editions.sql,
                editions.params.map((name) => params[name as keyof typeof params]),
              )
            ).rows;
            for (const type of new Set(editionEvidence.filter((row) => row.public).map((row) => row.type))) {
              const permitted = await allowed(
                decisions,
                client,
                time,
                'subject:read',
                type,
                editionEvidence.filter((row) => row.public && row.type === type),
              );
              for (const id of permitted) subjects.add(id);
            }
          }
          const creators = new Set(editionEvidence.filter((row) => !row.public).map((row) => row.id));
          const permitted: Record<string, boolean> = Object.fromEntries(
            rows.flatMap((row) => {
              const parent = parentMap.get(window ? row.thread_id : row.id);
              if (
                !parent ||
                (parent.realm_id ?? GLOBAL_CONTEXT) !== row.publication_place_id ||
                !threadAccess.has(row.thread_id) ||
                row.posts.some((post) => !(row.state === 'published' && post.selected) && !postAccess.has(post.id))
              )
                return [];
              if (kind === 'edition' && (!creators.has(row.creator_id!) || !subjects.has(row.subject_id!))) return [];
              // This actor already passed the live Realm read and ban checks at T.
              // The full discussion window reopens unrestricted heads itself.
              const protectedReader =
                actor.kind === 'account' &&
                parent.realm_public === false &&
                (window !== undefined || row.unrestricted === true);
              const floor =
                kind !== 'edition' &&
                (!parent.realm_id || parent.realm_public === true || protectedReader) &&
                row.thread_visibility === 'published' &&
                row.posts.every((post) => post.public);
              return [[row.id, floor]];
            }),
          );
          if (window && current) {
            const { [current.threadId]: thread, ...posts } = permitted;
            current.result = { client, time, at, decisions, posts };
            return thread === undefined ? {} : { [current.threadId]: thread };
          }
          return permitted;
        },
      };
    },
  };
}

// Private editing advice has no public floor. The endpoint checks read and
// each mounted operation against the same source snapshot and authoritative time.
const manuscript: ViewerActionResource = {
  readAction: 'manuscript:read',
  async read() {
    throw new Error('Manuscript viewer actions require native preparation');
  },
  async prepare({ pool, access, actor, deadline }) {
    const action = 'manuscript:revise';
    const decisions = await prepareReadDecisions(access, {
      actor,
      actions: new Set([action]),
      context: { pool, deadline },
    });
    return {
      readAction: 'manuscript:read',
      async read(client, ids, _at, time) {
        if (!time) throw new Error('Manuscript viewer actions require the shared read time');
        const candidates = await manuscriptActionCandidates(client, actor, ids);
        const owners = await allowed(
          decisions,
          client,
          time,
          action,
          'content.manuscript',
          candidates.map((id) => ({ id, public: false })),
        );
        return Object.fromEntries([...owners].map((id) => [id, false]));
      },
    };
  },
};

export const contentViewerActionResources: ViewerActionResources = new Map<string, ViewerActionResource>([
  ...(['thread', 'post', 'edition'] as const).map((kind) => [`content.${kind}`, resource(kind)] as const),
  ['content.manuscript', manuscript],
]);

/** One call of readViewerActions owns this map. Keep custom resource owners intact. */
export function discussionActionResources(
  resources: ViewerActionResources,
  threadId: string,
  posts: Discussion['posts'],
): ViewerActionResources {
  const owners = new Map(resources);
  const discussion: Discussion = { threadId, posts };
  for (const kind of ['thread', 'post'] as const) {
    const name = 'content.' + kind;
    if (resources.get(name) !== contentViewerActionResources.get(name)) return resources;
    owners.set(name, resource(kind, discussion));
  }
  return owners;
}
