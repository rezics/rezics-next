import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import { BoardPinThreadControls } from '../src/threads/board-pins/controller';
import {
  BoardPinCommandCaller,
  joinBoardPinPage,
  type BoardPinCommand,
  type BoardPinProducer,
  type BoardPinRowStatus,
  type BoardPinSender,
} from '../src/threads/board-pins/contract';

const boardId = '01a17a3b-09b4-77bf-a24b-1234ebeab5b3';
const threadId = '01a17a3b-09b4-77bf-a24b-1234ebeab5b4';
const sender: BoardPinSender = { subject: 'moderator-subject', csrfToken: 'original-csrf' };

test('pin page requires a complete identity match and keeps the producer state attached to native rows', () => {
  const state = joinBoardPinPage(boardId, ['second', 'first'], {
    state: 'ready',
    boardId,
    management: 'allowed',
    threads: [
      { threadId: 'first', pinned: true, actions: ['unpin'] },
      { threadId: 'second', pinned: false, actions: ['pin'] },
    ],
  });
  expect(state.state).toBe('ready');
  if (state.state !== 'ready') throw new Error('Expected a ready pin page.');
  expect(state.byThreadId.get('first')?.pinned).toBe(true);
  expect(state.byThreadId.get('second')?.actions).toEqual(['pin']);
  expect(
    joinBoardPinPage(boardId, ['first', 'second'], {
      state: 'ready',
      boardId: 'another-board',
      management: 'allowed',
      threads: [],
    }),
  ).toEqual({ state: 'unavailable' });
  expect(
    joinBoardPinPage(boardId, ['first'], {
      state: 'ready',
      boardId,
      management: 'allowed',
      threads: [],
    }),
  ).toEqual({ state: 'unavailable' });
});

test('conflicting pins expose recovery only if the automatic read fails', () => {
  const controls = (checking: boolean, current = false) =>
    renderToStaticMarkup(
      createElement(BoardPinThreadControls, {
        discussionTitle: 'A readable discussion',
        checking,
        ...(current ? { row: { threadId, pinned: true, actions: ['unpin' as const] } } : {}),
        management: current ? 'allowed' : null,
        sender,
        status: { state: 'conflict', action: 'pin' },
        onChange: () => {},
        onRetry: () => {},
        onRefresh: () => {},
      }),
    );
  expect(controls(true)).toContain(m.board_pin_preparing());
  expect(controls(true)).not.toContain(m.board_pin_refresh());
  expect(controls(false)).toContain(m.board_pin_unavailable());
  expect(controls(false)).toContain(m.board_pin_refresh());
  expect(controls(false)).not.toContain(m.board_pin_pin());
  const fresh = controls(false, true);
  expect(fresh).toContain(m.board_pin_unpin());
  expect(fresh).not.toContain(m.board_pin_refresh());
  expect(fresh).not.toContain(threadId);
});

test('an unknown outcome retries the same sender, credential, key and operands', async () => {
  const calls: BoardPinCommand[] = [];
  const statuses: BoardPinRowStatus[] = [];
  const producer: BoardPinProducer = {
    change: async (command) => {
      calls.push(command);
      return calls.length === 1
        ? { state: 'unknown' }
        : {
            state: 'applied',
            boardId,
            thread: { threadId, pinned: true, actions: ['unpin'] },
          };
    },
  };
  const caller = new BoardPinCommandCaller(
    producer,
    () => true,
    (_id, status) => statuses.push(status),
    () => 'fixed-pin-key',
  );
  const input = { boardId, threadId, action: 'pin' as const, sender };

  await caller.start(input);
  expect(statuses.at(-1)).toEqual({ state: 'unknown', action: 'pin' });
  await caller.retry(threadId);
  expect(calls).toHaveLength(2);
  expect(calls[1]).toBe(calls[0]);
  expect(calls[1]).toMatchObject({ boardId, threadId, action: 'pin', sender, key: 'fixed-pin-key' });
  expect(statuses.at(-1)).toEqual({ state: 'applied', action: 'pin' });
  caller.retry(threadId);
  expect(calls).toHaveLength(2);
});

test('retiring a board visit hides late command results and drops its recovery', async () => {
  let finish!: (result: { state: 'unknown' }) => void;
  const pending = new Promise<{ state: 'unknown' }>((resolve) => {
    finish = resolve;
  });
  const calls: BoardPinCommand[] = [];
  const statuses: BoardPinRowStatus[] = [];
  const producer: BoardPinProducer = {
    change: async (command) => {
      calls.push(command);
      return pending;
    },
  };
  const caller = new BoardPinCommandCaller(
    producer,
    () => true,
    (_id, status) => statuses.push(status),
    () => 'retired-key',
  );

  const work = caller.start({ boardId, threadId, action: 'pin', sender });
  caller.retire();
  finish({ state: 'unknown' });
  await work;
  caller.retry(threadId);
  expect(calls).toHaveLength(1);
  expect(statuses).toEqual([{ state: 'submitting', action: 'pin' }]);
});
