import { useContext, type ComponentProps } from 'react';
import { useVideoCitations, type LinkedVideos } from '../document-body';
import { ConversationPostVisible } from './conversation-visibility';
import { PostReadingBody as ReadingBody } from './reading-body';

// Only a visible, hosted reading can resolve a video citation against the current session.
export function PostReadingBody({
  linkedVideos,
  ...props
}: ComponentProps<typeof ReadingBody> & { linkedVideos?: LinkedVideos }) {
  const visible = useContext(ConversationPostVisible);
  const renderVideo = useVideoCitations(visible && linkedVideos, props.locale);
  return <ReadingBody {...(renderVideo ? { renderVideo } : {})} {...props} />;
}
