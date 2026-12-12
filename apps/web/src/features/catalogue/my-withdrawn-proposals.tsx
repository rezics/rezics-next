import { Button } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon, Settings2Icon } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { PageHeading } from '../../shell/page-heading';
import { ProposalRecoveryDirectory } from './proposal-recovery-view';

const link =
  'inline-flex ui-touch-target min-h-9 min-w-0 max-w-full items-center gap-2 rounded-md text-sm font-medium wrap-anywhere text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring';

export function MyWithdrawnProposals() {
  const session = useSession();
  const locale = getLocale();
  const [author, setAuthor] = useState<string | null>(null);
  const active = session.state === 'signed-in' ? session.subject : undefined;
  if (active && !author) setAuthor(active);

  return (
    <article className="mx-auto grid w-full min-w-0 max-w-3xl gap-5 py-3 wrap-anywhere">
      <header className="grid min-w-0 gap-2">
        <nav aria-label={m.proposal_recovery_title()} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <Link to="/catalogue" preload={false} className={link}>
            <ArrowLeftIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
            {m.rwmyrecovery_back()}
          </Link>
          <Link to="/settings" hash="account" preload={false} className={link}>
            <Settings2Icon aria-hidden className="size-4 shrink-0" />
            {m.settings_account_heading()}
          </Link>
        </nav>
        <PageHeading>{m.proposal_recovery_title()}</PageHeading>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.rwmyrecovery_scope()}</p>
      </header>
      {session.state === 'unknown' && !author ? (
        <p role="status">{m.route_loading_page()}</p>
      ) : active && active === author && session.csrfToken ? (
        <ProposalRecoveryDirectory accountId={author} csrfToken={session.csrfToken} locale={locale} />
      ) : (
        <div role="alert" className="grid justify-items-start gap-3">
          <p>{author && author !== active ? m.knowledge_private_retired() : m.proposal_recovery_denied()}</p>
          <Button type="button" variant="outline" className="ui-control" onClick={() => window.location.reload()}>
            {m.settings_reload()}
          </Button>
        </div>
      )}
    </article>
  );
}
