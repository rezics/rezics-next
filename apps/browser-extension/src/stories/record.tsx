import { createContext, useCallback, useContext, useState, type MouseEvent, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { X } from 'lucide-react';

const Recorder = createContext<((message: string) => void) | null>(null);

export function useRecord() {
  const record = useContext(Recorder);
  if (!record) throw new Error('Mount a browser story inside PreviewActions.');
  return record;
}

/** Everything here lives for one mounted story. A simulated handoff never leaves the preview. */
export function PreviewActions({ children, workspace }: { children: ReactNode; workspace: boolean }) {
  const [receipt, show] = useState('');
  const record = useCallback((message: string) => show(message.slice(0, 240)), []);
  function previewLink(event: MouseEvent) {
    if (event.defaultPrevented) return;
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
    const href = anchor?.getAttribute('href');
    if (!href || href.startsWith('#')) return;
    event.preventDefault();
    record('Open ' + href);
  }
  return (
    <Recorder.Provider value={record}>
      <div
        className="browser-demo"
        data-workspace={workspace}
        onClick={previewLink}
        onAuxClick={previewLink}
        onDropCapture={(e) => e.preventDefault()}
      >
        {children}
        <div className="demo-receipt" role="status">
          {receipt && (
            <>
              <span>Preview only · {receipt}</span>
              <Button variant="ghost" size="icon-sm" aria-label="Dismiss preview action" onClick={() => show('')}>
                <X />
              </Button>
            </>
          )}
        </div>
      </div>
    </Recorder.Provider>
  );
}
