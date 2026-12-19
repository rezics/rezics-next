import { downloadConversation } from '../conversations/download';
import { fromPlainText } from '@rezics/document';
import { judgmentInstruction, type BenchmarkDetail, type BenchmarkEvidence } from '@rezics/document/benchmarks';
import { parseConversation, type Conversation } from '@rezics/document/conversation';
import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { studioHref } from '../conversations/addresses';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { href, link, row } from './shared';

function exchange(detail: BenchmarkDetail, task: number, answers: BenchmarkEvidence[]): Conversation {
  const item = detail.tasks[task]!;
  const instruction = detail.mode === 'judgment' ? judgmentInstruction : detail.instruction;
  const body = instruction ? instruction + '\n\n' + item.input : item.input;
  const source = new URL(href({ id: detail.id }), window.location.origin).href;
  return parseConversation({
    version: 'rezics-conversation-v1',
    title: detail.title + ' · ' + detail.version,
    source,
    subjectIds: [...new Set([detail.subjectId, ...(item.workId ? [item.workId] : [])])],
    participants: [
      { id: 'task', kind: 'unknown', displayName: detail.title },
      ...answers.map((a, i) => ({ id: 'model' + i, kind: 'agent', displayName: a.provider, subjectId: a.releaseId })),
    ],
    messages: [
      {
        id: 'prompt',
        participantId: 'task',
        body: fromPlainText(body),
        references: [{ title: detail.title, url: source }],
      },
      ...answers.map(({ releaseId, output, source, durationMs, inputTokens, outputTokens, provider, origin }, i) => ({
        id: 'answer' + i,
        participantId: 'model' + i,
        parentId: 'prompt',
        body: fromPlainText(output),
        generation: {
          modelReleaseSubjectId: releaseId,
          provenance: origin === 'declared' ? 'declared' : 'imported',
          ...(durationMs !== undefined ? { durationMs } : {}),
          ...(inputTokens !== undefined ? { inputTokens } : {}),
          ...(outputTokens !== undefined ? { outputTokens } : {}),
        },
        ...(source ? { references: [{ title: provider, url: source }] } : {}),
      })),
    ],
  });
}

// Export only the selected, already disclosed turns. Re-publication stays in Studio's review flow.
export function ExportAnswers({
  detail,
  task,
  answers,
}: {
  detail: BenchmarkDetail;
  task: number;
  answers: BenchmarkEvidence[];
}) {
  const [error, setError] = useState(false);
  function download() {
    setError(false);
    try {
      downloadConversation(exchange(detail, task, answers));
    } catch {
      setError(true);
    }
  }
  if (detail.mode === 'reported') return null;
  return (
    <div className={row}>
      <Button variant="outline" size="sm" type="button" onClick={download}>
        {m.conversation_export()}
      </Button>
      <a className={link} href={studioHref(getLocale())}>
        {m.conversation_import()}
      </a>
      {error && <p role="alert">{m.conversation_invalid()}</p>}
    </div>
  );
}
