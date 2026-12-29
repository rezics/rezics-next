import type { ComponentProps } from 'react';
import { renderEditorVideo, VideoInsert } from '../../video/document-editor';
import { TemplateLaunch } from '../../templates/insert-launch';
import { BoardEditor } from './editor';

/** Only the Post composer can launch another template from the board tools. */
export function PostEditor({
  allowVideo = true,
  ...props
}: Omit<ComponentProps<typeof BoardEditor>, 'Launch'> & { allowVideo?: boolean }) {
  if (!allowVideo) return <BoardEditor {...props} Launch={TemplateLaunch} />;
  return (
    <BoardEditor
      {...props}
      Launch={TemplateLaunch}
      renderVideo={renderEditorVideo}
      renderExtensionTools={(tools) => (
        <>
          <VideoInsert tools={tools} />
          {props.renderExtensionTools?.(tools)}
        </>
      )}
    />
  );
}
