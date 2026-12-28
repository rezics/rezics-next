import { createFileRoute, isRedirect } from '@tanstack/react-router';
import * as v from 'valibot';
import { uuid } from '../conversations/actions';
import { ConversationWorkspace, type DraftFinders } from '../conversations/studio-visit';
import { routedIdSchema } from '../kernel/routed-id';
import { browserSessionOwner, cachedBrowserSession } from '../session/browser-state';
import { requireSignedIn } from '../session/guard';
import { productHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

// Search-only navigation can remount the workspace. Retain one finder for this
// browser visit, without writing private terms or cursors to history or URLs.
const finders: DraftFinders = new WeakMap();

const address = v.union([
  v.strictObject({ draftId: routedIdSchema() }),
  v.strictObject({ fork: uuid, revisionId: uuid, messageId: v.pipe(v.string(), v.regex(/^[\w-]{1,80}$/)) }),
  v.strictObject({ create: v.exactOptional(v.picklist(['1', 'blank'])) }),
]);
export const Route = createFileRoute('/studio_/conversations')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  beforeLoad: async (args) => {
    // Only a confirmed guest on the bare address can stay for a local review.
    // Retain the private guard's session checks, errors and deep-link returns.
    try {
      await requireSignedIn(args);
    } catch (error) {
      if (
        args.location.searchStr === '' &&
        isRedirect(error) &&
        cachedBrowserSession(args.context.queryClient).state === 'signed-out'
      )
        return;
      throw error;
    }
  },
  onLeave: () => {
    finders.delete(browserSessionOwner.getSnapshot());
  },
  validateSearch: (input: unknown) => v.parse(address, input),
  head: ({ match }) => productHead('dialogue', pageHeadContext(match.pathname), { robots: 'noindex, nofollow' }),
  component: ConversationStudio,
});

function ConversationStudio() {
  return <ConversationWorkspace finders={finders} />;
}
