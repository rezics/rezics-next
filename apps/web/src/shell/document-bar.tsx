import { createContext, useContext, useState, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { useSidebar } from '@rezics/ui/shadcn/sidebar';
import { Button } from '@rezics/ui/shadcn/button';
import { Grid2X2, PanelLeft, X } from 'lucide-react';
import { m } from '../paraglide/messages.js';

export const DocumentBarHost = createContext<HTMLDivElement | null>(null);

/** A full-page writer uses the existing product header. Embedded writers keep their own local bar. */
export function DocumentBar({ children, fullPage }: { children: ReactNode; fullPage: boolean }) {
  const host = useContext(DocumentBarHost);
  return fullPage && host ? createPortal(children, host) : children;
}

export function DocumentBarSlot({ target, navigation }: { target: Ref<HTMLDivElement>; navigation: boolean }) {
  const { open, toggleSidebar } = useSidebar();
  const [expanded, setExpanded] = useState(false);
  return (
    <div data-shell-document-slot data-expanded-apps={expanded || undefined}>
      {navigation && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="ui-touch-target max-md:hidden"
          aria-label={open ? m.shell_collapse_navigation() : m.shell_expand_navigation()}
          aria-controls="shell-navigation"
          aria-expanded={open}
          onClick={toggleSidebar}
        >
          <PanelLeft aria-hidden />
        </Button>
      )}
      <div data-shell-document-bar ref={target} />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="ui-touch-target md:hidden"
        aria-label={m.shell_navigation()}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && expanded) {
            event.preventDefault();
            setExpanded(false);
          }
        }}
      >
        {expanded ? <X aria-hidden /> : <Grid2X2 aria-hidden />}
      </Button>
    </div>
  );
}
