import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { websiteSignInHref, websiteSignUpHref } from './return-target';

export function AccountEntryActions({
  returnTo,
  primary,
  locale = getLocale(),
}: {
  returnTo: string;
  primary: 'sign-in' | 'create';
  locale?: Locale;
}) {
  return (
    <>
      <a
        href={websiteSignInHref(returnTo)}
        className={cn(buttonVariants({ variant: primary === 'sign-in' ? 'default' : 'outline' }), 'ui-control')}
      >
        {m.account_sign_in({}, { locale })}
      </a>
      <a
        href={websiteSignUpHref(returnTo)}
        className={cn(buttonVariants({ variant: primary === 'create' ? 'default' : 'outline' }), 'ui-control')}
      >
        {m.account_action_create_account({}, { locale })}
      </a>
    </>
  );
}
