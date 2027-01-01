import { lazy, Suspense, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { readAgentPage } from '../../../features/pages/agent-actions';
import { SubjectLink, subjectPageMessages, viewTabLabels } from '../../../features/pages/route-support';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { sessionQueryKey } from '../../../reader/lifetime/contract';
import { AnonymousSessionContext } from '../../../session/query';
import { FeatureSlotsProvider } from '../../../shell/feature-slots';
import { defaultReader } from '../../../subject/reader';
import { accountHref } from '../../../subject/subject-href';
import { PublicAccountState } from '../state';

const PublicProfilePage = lazy(() =>
  import('../page').then(({ PublicProfilePage }) => ({ default: PublicProfilePage })),
);

type PreviewAddress = { accountId: string; handle: string };

/** The editor supplies an address. The ordinary public read supplies every displayed field. */
export function VisitorProfilePreview({ accountId, handle }: PreviewAddress) {
  const [open, setOpen] = useState(false);
  const locale = getLocale();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" variant="outline" className="ui-control" />}>
        {m.settings_profile_visitor_preview()}
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DialogTitle>{m.settings_profile_visitor_preview()}</DialogTitle>
            <DialogClose render={<Button type="button" variant="outline" className="ui-control" />}>
              {m.settings_profile_preview_close()}
            </DialogClose>
          </div>
          <DialogDescription>{m.settings_profile_visitor_preview_description()}</DialogDescription>
          <p className="text-sm text-muted-foreground">{m.profile_reading_signed_out()}</p>
        </DialogHeader>
        {open ? <VisitorProfileVisit key={locale} accountId={accountId} handle={handle} locale={locale} /> : null}
      </DialogContent>
    </Dialog>
  );
}

type PreviewVisit = PreviewAddress & { locale: string };

function VisitorProfileVisit(props: PreviewVisit) {
  const [client] = useState(() => {
    const isolated = new QueryClient({
      defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false } },
    });
    // Use the same isolated signed-out session as the site's read-only presentation preview.
    isolated.setQueryData(sessionQueryKey, { state: 'signed-out', csrfToken: null, subject: null });
    return isolated;
  });
  useEffect(() => () => client.clear(), [client]);
  return (
    <QueryClientProvider client={client}>
      <AnonymousSessionContext.Provider value={true}>
        <FeatureSlotsProvider>
          <VisitorProfileDocument {...props} />
        </FeatureSlotsProvider>
      </AnonymousSessionContext.Provider>
    </QueryClientProvider>
  );
}

function VisitorProfileDocument({ accountId, handle, locale }: PreviewVisit) {
  const { data, dataUpdatedAt, isPending, isError, refetch } = useQuery({
    queryKey: ['visitor-profile', accountId, handle, locale],
    queryFn: ({ signal }) => readAgentPage({ data: { handle, locale }, signal }),
  });
  if (isPending) return <p role="status">{m.settings_profile_loading()}</p>;
  if (isError || !data || data.kind === 'redirect')
    return <PublicAccountState state="unavailable" retry={() => void refetch()} />;
  if (data.kind === 'state')
    return (
      <PublicAccountState
        state={data.state}
        retryAt={data.retryAt}
        check={{
          owner: JSON.stringify([accountId, handle, locale]),
          receipt: dataUpdatedAt,
          read: () => void refetch(),
        }}
        retry={() => void refetch()}
      />
    );

  const published = data.page.account;
  if (!published || published.id !== accountId) return <PublicAccountState state="denied" />;
  return (
    <Suspense fallback={<p role="status">{m.settings_profile_loading()}</p>}>
      <PublicProfilePage
        page={data.page}
        listCheck={{
          owner: JSON.stringify([accountId, handle, locale]),
          receipt: dataUpdatedAt,
          read: () => void refetch(),
        }}
        locale={locale}
        messages={subjectPageMessages(locale)}
        reading={{ state: 'signed-out', reader: defaultReader, response: 'public' }}
        relations={data.relations}
        {...(data.operator ? { operator: data.operator } : {})}
        link={SubjectLink}
        tabs={data.tabs}
        tabLabels={viewTabLabels()}
        base={accountHref(locale, published.handle)}
        publicRealms={data.publicRealms}
        renderJsonLd={false}
      />
    </Suspense>
  );
}
