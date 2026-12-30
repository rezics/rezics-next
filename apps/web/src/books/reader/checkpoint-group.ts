import { createContext } from 'react';

/** Group the host's saved-position panel with the other disclosures in this reader. */
export const CheckpointGroup = createContext<string | undefined>(undefined);
