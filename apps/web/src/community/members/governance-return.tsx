import { Link, useRouter } from '@tanstack/react-router';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { websiteSignInHref } from '../../session/return-target';
import { ArrowLeft } from 'lucide-react';
import { m } from '../../paraglide/messages.js';

/** Only a current management observation supplies a section. Direct visits carry no invented public origin. */
export function GovernanceReturn({
  realmId,
  section,
}: {
  realmId: string;
  section?: 'community' | 'publishing' | undefined;
}) {
  const router = useRouter({ warn: false });
  if (!router) return null;
  const className =
    'inline-flex min-h-10 max-w-full items-center gap-2 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring';
  const arrow = <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />;
  return section ? (
    <Link to="/realms/$id/manage" params={{ id: realmId }} search={{ section }} preload={false} className={className}>
      {arrow}
      <span>
        {m.rw_realm_manage()} · {section === 'community' ? m.rw_realm_community() : m.rw_realm_publishing()}
      </span>
    </Link>
  ) : (
    <Link to="/realms/$id" params={{ id: realmId }} preload={false} className={className}>
      {arrow}
      {m.realm_claim_status_back()}
    </Link>
  );
}

export function GovernanceSignIn() {
  const router = useRouter({ warn: false });
  if (!router) return null;
  return (
    <a
      className={buttonVariants({ className: 'h-auto min-h-10 whitespace-normal' })}
      href={websiteSignInHref(router.state.location.publicHref)}
    >
      {m.account_sign_in()}
    </a>
  );
}

export function GovernanceLoading() {
  return (
    <div aria-hidden="true" className="space-y-4 py-2">
      <Skeleton className="h-5 w-2/5 motion-reduce:animate-none" />
      <Skeleton className="h-10 w-full motion-reduce:animate-none" />
      <Skeleton className="h-5 w-3/4 motion-reduce:animate-none" />
    </div>
  );
}
