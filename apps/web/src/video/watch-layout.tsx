import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { SequenceContext, SequenceProvider } from './sequence-panel';
import { moveSurface } from './watch-surface';
import style from './watch-layout.module.css';

const Rail = createContext<HTMLDivElement | null>(null);

export function useWatchTime() {
  return useContext(SequenceContext)?.stage?.time;
}

/** Keep the mounted reader and its search state when the shelf moves below the picture. */
export function WatchTools({ children }: { children: ReactNode }) {
  const rail = useContext(Rail);
  const local = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLDivElement>();
  useLayoutEffect(() => {
    const slot = local.current;
    if (!slot) return;
    const element = slot.ownerDocument.createElement('div');
    const target = () => (rail?.getClientRects().length ? rail : slot);
    const place = () => moveSurface(element, target());
    place();
    setHost(element);
    // Moving the reader changes the rail's height. Let the current resize delivery finish first.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      if (element.parentElement !== target()) frame = requestAnimationFrame(place);
    });
    if (rail) observer.observe(rail);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      element.remove();
    };
  }, [rail]);
  return (
    <div ref={local} className={style.local}>
      {host && createPortal(children, host)}
    </div>
  );
}

type Props = ComponentProps<'div'> & { recommendations?: ReactNode; more?: ReactNode };

export function WatchLayout({ children, recommendations, more, ...props }: Props) {
  const [rail, setRail] = useState<HTMLDivElement | null>(null);
  return (
    <div data-video-theater="" className={style.layout}>
      <SequenceProvider>
        <div {...props}>
          {recommendations ? (
            <Rail value={rail}>
              <div className={style.columns}>
                <div className={style.main}>
                  {children}
                  <div className={style.more}>{more}</div>
                </div>
                <div className={style.rail} data-slot="watch-rail">
                  <div ref={setRail} className={style.tools} />
                  {recommendations}
                </div>
              </div>
            </Rail>
          ) : (
            <>
              {children}
              {more}
            </>
          )}
        </div>
      </SequenceProvider>
    </div>
  );
}
