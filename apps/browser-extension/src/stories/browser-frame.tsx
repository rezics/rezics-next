import { useState, type ReactNode } from 'react';
import { Globe, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import './browser-frame.css';

/** A local page and the actual side panel keep their state while the reviewer adjusts the space. */
export function BrowserFrame({ url, site, children }: { url: string; site: ReactNode; children?: ReactNode }) {
  const [visible, show] = useState(true);
  const address = new URL(url);
  const paired = children != null;
  return (
    <div className="example-browser">
      <div className="example-chrome">
        <span className="example-address" title={url}>
          <Globe size={15} aria-hidden />
          <span>
            <strong>{address.host}</strong>
            {address.pathname}
            {address.search}
            {address.hash}
          </span>
        </span>
        {paired && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={visible ? 'Hide side panel' : 'Show side panel'}
            aria-expanded={visible}
            onClick={() => show(!visible)}
          >
            {visible ? <PanelRightClose /> : <PanelRightOpen />}
          </Button>
        )}
      </div>
      <div className="example-content" data-paired={paired && visible}>
        <section className="example-site" tabIndex={0} aria-label={'Example page on ' + address.host}>
          {site}
        </section>
        {paired && (
          <aside className="example-panel" aria-label="Connect side panel" hidden={!visible}>
            {children}
          </aside>
        )}
      </div>
    </div>
  );
}
