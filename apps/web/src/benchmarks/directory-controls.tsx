import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import type { BenchmarkQuery } from '@rezics/document/benchmarks';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { RefreshCw } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { searchPageHref } from '../search/search-address';
import { websiteSignInHref } from '../session/return-target';
import { columns, href, link, row, SubjectField } from './shared';

type DirectoryProps = {
  query: BenchmarkQuery;
  canPublish: boolean;
};

export function DirectoryControls({
  query,
  canPublish,
  refresh,
  refreshing,
}: DirectoryProps & {
  refresh: () => void;
  refreshing: boolean;
}) {
  const { view, subjectId, releaseId } = query;
  const scope = subjectId ? { subjectId } : releaseId ? { releaseId } : {};
  const publish = href(view ? { view, ...scope, publish: '1' } : { publish: '1', ...(subjectId ? { subjectId } : {}) });
  const tab = (active: boolean) =>
    buttonVariants({
      variant: 'ghost',
      className:
        'ui-control !px-2 text-base ' +
        (active ? 'underline underline-offset-8 font-semibold' : 'text-muted-foreground'),
    });
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <nav className="flex items-center" aria-label={m.benchmark_title()}>
        <a className={tab(!view)} href={href(scope)} aria-current={!view ? 'page' : undefined}>
          {m.benchmark_versions()}
        </a>
        <a className={tab(!!view)} href={href({ view: 'reports', ...scope })} aria-current={view ? 'page' : undefined}>
          {m.benchmark_reports()}
        </a>
      </nav>
      <div className="ms-auto flex items-center gap-1">
        <a
          className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
          href={canPublish ? publish : websiteSignInHref(publish)}
          aria-description={canPublish ? undefined : m.account_sign_in()}
        >
          {view ? m.benchmark_add_report() : m.benchmark_publish()}
        </a>
        <Button
          variant="ghost"
          size="icon"
          onClick={refresh}
          disabled={refreshing}
          aria-label={m.managed_refresh()}
          title={m.managed_refresh()}
        >
          <RefreshCw className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}

export function DirectoryLookups({ query, canPublish }: DirectoryProps) {
  const router = useRouter();
  const locale = getLocale();
  const create = '/' + locale + '/catalogue/new';
  const scope = query.view ? { view: query.view } : {};
  const label = m.nav_search() + ' · ' + m.benchmark_subject() + ' / ' + m.conversation_release();
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className="ui-control-sm h-auto max-w-full justify-self-start whitespace-normal"
          />
        }
      >
        {label}
      </DialogTrigger>
      <DialogContent className="@container gap-3 sm:max-w-3xl">
        <DialogTitle>{label}</DialogTitle>

        <div className={columns}>
          <SubjectField
            label={m.benchmark_subject()}
            type="rezics:Benchmark"
            onSelect={(subjectId) => void router.navigate({ href: href({ ...scope, subjectId }) })}
          />
          <SubjectField
            label={m.conversation_release()}
            type="rezics:AIModelRelease"
            onSelect={(releaseId) => void router.navigate({ href: href({ ...scope, releaseId }) })}
          />
        </div>
        <div className={row}>
          <a className={link} href={searchPageHref(locale, new URLSearchParams({ type: 'rezics:Benchmark' }))}>
            {m.benchmark_browse()}
          </a>
          <a
            className={link}
            href={canPublish ? create : websiteSignInHref(create)}
            aria-description={canPublish ? undefined : m.account_sign_in()}
          >
            {m.catalogue_create_title()}
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
