import { collectionProfile, COLLECTION_TYPE } from '@rezics/definitions';
import type { Pool } from 'pg';
import type { AuthoritativeTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, type Access, type AccessClient, type Actor } from '../request/access.ts';
import { partitionOf } from '../route/route.ts';
import { globalContextAnchor } from './context.ts';
import { activeGlobalRelease } from './definition-release-read.ts';
import { subjectReadEligibility } from './eligibility.ts';
import { readItemTypes, readSubjectPageStates } from './public-subject-facts.ts';

async function globalRelease({ pool, deadline }: { pool: Pool; deadline: number }) {
  const definitions = await activeGlobalRelease(pool, false, deadline);
  if (!definitions) throw new ProblemError('dependency_unavailable');
  return definitions.global.release;
}

/** Global editors can select a public catalogue list. Curator-owned Subjects keep their native writer. */
export const catalogueDesignation = {
  get anchor() {
    return globalContextAnchor;
  },
  async curatedCapabilities(deps: { pool: Pool; deadline: number }) {
    const profile = collectionProfile(await globalRelease(deps), COLLECTION_TYPE);
    if (!profile) throw new ProblemError('not_found');
    return profile.capabilities;
  },
  async prepare(
    deps: { pool: Pool; access: Access; deadline: number },
    actor: Actor,
    target: { route: number; id: string },
  ) {
    const { id, route } = target;
    const check = await accessCheck(
      deps.access,
      actor,
      'subject:read',
      {
        id,
        route,
        eligibility: subjectReadEligibility({ route, id }),
      },
      { pool: deps.pool, deadline: deps.deadline },
    );
    const release = await globalRelease(deps);
    return async (client: AccessClient, time?: AuthoritativeTime) => {
      if (!(await check(client, time))) throw new ProblemError('not_found');
      const [state] = await readSubjectPageStates(client, partitionOf(route), [id]);
      if (state?.visibility !== 'visible' || state.redirect || !state.revision) throw new ProblemError('not_found');
      const type = (await readItemTypes(client, [id])).get(id);
      if (!type || type === COLLECTION_TYPE) throw new ProblemError('not_found');
      const profile = collectionProfile(release, type);
      if (!profile) throw new ProblemError('not_found');
      return { type, revision: state.revision, capabilities: profile.capabilities, direction: profile.direction };
    };
  },
};
