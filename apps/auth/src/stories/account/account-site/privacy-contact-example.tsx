import { useLayoutEffect, useRef, useState } from 'react';
import { AuthShell } from '../../../frame';
import { PrivacyContactContent } from '../../../routes/privacy-contact';

export const exampleAddress = 'mailto:privacy@example.test';

/** Simulate a successful second read without navigating the canvas to an issuer route. */
export function PrivacyContactExample({ contact = null }: { contact?: string | null }) {
  const [available, setAvailable] = useState(false);
  const entry = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (available) entry.current?.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')?.focus();
  }, [available]);
  return (
    <div
      ref={entry}
      className="contents"
      onClick={(event) => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (!(event.target instanceof Element) || !event.target.closest('a[href="/privacy-contact"]')) return;
        event.preventDefault();
        setAvailable(true);
      }}
    >
      <AuthShell>
        <PrivacyContactContent contact={available ? exampleAddress : contact} />
      </AuthShell>
    </div>
  );
}
