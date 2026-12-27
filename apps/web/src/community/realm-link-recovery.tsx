import { Link, useLocation, useRouter, useRouterState } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Compass, UserRound } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session/query';
import { websiteEntryReturn, websiteSignInHref } from '../session/return-target';
import { RouteState, routeStateControl } from '../shell/route-state';
import { CommunityRouteNotFound } from './protected-route';

/** A miss discloses nothing about the Realm. Only the reader's own session changes these choices. */
export function RealmLinkNotFound({ data }: { data?: unknown }) {
  const { state } = useSession();
  const { publicHref } = useLocation();
  const router = useRouter();
  const loading = useRouterState({ select: (state) => state.isLoading });
  const signedIn = state === 'signed-in';
  return (
    <CommunityRouteNotFound data={data}>
      <RouteState
        kind="missing"
        message={m.realm_address_missing()}
        {...(state === 'signed-out' && { signInHref: websiteSignInHref(websiteEntryReturn(publicHref)) })}
        onRetry={signedIn ? () => void router.invalidate() : undefined}
        retrying={signedIn && loading}
        recovery={
          <span className="grid justify-items-center gap-2">
            {signedIn ? (
              <>
                <Link
                  to="/settings"
                  hash="account"
                  preload={false}
                  className={buttonVariants({ variant: 'secondary', className: routeStateControl })}
                >
                  <UserRound aria-hidden="true" />
                  {m.realm_link_settings()}
                </Link>
                <span>
                  {m.realm_link_account_id({
                    account: m.managed_your_account(),
                    details: m.lifecycle_identity_details(),
                  })}
                </span>
              </>
            ) : state === 'signed-out' ? (
              <span>{m.realm_link_sign_in()}</span>
            ) : null}
            <Link
              to="/realms/directory"
              search={{ view: 'all' }}
              preload={false}
              className={buttonVariants({ variant: 'link', className: routeStateControl })}
            >
              <Compass aria-hidden="true" />
              {m.realm_picker_browse()}
            </Link>
          </span>
        }
      />
    </CommunityRouteNotFound>
  );
}
