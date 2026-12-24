import { createContext, createElement, useContext, type ComponentProps } from 'react';

/** The enclosing shell already owns the document's main landmark and its skip target. */
export const WithinMain = createContext(false);

/** Workspaces may also be mounted as the entire page without the site shell. */
export function PageContent(props: ComponentProps<'main'>) {
  const nested = useContext(WithinMain);
  return nested ? createElement('div', props) : <main {...props} />;
}
