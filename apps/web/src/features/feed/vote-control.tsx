import { websiteSignInHref } from '../../session/return-target';
import { Reactions, voteKinds } from '@rezics/ui/reactions';
import { ThreadReactions, type ThreadReactionsProps } from '../../threads/thread-reactions';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

export type FeedReaction = Omit<ThreadReactionsProps, 'signedIn' | 'returnTo' | 'locale'>;

/** Every installed vote uses ThreadReactions' existing command and retirement engine. */
export function VoteControl({
  reaction,
  signedIn,
  href,
  locale,
  signInAllowed = false,
}: {
  reaction?: FeedReaction | undefined;
  signedIn: boolean;
  href?: string | undefined;
  locale: string;
  signInAllowed?: boolean;
}) {
  if (reaction && href)
    return (
      <ThreadReactions
        {...reaction}
        signedIn={signedIn}
        returnTo={href}
        locale={locale}
        settleWithRead={reaction.settleWithRead ?? true}
      />
    );
  const options = { locale: locale as Locale };
  const signInHref = !signedIn && href && signInAllowed ? websiteSignInHref(href) : undefined;
  return (
    <div data-slot="vote-unavailable">
      <Reactions
        counts={{}}
        completeCounts={false}
        value={null}
        onChange={async () => {}}
        labels={{
          upvote: m.reaction_upvote({}, options),
          downvote: m.reaction_downvote({}, options),
          reactions: m.reaction_reactions({}, options),
          votesUnavailable: m.feed_action_votes_unavailable({}, options),
        }}
        locale={locale}
        disabled
        kinds={voteKinds}
        presentation="vote"
        {...(signInHref ? { signInHref } : {})}
      />
    </div>
  );
}
