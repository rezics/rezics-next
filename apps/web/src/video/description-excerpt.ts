import { createContext, useContext, useLayoutEffect } from 'react';

export const ExcerptContext = createContext<((text: string) => void) | undefined>(undefined);

/** The formatted passage owns edition selection, spoiler checks and access to the document. */
export function useVideoExcerpt(text: string) {
  const publish = useContext(ExcerptContext);
  useLayoutEffect(() => {
    if (!publish) return;
    publish(text);
    return () => publish('');
  }, [publish, text]);
}
