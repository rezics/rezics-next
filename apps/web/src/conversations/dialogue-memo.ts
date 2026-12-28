import { useRouter } from '@tanstack/react-router';
import { documentVersion, normalizeDocument, withDocumentIds, type DocumentNode } from '@rezics/document';
import { useLayoutEffect, useRef, useState } from 'react';
import { memoChange, type MemoIntent } from '../knowledge/memo';
import { useMemoAccess } from '../knowledge/memo-access';
import { memoOwner, openSavedMemo } from '../knowledge/memo-return';
import { m } from '../paraglide/messages.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { failure } from './common';
import { checkedAnswer, keepAnswer, type Answer, type SavedSource } from './draft-answer';
import { dialogueMemoCopy } from './dialogue-memo-copy';

export type MemoSection = { heading: string; body: string };

function create(title: string, lead: string, sections: MemoSection[]) {
  const content: DocumentNode[] = [];
  function heading(text: string, level: number) {
    content.push({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] });
  }
  function paragraphs(body: string) {
    for (const text of body.split('\n')) {
      // A long run of newlines can exceed the memo byte limit in empty blocks alone.
      if (content.length >= 32_768) throw new Error('Too many paragraphs');
      content.push({ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) });
    }
  }
  heading(title.trim(), 2);
  if (lead.trim()) paragraphs(lead);
  for (const section of sections) {
    heading(section.heading, 3);
    paragraphs(section.body);
  }
  const body = normalizeDocument({
    version: documentVersion,
    profile: 'text',
    doc: withDocumentIds({ type: 'doc', content }),
  });
  return memoChange({ kind: 'create', body });
}

type Attempt = { owner: string; title: string; answer?: Answer | undefined } & (
  | { intent: MemoIntent }
  | { memoId: string }
);

/** Keep the exact write above both review steps, even if the writer closes the dialog. */
export function useDialogueMemo(source?: SavedSource) {
  const router = useRouter();
  const { access, owner, retired, client, value, locale, viewer } = useMemoAccess(false);
  const [attempt, remember] = useState<Attempt>();
  const [busy, wait] = useState(false);
  const [error, report] = useState('');
  const sending = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const last = attempt?.owner === owner ? attempt : undefined;
  const retry = last && 'intent' in last ? last : undefined;
  const saved = last && 'memoId' in last ? last : undefined;
  useAuthoringDeparture(!!retry || busy, !!retry || busy, 'dialogue-memo');
  if (!access || owner === retired || !access.can('create') || !access.can('read')) return;
  const copy = dialogueMemoCopy[locale];

  async function send(draft?: { title: string; lead: string; sections: MemoSection[]; answer?: Answer | undefined }) {
    if (sending.current || !access?.current() || !access.can('create') || saved) return;
    sending.current = true;
    wait(true);
    report('');
    try {
      let request = retry;
      if (!request) {
        if (!draft?.title.trim() || !draft.sections.length) return;
        let change;
        try {
          change = create(draft.title, draft.lead, draft.sections);
        } catch {
          return report(copy.large);
        }
        if (draft.answer) {
          if (!viewer || !source || draft.answer.id !== source.id || draft.answer.revisionId !== source.revisionId)
            return report(failure('stale'));
          const result = await checkedAnswer(viewer, draft.answer);
          if (!mounted.current || !access.current()) return;
          if (!result.ok) return report(failure(result.reason));
        }
        const prepared = await access.prepare();
        if (!mounted.current || !access.current()) return;
        if (prepared.state !== 'ready') return report(m.knowledge_private_unavailable());
        request = {
          owner,
          title: draft.title.trim(),
          answer: draft.answer,
          intent: { change, binding: { ...prepared.binding, idempotencyKey: crypto.randomUUID() } },
        };
      }
      const result = await access.write(request.intent);
      if (!mounted.current || !access.current()) return;
      if (result.state === 'acknowledged') {
        if (request.answer) keepAnswer(client, access.current, result.receipt, request.answer);
        remember({ owner, title: request.title, memoId: result.receipt.memoId });
      } else if (retry || result.state === 'uncertain') {
        remember(request);
      } else {
        report(result.state === 'unavailable' ? m.knowledge_private_unavailable() : m.knowledge_memo_rejected());
      }
    } finally {
      sending.current = false;
      wait(false);
    }
  }
  return {
    source,
    busy,
    error,
    copy,
    send,
    saved,
    retry,
    reset: () => {
      if (!retry && !sending.current) {
        remember(undefined);
        report('');
      }
    },
    open: () =>
      saved &&
      openSavedMemo(router, client, locale, memoOwner(value.observation?.id, locale), access.current, saved.memoId),
  };
}

export type DialogueMemo = NonNullable<ReturnType<typeof useDialogueMemo>>;
