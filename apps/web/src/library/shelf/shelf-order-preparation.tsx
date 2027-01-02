import { useLayoutEffect, useRef, useState } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { ShelfTitlePreparationReceipt as Receipt } from './personal-library-server';

const limit = 8;

export class ShelfOrderPreparationSteps {
  private retryKey: string | null = null;

  async run(prepare: (key: string) => Promise<Receipt>) {
    const key = this.retryKey ?? crypto.randomUUID();
    this.retryKey = key;
    const receipt = await prepare(key);
    if (
      (receipt?.installation !== 'pending' && receipt?.installation !== 'installed') ||
      !Number.isSafeInteger(receipt.prepared) ||
      receipt.prepared < 0 ||
      receipt.prepared > 100
    )
      throw new Error('Invalid shelf preparation receipt');
    this.retryKey = null;
    return receipt;
  }
}

type Step = { number: number };

export function ShelfOrderPreparation({
  order,
  isCurrent,
  prepare,
  refresh,
}: {
  order: 'title' | 'personalScore';
  isCurrent: () => boolean;
  prepare: (key: string) => Promise<Receipt>;
  refresh: () => Promise<void>;
}) {
  const [steps] = useState(() => new ShelfOrderPreparationSteps());
  const [progress, setProgress] = useState<{ step: number; receipt: Receipt } | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [failure, setFailure] = useState<'step' | 'page' | null>(null);
  const [sending, setSending] = useState(false);
  const [pausing, setPausing] = useState(false);
  const active = useRef<Step | null>(null);
  const paused = useRef<Step | null>(null);
  useLayoutEffect(
    () => () => {
      active.current = null;
    },
    [],
  );
  const installed = progress?.receipt.installation === 'installed';
  const title = order === 'title';

  // Only the outstanding key can be retried. Pending with zero prepared keys
  // is a normal acknowledgement during generation cleanup.
  useVisibleRead(step, step ? 0 : null, () => {
    if (!step || paused.current === step || !isCurrent()) return;
    active.current = step;
    setSending(true);
    void steps
      .run(prepare)
      .then(
        (receipt) => {
          if (active.current !== step || !isCurrent()) return;
          setProgress({ step: step.number, receipt });
          setStep(
            receipt.installation === 'pending' && paused.current !== step && step.number < limit
              ? { number: step.number + 1 }
              : null,
          );
        },
        () => {
          if (active.current !== step || !isCurrent()) return;
          setStep(null);
          setFailure('step');
        },
      )
      .finally(() => {
        if (active.current !== step) return;
        active.current = null;
        setPausing(false);
        setSending(false);
      });
  });

  // Once installed only a current page read can establish availability.
  useVisibleRead(progress, installed && !failure ? 0 : null, () => {
    if (!isCurrent()) return;
    void refresh().catch(() => {
      if (isCurrent()) setFailure('page');
    });
  });

  function action() {
    if (!isCurrent()) return;
    if (step) {
      paused.current = step;
      if (sending) setPausing(true);
      else setStep(null);
    } else if (failure === 'page') setFailure(null);
    else if (!sending && !installed) {
      setFailure(null);
      setStep({ number: 1 });
    }
  }

  const label =
    failure === 'page'
      ? m.library_window_retry()
      : failure === 'step'
        ? m.library_title_prepare_retry()
        : step
          ? m.library_shelf_prepare_pause()
          : progress
            ? m.library_title_prepare_next()
            : title
              ? m.library_title_prepare_start()
              : m.library_score_prepare_start();

  return (
    <section
      className="flex min-w-0 flex-col items-start gap-3"
      data-shelf-title-state={title ? 'preparing' : undefined}
      data-shelf-score-state={title ? undefined : 'preparing'}
    >
      <p role="status">
        {failure === 'page'
          ? m.error_message()
          : failure === 'step'
            ? m.library_title_prepare_uncertain()
            : installed
              ? m.library_title_prepare_running()
              : progress
                ? m.library_shelf_prepare_progress({ step: progress.step, prepared: progress.receipt.prepared })
                : step
                  ? m.library_title_prepare_running()
                  : m.library_shelf_prepare_limit({ steps: limit })}
      </p>
      {(!installed || failure === 'page') && (
        <Button
          type="button"
          className="ui-control"
          variant="outline"
          disabled={!isCurrent() || pausing}
          onClick={action}
        >
          {label}
        </Button>
      )}
    </section>
  );
}
