import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import { installPostReadingDom } from '../../../tests/post-reading-dom';
import type { SourceUpdateInput, SourceUpdatesReadResult, SourceUpdateWriteResult } from './source-updates-contract';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { fireEvent, getByLabelText, getByRole, getByText, queryByLabelText, queryByRole, queryByText } =
  await import('@testing-library/dom');
const { SourceUpdateReports } = await import('./source-update-reports');
afterAll(() => dom.restore());

const input: SourceUpdateInput = {
  evidenceUrl: 'https://Archive.example.test/source%2Frecord?edition=2#Correction',
  sourceModifiedOn: '2026-11-28',
};
const receipt = { id: '0192f3a0-6c1e-7b2a-9d4e-000000000005', recordedAt: '2026-12-01T04:10:00.000Z' };

const withRecord = (reportAvailability: 'allowed' | 'denied'): SourceUpdatesReadResult => ({
  kind: 'ready',
  reports: [{ ...input, ...receipt }],
  reportAvailability,
});

test('retries a lost upstream update receipt with the original operands and adopts the acknowledged readback', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const operations: Array<{ input: SourceUpdateInput; key: string }> = [];
  let reads = 0;
  const read = async (): Promise<SourceUpdatesReadResult> => {
    reads++;
    return { kind: 'ready', reports: [], reportAvailability: 'allowed' };
  };
  const write = async (submitted: SourceUpdateInput, key: string): Promise<SourceUpdateWriteResult> => {
    operations.push({ input: submitted, key });
    return operations.length === 1
      ? { kind: 'unavailable' }
      : { kind: 'recorded', receipt, reading: withRecord('allowed') };
  };

  try {
    await act(async () => root.render(<SourceUpdateReports locale="en" read={read} write={write} />));
    expect(getByRole(host, 'heading', { name: 'Upstream updates' })).toBeDefined();
    await act(async () => getByText(host, 'Report an upstream update').click());
    const evidence = getByLabelText(host, 'Evidence URL') as HTMLInputElement;
    const modifiedOn = getByLabelText(host, 'Date shown at the source') as HTMLInputElement;

    await act(async () => {
      fireEvent.change(evidence, { target: { value: input.evidenceUrl } });
      fireEvent.change(modifiedOn, { target: { value: input.sourceModifiedOn } });
    });
    evidence.focus();
    await act(async () => fireEvent.submit(evidence.form!));

    expect(operations).toHaveLength(1);
    expect(operations[0]).toEqual({ input, key: expect.any(String) });
    expect(operations[0]?.key).toBeTruthy();
    const firstAttempt = structuredClone(operations);
    expect(reads).toBe(1);
    expect(host.textContent).not.toContain('Upstream update recorded.');
    expect(host.textContent).not.toContain(input.evidenceUrl);

    const retry = getByRole(host, 'button', { name: 'Retry submission' });
    expect(document.activeElement).toBe(retry);
    expect(evidence.readOnly).toBe(true);
    expect(modifiedOn.readOnly).toBe(true);
    await act(async () => fireEvent.submit(evidence.form!));
    expect(operations).toHaveLength(1);
    await act(async () => retry.click());

    expect(operations).toEqual([...firstAttempt, ...firstAttempt]);
    expect(host.textContent).toContain('Upstream update recorded.');
    expect(host.textContent).toContain(input.evidenceUrl);
    expect(queryByRole(host, 'button', { name: 'Retry submission' })).toBeNull();
    expect(host.querySelector('details')?.open).toBe(false);
    const view = getByRole(host, 'button', { name: 'View recorded report' });
    expect(document.activeElement).toBe(view);
    await act(async () => view.click());
    expect(document.activeElement).toBe(getByRole(host, 'link', { name: input.evidenceUrl }));
    await act(async () => getByRole(host, 'button', { name: 'Back to report form' }).click());
    expect(document.activeElement).toBe(evidence);
    expect(evidence.value).toBe('');
    expect(modifiedOn.value).toBe('');
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test('invalid evidence keeps the draft and a recorded receipt survives a list failure without another write', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  let reads = 0;
  const read = async (): Promise<SourceUpdatesReadResult> => {
    reads++;
    if (reads === 1) return { kind: 'unavailable' };
    if (reads === 2) return { kind: 'ready', reports: [], reportAvailability: 'allowed' };
    return withRecord('denied');
  };
  const writes: SourceUpdateInput[] = [];
  const write = async (submitted: SourceUpdateInput): Promise<SourceUpdateWriteResult> => {
    writes.push(submitted);
    return { kind: 'recorded', receipt, reading: { kind: 'unavailable' } };
  };
  try {
    await act(async () => root.render(<SourceUpdateReports locale="en" read={read} write={write} />));
    const retry = getByRole(host, 'button', { name: 'Try again' });
    retry.focus();
    await act(async () => retry.click());
    const open = getByText(host, 'Report an upstream update');
    expect(document.activeElement).toBe(open);
    await act(async () => open.click());
    const evidence = getByLabelText(host, 'Evidence URL') as HTMLInputElement;
    const date = getByLabelText(host, 'Date shown at the source') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(evidence, { target: { value: 'https://someone@archive.example.test/' } });
      fireEvent.change(date, { target: { value: input.sourceModifiedOn } });
    });
    await act(async () => fireEvent.submit(evidence.form!));
    expect(document.activeElement).toBe(evidence);
    expect(evidence.getAttribute('aria-describedby')).toBe(getByRole(host, 'alert').id);
    expect(writes).toHaveLength(0);
    await act(async () => open.click());
    await act(async () => open.click());
    expect(date.value).toBe(input.sourceModifiedOn);
    await act(async () => fireEvent.change(evidence, { target: { value: input.evidenceUrl } }));
    await act(async () => fireEvent.submit(evidence.form!));
    expect(writes).toEqual([input]);
    expect(host.textContent).toContain('Upstream update recorded.');
    expect(queryByRole(host, 'button', { name: 'View recorded report' })).toBeNull();
    expect(queryByRole(host, 'button', { name: 'Retry submission' })).toBeNull();
    await act(async () => getByRole(host, 'button', { name: 'Try again' }).click());
    expect(getByRole(host, 'link', { name: input.evidenceUrl })).toBeDefined();
    expect(getByRole(host, 'button', { name: 'View recorded report' })).toBeDefined();
    expect(queryByText(host, 'Report an upstream update')).toBeNull();
    expect(writes).toEqual([input]);
    expect(reads).toBe(3);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test('an independent reader sees a recorded update and needs write admission to see the composer', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const allowed = async () => withRecord('allowed');
  const denied = async () => withRecord('denied');
  const write = async (): Promise<SourceUpdateWriteResult> => {
    throw new Error('The unavailable composer cannot submit');
  };

  try {
    await act(async () => root.render(<SourceUpdateReports locale="en" read={allowed} />));
    expect(host.textContent).toContain(input.evidenceUrl);
    expect(queryByText(host, 'Report an upstream update')).toBeNull();

    await act(async () =>
      root.render(<SourceUpdateReports key="cannot-report" locale="en" read={denied} write={write} />),
    );
    expect(host.textContent).toContain(input.evidenceUrl);
    expect(queryByText(host, 'Report an upstream update')).toBeNull();
    expect(queryByLabelText(host, 'Evidence URL')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
