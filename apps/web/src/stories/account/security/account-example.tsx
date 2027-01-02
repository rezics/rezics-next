import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { developmentSites } from '../../../../../../scripts/development-sites';
import { settingsAccountExample, type AccountSafetyExample } from '../../../kernel/fake/settings-account';
import { m } from '../../../paraglide/messages.js';
import { AccountSafetyCard } from '../../../settings/account-safety';
import { settingsContent } from '../../../settings/adapters/presentation';

/** Show the exact handoff and return to its control without leaving Storybook or sending a form. */
export function AccountHandoffPreview({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState('');
  const source = useRef<HTMLElement | null>(null);
  const inspect = (event: MouseEvent) => {
    const link = (event.target as Element).closest('a');
    if (
      !link ||
      event.defaultPrevented ||
      (link.origin !== 'https://auth.example.test' &&
        link.origin !== developmentSites.handbook &&
        !link.pathname.startsWith('/auth/'))
    )
      return;
    // Public contact has a standalone local preview shared with Home and Realm Home.
    if (link.getAttribute('href') === '/auth/privacy-contact') {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      return;
    }
    event.preventDefault();
    source.current = link;
    setTarget(link.href);
  };
  return (
    <div
      className="contents"
      onClick={inspect}
      onAuxClick={inspect}
      onSubmitCapture={(event) => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement) || form.getAttribute('action') !== '/auth/sign-out') return;
        event.preventDefault();
        event.stopPropagation();
        source.current = form.querySelector('button');
        setTarget('POST /auth/sign-out');
      }}
    >
      {children}
      <ResponsiveDialog
        open={!!target}
        onOpenChange={(open) => {
          if (!open) setTarget('');
        }}
        finalFocus={() => source.current ?? false}
        title={m.conversation_local_preview()}
        description={m.authored_local_preview()}
        closeLabel={m.post_sections_close()}
      >
        <p dir="ltr" className="wrap-anywhere">
          {target}
        </p>
      </ResponsiveDialog>
    </div>
  );
}

export function AccountExample({ scenario = 'ready' }: { scenario?: AccountSafetyExample }) {
  const [current, setCurrent] = useState(scenario);
  const props = settingsAccountExample(current, () => setCurrent('ready'));
  return (
    <AccountHandoffPreview>
      <article className="mx-auto min-w-0 max-w-3xl sm:px-4 [&_h2]:text-xl [&_h2]:font-semibold">
        {props.state === 'signed-out' ? (
          <AccountSafetyCard {...props} SignInPrompt={settingsContent.SignInPrompt} />
        ) : (
          <AccountSafetyCard {...props} />
        )}
      </article>
    </AccountHandoffPreview>
  );
}
