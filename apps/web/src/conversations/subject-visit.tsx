import { useSearch } from '@tanstack/react-router';
import { useSession } from '../session/query';
import { layout } from './common';
import { SubjectConversations } from './discovery';

export function SubjectConversationVisit() {
  const search = useSearch({ from: '/conversations/' });
  const session = useSession();
  return (
    <div className={layout}>
      <SubjectConversations key={JSON.stringify([session.state, session.subject, search])} {...search} />
    </div>
  );
}
