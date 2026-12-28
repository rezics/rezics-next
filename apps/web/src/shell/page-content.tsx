import { createContext, createElement, useContext, type ComponentProps } from 'react';

/** The enclosing shell already owns the document's main landmark and its skip target. */
export const WithinMain = createContext(false);

// A page with its own phone bar can occupy the navigation slot without moving its controls out of their owner.
export const PhoneBarRef = createContext<((bar: HTMLElement | null) => void) | null>(null);

/** Workspaces may also be mounted as the entire page without the site shell. */
export function PageContent(props: ComponentProps<'main'>) {
  const nested = useContext(WithinMain);
  return nested ? createElement('div', props) : <main {...props} />;
}
