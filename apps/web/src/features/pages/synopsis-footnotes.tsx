import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';

const Host = createContext<HTMLElement | null>(null);
const Register = createContext<((element: HTMLElement | null) => void) | null>(null);

/** The shared document reader retains the sole disclosure tree and the original reference targets. */
export function SynopsisFootnoteProvider({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  return (
    <Register.Provider value={setHost}>
      <Host.Provider value={host}>{children}</Host.Provider>
    </Register.Provider>
  );
}

export function SynopsisFootnoteOutlet() {
  const register = useContext(Register);
  return (
    <div
      ref={register}
      className="text-sm [&_[data-slot=document-footnotes]]:mt-0 [&_[data-slot=document-footnotes]]:border-0 [&_[data-slot=document-footnotes]]:pt-0 [&_summary]:scroll-mt-32"
    />
  );
}

export function useSynopsisFootnotes(locale: string) {
  const host = useContext(Host);
  const origin = useRef<{ reference: HTMLAnchorElement; summary: HTMLElement } | null>(null);
  return {
    container: host,
    returnLabel: m.sources_back_to_text({}, { locale: locale as never }),
    follow(reference: HTMLAnchorElement, summary: HTMLElement) {
      const disclosure = summary.closest('details');
      if (!disclosure) return false;
      origin.current = { reference, summary };
      disclosure.open = true;
      summary.focus();
      return true;
    },
    returnToReference(summary: HTMLElement) {
      const from = origin.current;
      origin.current = null;
      if (!from || from.summary !== summary) return;
      const reference = from.reference.isConnected
        ? from.reference
        : from.reference.id
          ? summary.ownerDocument.getElementById(from.reference.id)
          : null;
      if (!reference) return;
      const disclosure = reference.closest('details');
      if (disclosure) disclosure.open = true;
      reference.focus();
    },
  };
}
