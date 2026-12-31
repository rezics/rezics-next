import type { InteractiveCall } from '@rezics/operations/interactive-post';
import { createContext } from 'react';

/** A single transport follows a private visit between the submission list and the corresponding editor. */
export const InteractiveClient = createContext<InteractiveCall | null>(null);
