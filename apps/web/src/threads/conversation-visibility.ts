import { createContext, useContext, type ReactNode } from 'react';

// A collapsed branch keeps its editor alive. Published interactive content follows the visible row.
export const ConversationPostVisible = createContext(true);

// The branch owns navigation and folding. The reading frame places them beside the author.
export const ConversationRowControls = createContext<ReactNode>(null);
export function useConversationRowControls() {
  return useContext(ConversationRowControls);
}
