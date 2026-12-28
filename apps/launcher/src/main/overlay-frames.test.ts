import { expect, test } from 'bun:test';
import { overlayFrameLimit, overlayPanelLimit, overlaySessionFrameLimit } from '@rezics/launcher-contract';
import type { OverlayOutput, Session } from '@rezics/launcher-contract';
import { encodeOverlaySession, readOverlayFrames } from './overlay-frames';

test('reads complete overlay actions across stream chunks and drops invalid frames', () => {
  const received: OverlayOutput[] = [];
  const read = readOverlayFrames((event) => received.push(event));
  read(Buffer.from('{"v":1,"type":"ready"}\n{"v":1,"type":"open-'));
  read(Buffer.from('destination","sessionId":"a","destination":"info"}\n{"v":2,"type":"ready"}\n'));
  read(Buffer.concat([Buffer.from([0xff, 0x0a]), Buffer.alloc(overlayFrameLimit, 65)]));
  read(Buffer.from('x\n{"v":1,"type":"ready","sessionFrameLimit":32768,"shortcut":"ctrl-shift-space"}\n'));
  read(Buffer.from('{"v":1,"type":"ready","sessionFrameLimit":65536,"shortcut":"ctrl-shift-space"}\n'));
  expect(received).toEqual([
    { v: 1, type: 'open-destination', sessionId: 'a', destination: 'info' },
    { v: 1, type: 'ready', sessionFrameLimit: overlaySessionFrameLimit, shortcut: 'ctrl-shift-space' },
  ]);
});

test('sends full panel snapshots or withholds oversized sessions', () => {
  const large = '\x01'.repeat(400);
  const panels = Array.from({ length: overlayPanelLimit }, (_, index) => ({
    id: `fixture.panel-${index}`,
    title: `Panel ${index}`,
    text: index === overlayPanelLimit - 1 ? 'Final \ud800 panel' : large,
    destination: 'guide' as const,
  }));
  const session: Session = {
    sessionId: 'running',
    instanceId: 'fixture',
    pid: 1,
    title: 'Game \ud800',
    startedAt: 123,
    destinations: [{ id: 'guide', label: 'Guide' }],
    panels,
  };
  const sanitized: Session = {
    ...session,
    title: 'Game \ufffd',
    panels: [...panels.slice(0, -1), { ...panels.at(-1)!, text: 'Final \ufffd panel' }],
  };
  const full = encodeOverlaySession(session)!;
  expect(Buffer.byteLength(full)).toBeGreaterThan(overlayFrameLimit);
  expect(JSON.parse(full)).toEqual({ v: 1, type: 'session', session: sanitized });

  expect(encodeOverlaySession({ ...session, title: '文'.repeat(overlayFrameLimit) })).toBeUndefined();
});

test('the native host gets a job identity only while its observer is attached', () => {
  const session: Session = {
    sessionId: '2a79d9c5-17f0-46eb-93e5-c34a95b1672c',
    instanceId: 'game',
    pid: 8376,
    startedAt: 123,
    title: 'Fixture',
    destinations: [],
  };
  const frame = (lifetime: Session['lifetime']) =>
    JSON.parse(encodeOverlaySession({ ...session, lifetime })!).session;
  expect(frame('job')).toEqual({ ...session, gameJob: true });
  expect(frame('manual')).toEqual(session);
  expect(
    encodeOverlaySession({ ...session, lifetime: 'sandbox', protection: { platform: 'win32' } }),
  ).toBeUndefined();
  expect(encodeOverlaySession({ ...session, pid: 0, lifetime: 'lost' })).toBeUndefined();
});
