import { RezicsMark } from '@rezics/ui/rezics-mark';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { m } from './paraglide/messages.js';
import { LocaleChoice } from './locale-choice-view';

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <header className="auth-header">
        <div className="auth-header-inner">
          <a className="auth-brand" href="/" aria-label="REZICS">
            <RezicsMark className="auth-mark" />
            <span>REZICS</span>
          </a>
          <LocaleChoice />
        </div>
      </header>
      {children}
    </div>
  );
}

export function AuthPage({
  heading,
  context,
  children,
  returnToSecurity = false,
  showLeaveNotice = true,
  returnRef,
  identity,
  headingRef,
  headingTabIndex,
}: {
  heading: string;
  context?: string;
  children?: ReactNode;
  returnToSecurity?: boolean;
  showLeaveNotice?: boolean;
  returnRef?: Ref<HTMLAnchorElement>;
  identity?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
  headingTabIndex?: number;
}) {
  return (
    <main className="auth-main">
      <section role="region" className="auth-card" aria-labelledby="auth-heading">
        {context && <p className="mb-1 text-sm text-muted-foreground">{context}</p>}
        <h1
          id="auth-heading"
          ref={headingRef}
          tabIndex={headingTabIndex}
          aria-describedby={identity ? 'auth-account-identity-description' : undefined}
        >
          {heading}
        </h1>
        {identity}
        {returnToSecurity ? (
          <nav className="auth-operation-exit" aria-label={m.auth_security_heading()}>
            <a ref={returnRef} href="/security">
              <ArrowLeft aria-hidden="true" size={16} />
              {m.auth_account_operation_return()}
            </a>
            {showLeaveNotice ? <p>{m.auth_account_operation_leave_notice()}</p> : null}
          </nav>
        ) : null}
        {children}
      </section>
    </main>
  );
}
