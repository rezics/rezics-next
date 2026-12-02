import { useId, type ComponentType } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { websiteSignInHref } from '../session/return-target';

export type SpaceFollowSession = 'unknown' | 'unavailable' | 'signed-out' | 'signed-in';

/** Personal subscriptions follow the carrying Space, independently of Realm membership. */
export function SpaceFollowSection({
  targetId,
  Follow,
  returnTo,
  locale,
  session,
  showsRealm,
}: {
  targetId: string;
  Follow: ComponentType<{ targetId: string }>;
  returnTo: string;
  locale: string;
  session: SpaceFollowSession;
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
      {session === 'signed-out' ? (
        <Button
          nativeButton={false}
          variant="outline"
          className="min-h-11 sm:min-h-9"
          render={<a href={websiteSignInHref(returnTo)} />}
        >
          {m.search_space_sign_in()}
        </Button>
      ) : session === 'signed-in' ? (
        <Follow targetId={targetId} />
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground">
            {session === 'unknown' ? m.library_follow_loading() : m.library_follow_unavailable()}
          </p>
          {session === 'unavailable' ? (
            <Button type="button" variant="outline" onClick={() => window.location.reload()}>
              {m.shell_client_reload()}
            </Button>
          ) : null}
        </>
      )}
      {showsRealm ? (
        <p id={scopeId} className="max-w-56 text-sm text-muted-foreground">
          {m.home_owner_follow_context()}
        </p>
      ) : null}
      {session === 'signed-in' ? (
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
