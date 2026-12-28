import type { RichTextEditorProps } from '@rezics/editor';
import { TemplateLaunch } from '../../templates/insert-launch';
import { BoardEditor } from './editor';

/** Only the Post composer can launch another template from the board tools. */
export function PostEditor(props: RichTextEditorProps & { groupInserts?: boolean }) {
  return <BoardEditor {...props} Launch={TemplateLaunch} />;
}
