import type { ListOrderTask } from '@rezics/operations/inference';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { HandoffExchange } from '../../../ai/handoff';
import { useHostedSession } from '../../../ai/hosted-access';
import { HostedReview, HostedReviewActive, usePaymentPending, type HostedSession } from '../../../ai/hosted-review';
import { m } from '../../../paraglide/messages.js';
import { useAIVisibility } from '../../../settings/ai-display';
import { listOrderTask, readHostedOrder, type ListContext, type ListOrder } from './list-order';

type Selection = {
  context: ListContext;
  current: () => boolean;
  verify: () => Promise<'ready' | 'changed' | 'failed'>;
  onReview: (order: ListOrder) => void;
};

const action = 'ui-control h-auto max-w-full justify-self-start py-2 text-start whitespace-normal';

export function ListOrderExchange({
  viewer,
  titles,
  children,
  ...selection
}: Selection & { viewer: string | null | undefined; titles: ReactNode; children: ReactNode }) {
  const { context, current, onReview } = selection;
  const shown = useAIVisibility('hosted');
  const access = useHostedSession(viewer ?? undefined, !!viewer && shown);
  const [offer, setOffer] = useState<{ key: string; task: ListOrderTask | null }>();
  const [brief, setBrief] = useState('');
  const [active, setActive] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const privacy = useRef<HTMLParagraphElement>(null);
  const available = !!viewer && access && access.session.accountId === viewer;
  const opened = available && offer && offer.key === access.key && ((shown && access.admitted) || active);

  useLayoutEffect(() => {
    if (offer && !opened) setOffer(undefined);
    if (!offer && brief) {
      (opener.current ?? privacy.current)?.focus();
      setBrief('');
    }
  }, [offer, opened, brief]);

  if (opened && offer && access) {
    return (
      <HostedReviewActive value={{ setActive, admitted: access.admitted }}>
        <PaidOrder
          {...selection}
          task={offer.task}
          session={access.session}
          shown={shown}
          admitted={access.admitted}
          back={() => setOffer(undefined)}
        />
      </HostedReviewActive>
    );
  }

  return (
    <>
      {titles}
      <p ref={privacy} tabIndex={-1} className="text-muted-foreground outline-none">
        {m.ai_handoff_list_privacy()}
      </p>
      <HandoffExchange
        context={context}
        current={current}
        initialRequest={brief}
        option={(request) =>
          shown &&
          available &&
          access?.confirmed && (
            <Button
              type="button"
              variant="outline"
              className={action}
              ref={opener}
              onClick={() => {
                if (!current() || !access.session.current()) return;
                setBrief(request);
                setOffer({
                  key: access.key,
                  task: listOrderTask(context, request, crypto.randomUUID().replaceAll('-', '')),
                });
              }}
            >
              {m.ai_handoff_list_hosted()}
            </Button>
          )
        }
        onReview={(proposal) => {
          if (current() && proposal.kind === 'list') onReview(proposal.order);
        }}
      />
      {children}
    </>
  );
}

function PaidOrder({
  context,
  current,
  verify,
  onReview,
  task,
  session,
  shown,
  admitted,
  back,
}: Selection & {
  task: ListOrderTask | null;
  session: HostedSession;
  shown: boolean;
  admitted: boolean;
  back: () => void;
}) {
  const pending = usePaymentPending();
  const [order, setOrder] = useState<ListOrder>();
  const [error, setError] = useState<string>();
  const [checking, setChecking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const visible = useRef(shown);
  const sent = useRef(false);
  const preview = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    visible.current = shown;
  }, [shown]);
  useLayoutEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
    return () => preview.current?.abort();
  }, []);

  const live = () => current() && session.current();
  async function checked(signal: AbortSignal) {
    const evidence = await verify();
    if (signal.aborted || !live()) return false;
    if (evidence === 'ready') return true;
    setError(evidence === 'changed' ? m.ai_handoff_list_changed() : m.ai_handoff_list_failed());
    return false;
  }

  // Re-read the bounded list window before disclosing text or spending. A lost reply may
  // only reuse the original approval, even if new offers have since been hidden.
  const request: HostedSession['request'] = async (command, signal) => {
    if (!(await checked(signal)) || (!visible.current && !sent.current)) return { kind: 'unavailable' };
    if (command.kind === 'run') sent.current = true;
    return session.request(command, signal);
  };

  async function review() {
    if (!order || preview.current || !live()) return;
    const controller = new AbortController();
    preview.current = controller;
    setChecking(true);
    setError(undefined);
    try {
      if (await checked(controller.signal)) {
        const result = await session.request({ kind: 'access' }, controller.signal).catch(() => null);
        if (controller.signal.aborted || !live()) return;
        if (result?.kind === 'available') onReview(order);
        else setError(m.ai_hosted_unavailable());
      }
    } finally {
      preview.current = null;
      if (!controller.signal.aborted) setChecking(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-3">
      <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 font-semibold outline-none">
        {m.ai_hosted_title()}
      </h3>
      {task ? (
        <>
          <p className="text-muted-foreground">{m.ai_handoff_list_hosted_privacy()}</p>
          <p dir="auto" className="max-h-32 overflow-auto whitespace-pre-wrap">
            {task.request}
          </p>
          <ol className="grid max-h-40 gap-1 overflow-auto">
            {task.items.map(({ number, title }) => (
              <li key={number}>
                {number}. <bdi>{title}</bdi>
              </li>
            ))}
          </ol>
          <HostedReview
            accountId={session.accountId}
            current={live}
            request={request}
            task={task}
            unavailableMessage={error}
            accept={(text) => {
              const proposal = readHostedOrder(task, context.revision, text);
              if (!proposal || !live()) return false;
              setOrder(proposal);
              return true;
            }}
          />
          {order && error && <p role="alert">{error}</p>}
        </>
      ) : (
        <p role="alert">{m.ai_handoff_list_hosted_invalid()}</p>
      )}
      {!pending && (
        <div className="flex flex-wrap gap-2 border-t pt-2">
          {order && admitted && (
            <Button type="button" className={action} disabled={checking} onClick={() => void review()}>
              {checking ? m.ai_handoff_list_checking() : m.feeds_ai_apply()}
            </Button>
          )}
          <Button type="button" variant="ghost" className={action} onClick={back}>
            {m.ai_handoff_list_hosted_back()}
          </Button>
        </div>
      )}
    </div>
  );
}
