import { useLocation, useRouter } from '@tanstack/react-router';
import { cn } from '@rezics/ui/utils';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { UserRoundPlus } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import type { FollowControlProps } from './follow-control';

type Props = {
  returnTo?: string;
  locale?: Locale;
  author?: string;
  full?: boolean;
  renderAction?: FollowControlProps['renderAction'];
};

/** Only carry the reading address through login. The returning reader chooses whether and how to follow. */
export function FollowSignIn(props: Props) {
  const router = useRouter({ warn: false });
  if (props.returnTo) return <FollowLink {...props} returnTo={props.returnTo} />;
  return router ? <CurrentFollowLink {...props} /> : null;
}

function CurrentFollowLink(props: Props) {
  const address = useLocation({ select: (location) => location.publicHref });
  return <FollowLink {...props} returnTo={address} />;
}

function FollowLink({ returnTo, locale = getLocale(), author, full, renderAction }: Props & { returnTo: string }) {
  const href = websiteSignInHref(returnTo);
  const label = m.library_follow({}, { locale });
  if (renderAction) return renderAction({ following: false, entry: { type: 'link', label, href } });
  if (author) {
    const name = `${label}: @${author}`;
    if (full)
      return (
        <a
          className={cn(buttonVariants(), 'min-w-20 rounded-full px-4 pointer-coarse:min-h-11')}
          href={href}
          aria-label={name}
        >
          {label}
        </a>
      );
    return (
      <a className={buttonVariants({ variant: 'ghost', size: 'icon' })} href={href} aria-label={name} title={name}>
        <UserRoundPlus aria-hidden />
      </a>
    );
  }
  return (
    <a
      className={cn(
        buttonVariants({ variant: 'outline' }),
        'ui-control relative z-10 max-w-full min-w-0 shrink whitespace-normal wrap-anywhere',
      )}
      href={href}
    >
      {label}
    </a>
  );
}
