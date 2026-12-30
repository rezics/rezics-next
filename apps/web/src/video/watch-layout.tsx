import { SequenceProvider } from './sequence-panel';
import type { ComponentProps } from 'react';
import style from './watch-layout.module.css';

export function WatchLayout(props: ComponentProps<'div'>) {
  return (
    <div data-video-theater="" className={style.layout}>
      <SequenceProvider>
        <div {...props} />
      </SequenceProvider>
    </div>
  );
}
