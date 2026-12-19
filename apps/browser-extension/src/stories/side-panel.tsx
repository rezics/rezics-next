import { ConnectStory } from './connect-story';

export type SidePanelProps = {
  /** Choose how a reader opened the side panel. */
  entry: 'library' | 'selection' | 'help';
};

/** Open a populated Connect panel, a context menu request or the permission guide. */
export function SidePanel({ entry }: SidePanelProps) {
  return (
    <ConnectStory
      key={entry}
      section={entry === 'help' ? 'help' : 'chats'}
      pending={entry === 'selection' ? 'selection' : undefined}
    />
  );
}
