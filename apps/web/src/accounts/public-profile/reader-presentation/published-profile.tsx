import { lazy, Suspense } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { accountHref } from '../../../subject/subject-href';
import { isCanonicalPublicHandle } from '../handle';

const VisitorPreview = lazy(() =>
  import('./visitor-preview').then(({ VisitorProfilePreview }) => ({ default: VisitorProfilePreview })),
);

export function PublishedProfile({ accountId, handle }: { accountId: string; handle: string | null }) {
  if (handle === null) return <p className="text-sm text-muted-foreground">{m.managed_handleless()}</p>;
  if (!isCanonicalPublicHandle(handle)) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <a
        href={accountHref(getLocale(), handle)}
        className="inline-flex ui-control min-w-0 max-w-full items-center gap-1 text-sm font-medium underline underline-offset-4"
        target="_blank"
        rel="noopener noreferrer"
        title={m.catalogue_context_new_tab()}
      >
        <bdi className="min-w-0 wrap-anywhere">@{handle}</bdi>
        <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
      </a>
      <Suspense fallback={null}>
        <VisitorPreview key={handle} accountId={accountId} handle={handle} />
      </Suspense>
    </div>
  );
}
