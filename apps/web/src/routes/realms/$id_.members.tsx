import { createFileRoute } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { RealmMembersPanel } from '../../community/members/panel';

export const Route = createFileRoute('/realms/$id_/members')({
  // No private roster, selection or command operand is loaded into public route data or metadata.
  staticData: { publicCache: false },
  head: () => ({ meta: [{ title: m.realm_members_heading() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: MembersRoute,
});

function MembersRoute() {
  const { id } = Route.useParams();
  return <RealmMembersPanel realmId={id} />;
}
