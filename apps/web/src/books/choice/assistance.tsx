import { previewFacts, type ChoiceEvidence, type ReadingTaste } from '@rezics/client/reading-choice';
import {
  BookPreviewReplySchema,
  ReadingPlanReplySchema,
  inferenceReplyLimit,
  isInferenceTask,
  readBookAnswer,
} from '@rezics/operations/inference';
import type { ReadingPlan } from '@rezics/operations/reading-choice';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useLayoutEffect, useRef, useState } from 'react';
import { usePaymentPending } from '../../ai/hosted-review';
import { ModelExchange } from '../../ai/model-exchange';
import { signalCopy } from '../../library/reading-signals/copy';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useAIVisibility } from '../../settings/ai-display';
import { parseTemplateJson } from '../../templates/portable';
import { choiceCopy } from './copy';
import type { ChoicePort } from './port';

const ticket = () => crypto.randomUUID().replaceAll('-', '');
const action = 'ui-control h-auto max-w-full whitespace-normal py-2 text-start';
const answer = (text: string) => (text.length > inferenceReplyLimit ? null : parseTemplateJson(text));

export function Interpret({
  request,
  review,
  current,
}: {
  request: string;
  review: (plan: ReadingPlan, mode: 'personal' | 'hosted') => void;
  current: () => boolean;
}) {
  const [key] = useState(ticket);
  const task = { purpose: 'book_plan' as const, ticket: key, request };
  if (!isInferenceTask(task)) return null;
  const accept = (mode: 'personal' | 'hosted') => (text: string) => {
    const result = readBookAnswer(task, answer(text));
    if (!result || !('plan' in result) || !current()) return false;
    review(result.plan, mode);
    return true;
  };
  return (
    <ModelExchange
      task={task}
      constraint={ReadingPlanReplySchema}
      accept={accept('personal')}
      acceptHosted={accept('hosted')}
    />
  );
}

function PreviewAnswer({ row, request, current }: { row: ChoiceEvidence; request: string; current: () => boolean }) {
  const [key] = useState(ticket);
  const [preview, setPreview] = useState('');
  const answerRef = useRef<HTMLParagraphElement>(null);
  const [revisit, setRevisit] = useState(false);
  const pending = usePaymentPending();
  const book = previewFacts(row);
  const copy = choiceCopy[getLocale()];
  if (!book) return null;
  const task = { purpose: 'book_preview' as const, ticket: key, request, book };
  if (!isInferenceTask(task)) return null;
  const accept = (hosted: boolean) => (text: string) => {
    const result = readBookAnswer(task, answer(text));
    if (!result || !('preview' in result) || !current()) return false;
    setPreview(result.preview);
    setRevisit(hosted);
    requestAnimationFrame(() => {
      if (!current()) return;
      answerRef.current?.focus({ preventScroll: true });
      answerRef.current?.scrollIntoView({ block: 'center' });
    });
    return true;
  };
  return (
    <div className="grid min-w-0 gap-3">
      <p className="text-muted-foreground">{copy.previewHint}</p>
      {preview && !pending && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className={action + ' justify-self-start'}
          aria-expanded={revisit}
          onClick={() => setRevisit(!revisit)}
        >
          {copy.exchange}
        </Button>
      )}
      <div hidden={!!preview && !revisit && !pending}>
        <ModelExchange
          task={task}
          constraint={BookPreviewReplySchema}
          accept={accept(false)}
          acceptHosted={accept(true)}
        />
      </div>
      {preview && (
        <p ref={answerRef} tabIndex={-1} role="status" className="border-s-2 ps-3 whitespace-pre-wrap wrap-anywhere">
          <strong className="block">
            <bdi>{book.title}</bdi>
          </strong>
          <bdi>{preview}</bdi>
        </p>
      )}
    </div>
  );
}

