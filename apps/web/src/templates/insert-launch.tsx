import type { TemplateSource } from '@rezics/document/template-library';
import type { SubjectBoard } from '@rezics/document';
import type { EditorExtensionTools } from '@rezics/editor';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { useLocation } from '@tanstack/react-router';
import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { BookCopyIcon } from 'lucide-react';
import { createContext, lazy, Suspense, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { browserObservation } from '../session';
import { templateIntent } from '../threads/template-intent';
import { useTemplateMode } from './api';

const Contents = lazy(() => import('./insert').then(({ TemplateContents }) => ({ default: TemplateContents })));
type Invitation = { source: TemplateSource; inputs?: Record<string, unknown> };
const Pending = createContext<(Invitation & { dismiss: () => void }) | null>(null);
const transfers = new WeakMap<QueryClient, Invitation & { retire: () => void }>();

/** Only the current tab and reader may carry answers across a single navigation. Never put them in history. */
export function transferAnswers(client: QueryClient, value: Invitation) {
  transfers.get(client)?.retire();
  const owner = browserObservation(client);
  if (owner.getSnapshot().state !== 'signed-in' || !value.inputs) return;
  const retire = () => {
    if (transfers.get(client)?.retire !== retire) return;
    transfers.delete(client);
    clearTimeout(expiry);
    release();
  };
  const release = owner.subscribeRetirement(retire);
  const expiry = setTimeout(retire, 45_000);
  transfers.set(client, { ...value, retire });
  return retire;
}

/** The URL identifies a version. A fresh authenticated read and an explicit insertion still have to succeed. */
export function NewPostTemplate({ placeId, children }: { placeId: string; children: ReactNode }) {
  const client = useContext(QueryClientContext);
  const hash = useLocation({ select: (location) => location.hash });
  const [pending, set] = useState<Invitation | null>(() => {
    if (!client || placeId !== PAGE_GLOBAL_CONTEXT || typeof window === 'undefined') return null;
    const source = templateIntent(hash);
    if (!source) return null;
    const transfer = transfers.get(client);
    if (transfer?.source.id === source.id && transfer.source.revision === source.revision && transfer.inputs)
      return { source, inputs: transfer.inputs };
    return { source };
  });
  useLayoutEffect(() => {
    if (!client) return;
    transfers.get(client)?.retire();
    if (pending) return browserObservation(client).subscribeRetirement(() => set(null));
  }, [client, pending]);
  return (
    <Pending.Provider value={pending ? { ...pending, dismiss: () => set(null) } : null}>{children}</Pending.Provider>
  );
}

type Props = { tools: EditorExtensionTools; board?: never } | { board: SubjectBoard; tools?: never };

export function TemplateLaunch(props: Props) {
  const intent = useContext(Pending);
  const source = props.tools ? intent?.source : undefined;
  const triggered = props.tools?.shortcut === '/template';
  const [open, setOpen] = useState(false);
  const dismissRef = useRef<(() => void) | null>(null);
  const mode = useTemplateMode();
  const label = props.board ? m.tpl_post_save_board() : m.tpl_gallery_title();
  function close() {
    if (source) intent?.dismiss();
    if (triggered) props.tools?.dismiss();
    setOpen(false);
  }
  if (mode !== 'active' && !open && !source && !triggered) return null;
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-haspopup="dialog"
        title={props.tools ? label + ' · /template' : label}
        className="ui-control-sm"
        onClick={() => setOpen(true)}
      >
        <BookCopyIcon aria-hidden />
        {label}
      </Button>
      {open || source || triggered ? (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next) (dismissRef.current ?? close)();
          }}
        >
          <DialogContent
            className="max-h-[92dvh] min-w-0 overflow-auto overscroll-contain rounded-2xl p-4 sm:max-w-4xl sm:p-6"
            onKeyDown={(event) => event.stopPropagation()}
          >
            <DialogTitle className="pe-8">{label}</DialogTitle>
            <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
              <Contents
                {...props}
                dismissRef={dismissRef}
                source={source}
                initial={source ? intent?.inputs : undefined}
                close={close}
              />
            </Suspense>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
