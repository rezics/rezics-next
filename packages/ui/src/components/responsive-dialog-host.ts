import { createContext } from 'react';

// Popups in a retained form must travel with it when a new dialog or sheet takes ownership.
export const ResponsiveDialogHost = createContext<HTMLElement | undefined>(undefined);
