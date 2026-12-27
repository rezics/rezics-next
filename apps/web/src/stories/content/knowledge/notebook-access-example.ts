import {
  admitKnowledgeCollaborators,
  KNOWLEDGE_COLLABORATOR_PAGE_SIZE,
  type KnowledgeCollaborator,
  type KnowledgeRealmCollaborator,
} from '../../../knowledge/notebook-collaboration';
import type { KnowledgeNotebookCollaborationOperations } from '../../../knowledge/notebook-collaboration-panel';

const marin = { accountId: '0192f3a0-6c1e-7b2a-9d4e-000000000098', handle: 'marin', displayName: 'Marin Chen' };
const lastRealm = '0192f3a0-6c1e-7b2a-9d4e-000000000401';

export function notebookAccessExample(credential: string, team: boolean): KnowledgeNotebookCollaborationOperations {
  const roles: (KnowledgeCollaborator | KnowledgeRealmCollaborator)[] = [
    { accountId: marin.accountId, role: 'reader', identity: marin },
  ];
  if (team) {
    roles.push({ realmId: '0192f3a0-6c1e-7b2a-9d4e-000000000400', role: 'editor' });
    for (let i = 2; i < KNOWLEDGE_COLLABORATOR_PAGE_SIZE; i++) {
      const accountId = '0192f3a0-6c1e-7b2a-9d4e-' + String(200 + i).padStart(12, '0');
      roles.push({
        accountId,
        role: 'reader',
        ...(i === 2 ? {} : { identity: { accountId, displayName: '', handle: 'reader-' + i } }),
      });
    }
    roles.push({ realmId: lastRealm, role: 'reader' });
  }
  let lostReply: string | undefined;
  return {
    current: () => true,
    subscribeRetirement: () => () => {},
    read: async (cursor) => {
      const start = cursor === null ? 0 : KNOWLEDGE_COLLABORATOR_PAGE_SIZE;
      const entries = roles.slice(start, start + KNOWLEDGE_COLLABORATOR_PAGE_SIZE);
      const collaborators = entries.filter((row) => 'accountId' in row);
      const page = admitKnowledgeCollaborators({
        collaborators,
        realms: entries.filter((row) => 'realmId' in row),
        next: start + entries.length < roles.length ? 'more-roles' : null,
      });
      if (!page) return { state: 'unavailable' };
      return { state: 'ready', credential, page: { ...page, collaborators } };
    },
    lookup: async (handle) => (handle === marin.handle ? { state: 'ready', identity: marin } : { state: 'missing' }),
    change: async (intent) => {
      if ('realmId' in intent) {
        if (intent.realmId === lastRealm && lostReply) {
          return { state: lostReply === intent.idempotencyKey ? 'acknowledged' : 'rejected' };
        }
        const index = roles.findIndex((row) => 'realmId' in row && row.realmId === intent.realmId);
        if (index < 0) return { state: 'rejected' };
        roles.splice(index, 1);
        if (intent.realmId === lastRealm) {
          lostReply = intent.idempotencyKey;
          return { state: 'uncertain' };
        }
      } else {
        const index = roles.findIndex((row) => 'accountId' in row && row.accountId === intent.accountId);
        const row = roles[index];
        if (row && 'accountId' in row) {
          if (intent.role) roles[index] = { ...row, role: intent.role };
          else roles.splice(index, 1);
        } else if (intent.role && intent.accountId === marin.accountId) {
          roles.push({ accountId: marin.accountId, role: intent.role, identity: marin });
        } else return { state: 'rejected' };
      }
      return { state: 'acknowledged' };
    },
  };
}
