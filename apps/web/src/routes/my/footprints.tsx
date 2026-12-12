import { createFileRoute, useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { PageHeading } from '../../shell/page-heading';
import { m } from '../../paraglide/messages.js';
import { footprintAddress } from '../../footprint/model';
import { readFootprints } from '../../footprint/server';
import { FootprintPage } from '../../footprint/page';
import { preparePrivatePage } from '../../kernel/client';
import { requireSignedIn } from '../../session/guard';
import { useSession } from '../../session/query';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/my/footprints')({
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  validateSearch: footprintAddress,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => readFootprints({ data: deps }),
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.footprint_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: FootprintRoute,
});

function FootprintRoute() {
  const loaded = Route.useLoaderData();
  const address = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const session = useSession();
  if (loaded.kind !== 'ready')
    return (
      <section className="mx-auto w-full max-w-4xl space-y-4">
        <PageHeading>{m.footprint_title()}</PageHeading>
        <p role="status">{m.footprint_unavailable()}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void router.invalidate()}>
          {m.footprint_retry()}
        </Button>
        {Object.values(address).some(Boolean) && (
          <Button variant="link" className="min-h-11" onClick={() => void navigate({ search: {}, replace: true })}>
            {m.rw_personal_clear()}
          </Button>
        )}
      </section>
    );
  if (session.state !== 'signed-in' || session.subject !== loaded.viewer || session.csrfToken !== loaded.csrfToken)
    return (
      <section className="mx-auto w-full max-w-4xl" role="status">
        {m.footprint_unavailable()}
      </section>
    );
  return (
    <FootprintPage
      key={JSON.stringify([loaded.viewer, loaded.csrfToken, address])}
      address={address}
      data={loaded}
      navigate={(search) => navigate({ search, replace: true })}
      reload={() => router.invalidate()}
    />
  );
}
