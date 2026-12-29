import type { ComponentProps } from 'react';
import { TemplateLaunch } from '../../templates/insert-launch';
import { BoardEditor } from './editor';

/** Only the Post composer can launch another template from the board tools. */
export function PostEditor(props: Omit<ComponentProps<typeof BoardEditor>, 'Launch'>) {
  return <BoardEditor {...props} Launch={TemplateLaunch} />;
}