export function BookPreview({ row, intent, current }: { row: ChoiceEvidence; intent: string; current: () => boolean }) {
  const copy = choiceCopy[getLocale()];
  const shown = useAIVisibility('introductions');
  const pending = usePaymentPending();
  // Keep this book's mounted exchange, answer and receipt when the reader folds it or changes Display elsewhere.
  const [opened, setOpened] = useState(false);
  const [request, setRequest] = useState(intent);
  if (!row.book.title?.trim() || (!shown && !opened)) return null;
  return (
    <details
      className="min-w-0"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <NativeDisclosureSummary className="ui-touch-target w-full py-1 font-medium">
        {copy.preview}
      </NativeDisclosureSummary>
      {opened && (
        <div className="grid gap-2 pb-3">
          <Textarea
            value={request}
            readOnly={pending}
            placeholder={copy.request}
            aria-label={copy.request}
            autoComplete="off"
            maxLength={1000}
            onChange={(event) => setRequest(event.currentTarget.value)}
          />
          {request.trim() && <PreviewAnswer key={request} row={row} request={request.trim()} current={current} />}
        </div>
      )}
    </details>
  );
}

export function TasteSuggestion({
  load,
  current,
  apply,
}: {
  load: NonNullable<ChoicePort['taste']>;
  current: () => boolean;
  apply: (suggestion: ReadingTaste) => void;
}) {
  const locale = getLocale();
  const labels = signalCopy[locale];
  const copy = choiceCopy[locale];
  const [year, setYear] = useState(() => String(new Date().getFullYear()));
  const [result, setResult] = useState<ReadingTaste | 'loading' | 'failed'>();
  const task = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => task.current?.abort(), []);
  const cancel = () => {
    task.current?.abort();
    task.current = null;
    setResult(undefined);
  };
  async function read() {
    if (task.current || !current()) return;
    const controller = new AbortController();
    task.current = controller;
    setResult('loading');
    try {
      const suggestion = await load(Number(year), controller.signal);
      if (!controller.signal.aborted && current()) setResult(suggestion);
    } catch {
      if (!controller.signal.aborted && current()) setResult('failed');
    } finally {
      if (task.current === controller) task.current = null;
    }
  }
  return (
    <NativeDisclosure
      label={copy.taste}
      onToggle={(event) => {
        if (!event.currentTarget.open) cancel();
      }}
    >
      <div className="grid gap-2 text-sm">
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1">
            {copy.year}
            <Input
              className="w-24"
              inputMode="numeric"
              maxLength={4}
              value={year}
              onChange={(e) => {
                cancel();
                setYear(e.currentTarget.value);
              }}
            />
          </label>
          {result === 'loading' ? (
            <Button type="button" variant="outline" onClick={cancel}>
              {m.action_cancel()}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              className={action}
              disabled={!/^[1-9]\d{0,3}$/.test(year)}
              onClick={() => void read()}
            >
              {copy.reviewYear}
            </Button>
          )}
        </div>
        {result === 'loading' && <p role="status">{m.candidate_loading()}</p>}
        {result === 'failed' && <p role="alert">{copy.failed}</p>}
        {result && typeof result !== 'string' && (
          <>
            <p>
              {copy.answers} · {result.basedOn.toLocaleString(locale)}
            </p>
            <p>
              {labels.moods} ({result.moodAnswers.toLocaleString(locale)}) ·{' '}
              {result.moods.map((value) => labels[value]).join(' · ') || copy.noPattern}
            </p>
            <p>
              {labels.pace} ({result.paceAnswers.toLocaleString(locale)}) ·{' '}
              {result.pace ? labels[result.pace] : copy.noPattern}
            </p>
            <p className="text-muted-foreground">{copy.pattern}</p>
            {(!!result.moods.length || result.pace) && (
              <Button
                type="button"
                variant="outline"
                className={action + ' justify-self-start'}
                onClick={() => apply(result)}
              >
                {copy.applyTaste}
              </Button>
            )}
          </>
        )}
      </div>
    </NativeDisclosure>
  );
}
