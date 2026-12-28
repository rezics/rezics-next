import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MemoChange, MemoIntent, MemoReceipt } from './memo';
import type { MemoOperations } from './memo-workspace';
import { changeCheck, newChecklist, readTaskSource, type Check } from './memo-tasks-model';

export type TaskWriter = {
  operations: MemoOperations;
  protectedIds: (string | undefined)[];
  onGuard: (risk: 'draft' | 'pending' | null) => void;
  onSaved: (receipt: MemoReceipt, created: boolean) => void;
};

type Toggle = Check & { settle: (receipt?: MemoReceipt) => void };
type Attempt = { toggle?: Toggle; lines?: string[] };
type Notice =
  | { state: 'saving' | 'changed' | 'unavailable' | 'rejected' | 'saved'; memoId: string | undefined }
  | { state: 'uncertain'; memoId: string | undefined; attempt: Attempt; intent: MemoIntent };

export function useTaskSave(props: TaskWriter, created: () => void) {
  const [entry, setEntry] = useState('');
  const [notice, setNotice] = useState<Notice>();
  const busy = notice?.state === 'saving' || notice?.state === 'uncertain';
  const locked = useRef(false);
  const callbacks = useRef(props);
  const active = useRef(true);
  useLayoutEffect(() => {
    callbacks.current = props;
  });
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const risk = busy ? 'pending' : entry.trim() ? 'draft' : null;
  useLayoutEffect(() => {
    callbacks.current.onGuard(risk);
  }, [risk]);

  async function submit(attempt: Attempt, retry?: MemoIntent) {
    const { toggle, lines } = attempt;
    const { operations } = props;
    const memoId = toggle?.row.memoId;
    const current = () => active.current && operations.current();
    if (locked.current || !current() || !operations.can(toggle ? 'revise' : 'create')) return;
    locked.current = true;
    setNotice({ state: 'saving', memoId });
    function finish(state: 'changed' | 'rejected' | 'unavailable' | 'saved') {
      locked.current = false;
      setNotice({ state, memoId });
      if (state === 'changed') toggle?.settle();
    }

    let intent = retry;
    if (!intent) {
      let change: MemoChange;
      if (toggle) {
        const { row, page, task } = toggle;
        const read = await readTaskSource(operations, row.memoId);
        if (!current()) return;
        if (read.state === 'unavailable') return finish('unavailable');
        if (
          read.state !== 'detail' ||
          read.detail.versionId !== page.versionId ||
          read.detail.revisionId !== page.revisionId
        )
          return finish('changed');
        const body = changeCheck(read.detail.body, task);
        if (!body) return finish('changed');
        change = { kind: 'revise', memoId: row.memoId, expectedVersionId: page.versionId, body };
      } else {
        if (!lines?.length) return finish('rejected');
        try {
          change = { kind: 'create', body: newChecklist(lines) };
        } catch {
          return finish('rejected');
        }
      }
      const prepared = await operations.prepare();
      if (!current()) return;
      if (prepared.state !== 'ready') return finish('unavailable');
      if (toggle && callbacks.current.protectedIds.includes(toggle.row.memoId)) return finish('changed');
      intent = { change, binding: { ...prepared.binding, idempotencyKey: crypto.randomUUID() } };
    }
    const result = await operations.write(intent);
    if (!current() || result.state === 'retired') return;
    if (result.state === 'uncertain' || (retry && result.state !== 'acknowledged')) {
      locked.current = false;
      return setNotice({ state: 'uncertain', memoId, attempt, intent });
    }
    if (result.state === 'conflict' || result.state === 'missing') return finish('changed');
    if (result.state !== 'acknowledged') return finish(result.state === 'unavailable' ? 'unavailable' : 'rejected');

    finish('saved');
    // A replay's receipt may predate another edit. Read the current group again before allowing a new check.
    if (toggle) toggle.settle(retry ? undefined : result.receipt);
    else {
      setEntry('');
      created();
    }
    callbacks.current.onSaved(result.receipt, !toggle);
  }

  const lines = entry
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const invalid = lines.length > 64 || entry.length > 16_000 || /[\0\uD800-\uDFFF]/u.test(entry);
  return {
    entry,
    notice,
    busy,
    invalid,
    change(value: string) {
      if (busy || locked.current) return;
      setEntry(value);
      setNotice(undefined);
    },
    clear() {
      if (!busy) setNotice(undefined);
    },
    create() {
      if (lines.length && !invalid && !busy) void submit({ lines });
    },
    toggle(value: Toggle) {
      if (!busy && !props.protectedIds.includes(value.row.memoId)) void submit({ toggle: value });
    },
    retry() {
      if (notice?.state === 'uncertain') void submit(notice.attempt, notice.intent);
    },
  };
}

export type TaskSave = ReturnType<typeof useTaskSave>;
