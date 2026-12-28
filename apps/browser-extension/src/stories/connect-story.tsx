import { useLayoutEffect, useMemo, useState, type MouseEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import mark from '@rezics/ui/brand/rezics.svg?url';
import { Connect, type ConnectProps, type Intent } from '../connect';
import { CaptureProvider, type CaptureServices } from '../capture/services';
import { ConversationProvider, type ConversationServices } from '../conversation-services';
import { createCapture } from './capture/runtime';
import { createConversations } from './conversations/runtime';
import { useRecord } from './record';

type Props = Pick<ConnectProps, 'workspace' | 'clipLibrary' | 'section' | 'library' | 'capture' | 'account'> & {
  captureServices?: CaptureServices;
  conversations?: ConversationServices;
  pending?: Intent['action'];
};

function idle() {}

function Workspace({
  account,
  device,
  id,
  close,
  clips,
}: {
  account?: ConnectProps['account'];
  device: ConversationServices;
  id?: string;
  close: () => void;
  clips?: boolean;
}) {
  const [services] = useState<ConversationServices>(() => {
    let pending = id;
    return {
      ...device,
      takeSavedId() {
        const requested = pending;
        pending = undefined;
        return requested;
      },
    };
  });
  useLayoutEffect(() => {
    const position = window.scrollY;
    window.scrollTo(0, 0);
    return () => window.scrollTo(0, position);
  }, []);
  return (
    <ConversationProvider value={services}>
      <div className="demo-workspace">
        <Button variant="outline" size="sm" onClick={close} autoFocus>
          <ArrowLeft /> Back to side panel
        </Button>
      </div>
      <Connect account={account} workspace={!clips} clipLibrary={clips} mark={mark} openWorkspace={idle} />
    </ConversationProvider>
  );
}

/** Share saved records across two views without copying temporary imports into the workspace. */
export function ConnectStory({ captureServices, conversations, pending, ...props }: Props) {
  const record = useRecord();
  const device = useMemo(() => conversations ?? createConversations(record), [conversations, record]);
  const tab = useMemo(() => captureServices ?? createCapture(record), [captureServices, record]);
  const [workspace, show] = useState<{ id?: string; from: Element | null; clips?: boolean }>();
  const subscribe = useMemo<ConnectProps['subscribe']>(() => {
    if (!pending) return;
    return (receive) => {
      receive({ tabId: 1, action: pending, time: 1 });
      return idle;
    };
  }, [pending]);

  function openSaved(event: MouseEvent) {
    const link = event.target instanceof Element ? event.target.closest('a') : null;
    const id = /^\.\/index\.html\?workspace#saved=([a-f0-9]{64})$/.exec(link?.getAttribute('href') ?? '')?.[1];
    const clips = link?.getAttribute('href') === './index.html?clips';
    if (!id && !clips) return;
    event.preventDefault();
    show({ id, from: link, clips });
  }

  return (
    <ConversationProvider value={device}>
      <CaptureProvider value={tab}>
        <div
          className={props.workspace || props.clipLibrary ? undefined : 'demo-side-panel'}
          hidden={!!workspace}
          onClick={openSaved}
          onAuxClick={openSaved}
        >
          <Connect
            {...props}
            mark={mark}
            openWorkspace={() => show({ from: document.activeElement })}
            subscribe={subscribe}
          />
        </div>
        {workspace && (
          <Workspace
            account={props.account}
            device={device}
            id={workspace.id}
            clips={workspace.clips}
            close={() => {
              show(undefined);
              const origin = workspace.from;
              if (origin instanceof HTMLElement) requestAnimationFrame(() => origin.focus());
            }}
          />
        )}
      </CaptureProvider>
    </ConversationProvider>
  );
}
