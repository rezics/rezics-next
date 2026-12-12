import { createContext, useContext } from 'react';

type AtlasDisclosure = {
  chapter?: number | undefined;
  choices?: ReadonlySet<string> | undefined;
};

// Reader hints only. The Atlas release and every source still require their own current read.
const Disclosure = createContext<AtlasDisclosure>({});
export const AtlasDisclosureProvider = Disclosure.Provider;

export function useAtlasDisclosure(): AtlasDisclosure {
  return useContext(Disclosure);
}
