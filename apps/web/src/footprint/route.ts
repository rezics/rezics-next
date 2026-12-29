import { preparePrivatePage } from '../kernel/client';
import { requireSignedIn } from '../session/guard';
import { footprintAddress, type FootprintAddress } from './model';
import { readFootprints } from './server';

export const footprintRoute = {
  beforeLoad: async (context: Parameters<typeof requireSignedIn>[0]) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  validateSearch: footprintAddress,
  loaderDeps: ({ search }: { search: FootprintAddress }) => search,
  loader: ({ deps, abortController }: { deps: FootprintAddress; abortController: AbortController }) => {
    const { signal } = abortController;
    signal.throwIfAborted();
    return readFootprints({ data: deps, signal });
  },
  staleTime: 0,
  gcTime: 0,
};
