import { useId, type ComponentType } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';

/** Personal subscriptions follow the carrying Space, independently of Realm membership. */
export function SpaceFollowSection({
  targetId,
  Follow,
  returnTo,
  locale,
  signedOut,
  canManage,
  showsRealm,
}: {
  targetId: string;
  Follow: ComponentType<{ targetId: string }>;
  returnTo: string;
  locale: string;
  signedOut: boolean;
  canManage: boolean;
  showsRealm: boolean;
}) {
  const scopeId = useId();
  return (
    <section
      aria-label={m.space_follow_label()}
      aria-describedby={showsRealm ? scopeId : undefined}
      className="min-w-0 space-y-2 [&_button]:min-h-11 [&_button]:sm:min-h-9"
      data-slot="community-space-follow"
    >
      <p className="text-sm font-medium text-muted-foreground">{m.space_follow_label()}</p>
      {signedOut ? (
        <Button
          nativeButton={false}
          variant="outline"
          className="min-h-11 sm:min-h-9"
          render={<a href={`/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`} />}
        >
          {m.library_follow()}
        </Button>
      ) : (
        <Follow targetId={targetId} />
      )}
      {showsRealm ? (
        <p id={scopeId} className="max-w-56 text-sm text-muted-foreground">
          {m.home_owner_follow_context()}
        </p>
      ) : null}
      {canManage && !signedOut ? (
        <a
          href={`/${encodeURIComponent(locale)}/library/following?kind=space`}
          className="inline-flex min-h-11 max-w-full items-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground sm:min-h-9"
        >
          {m.shell_manage_following()}
        </a>
      ) : null}
    </section>
  );
}
