import { Link, useRouter } from '@tanstack/react-router';
import { Avatar, AvatarFallback } from '@rezics/ui/shadcn/avatar';
import { realmReference } from '../community/realm-place';
import { useDiscussionRealmVisit } from '../community/realm-discussion-return';
import { m } from '../paraglide/messages.js';
import { returnToDiscussionBoard } from './discussion-trail';
import { initials } from '@rezics/ui/avatar-initials';
import { ConversationContextBreadcrumb } from './conversation-context-breadcrumb';

export function PublicationContext({
  realm,
  global,
  prominent,
  returnHref,
}: {
  realm?: { id: string; title: string; address?: string | null } | undefined;
  global?: boolean;
  prominent?: boolean;
  returnHref?: string | undefined;
}) {
  const router = useRouter();
  const visit = useDiscussionRealmVisit();
  if (!realm && !global) return null;
  const title = realm?.title ?? m.board_directory_global();
  const link = returnHref
    ? { render: <a href={returnHref} onClick={(event) => returnToDiscussionBoard(router, event)} /> }
    : realm
      ? { render: <Link to="/realms/$id" params={{ id: realm.id }} onClick={(event) => visit(event, realm.id)} /> }
      : { render: <Link to="/discussions" /> };
  return (
    <>
      <ConversationContextBreadcrumb
        items={[{ key: 'place', label: title, link }]}
        leading={
          prominent ? (
            <Avatar aria-hidden="true" size="sm">
              <AvatarFallback>{initials(title)}</AvatarFallback>
            </Avatar>
          ) : null
        }
      />
      {realm && realm.address !== undefined && (
        <bdi dir="ltr" className="min-w-0 max-w-full text-sm wrap-anywhere text-muted-foreground">
          {realmReference(realm.id, realm.address)}
        </bdi>
      )}
    </>
  );
}
