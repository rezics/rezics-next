import type { ComponentProps } from 'react';
import { WatchMediaProvider } from './session';
import style from './watch-layout.module.css';

export function WatchLayout(props: ComponentProps<'div'>) {
  return (
    <div data-video-theater="" className={style.layout}>
      <WatchMediaProvider>
        <div {...props} />
      </WatchMediaProvider>
    </div>
  );
}
