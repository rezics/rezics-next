import type { ComponentProps } from 'react';
import { EditorExtensionAction } from '@rezics/editor';
import { FileText, FolderOpen, Trash2 } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { renderEditorVideo, VideoInsert } from '../../video/document-editor';
import { TemplateLaunch } from '../../templates/insert-launch';
import { BoardEditor } from './editor';

/** Only the Post composer can launch another template from the board tools. */
export function PostEditor({
  allowVideo = true,
  writingTools,
  ...props
}: Omit<ComponentProps<typeof BoardEditor>, 'Launch'> & {
  allowVideo?: boolean;
  writingTools?:
    | {
        exportText?: (() => void) | undefined;
        clear?: (() => void) | undefined;
        files?: (() => void) | undefined;
      }
    | undefined;
}) {
  return (
    <BoardEditor
      {...props}
      Launch={TemplateLaunch}
      {...(allowVideo ? { renderVideo: renderEditorVideo } : {})}
      renderExtensionTools={(tools) => (
        <>
          {allowVideo && <VideoInsert tools={tools} />}
          {writingTools && (
            <>
              <EditorExtensionAction
                group="tools"
                id="export-writing"
                icon={FileText}
                label={m.thread_draft_export()}
                disabled={!writingTools.exportText}
                onSelect={() => writingTools.exportText?.()}
              />
              {writingTools.files && (
                <EditorExtensionAction
                  group="tools"
                  id="writing-files"
                  icon={FolderOpen}
                  label={m.thread_portable_files()}
                  onSelect={writingTools.files}
                />
              )}
              <EditorExtensionAction
                group="tools"
                id="clear-writing"
                icon={Trash2}
                label={m.thread_draft_clear()}
                disabled={!writingTools.clear}
                onSelect={() => writingTools.clear?.()}
              />
            </>
          )}
          {props.renderExtensionTools?.(tools)}
        </>
      )}
    />
  );
}
