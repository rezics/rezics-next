import { createFileRoute } from '@tanstack/react-router';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { requireSignedIn } from '../../session/guard';
import { ExplorationLibrary } from '../../atlas/exploration-library';

export const Route = createFileRoute('/library/exploration')({
  beforeLoad: async (ctx) => {
    preparePrivatePage();
    await requireSignedIn(ctx);
  },
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.atlas_core_exploration(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: ExplorationLibrary,
});
