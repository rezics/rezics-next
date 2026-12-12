import { createContext } from 'react';

// A collapsed branch keeps its editor alive. Published interactive content follows the visible row.
export const ConversationPostVisible = createContext(true);
