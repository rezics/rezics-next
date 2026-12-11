import { expect } from 'bun:test';
import type { Locator, Page, Response } from 'playwright';
import { problemCode } from './book-catalogue-browser.ts';
import type { NativeWebStack } from './stack.ts';

/** Wait for the reader's actual voted command, keeping disabled controls and unissued commands observable. */
export async function clickVote(page: Page, choice: Locator, device: string) {
  const states: { status: number; command: boolean }[] = [];
  const observe = (response: Response) => {
    const request = response.request();
    if (request.method() !== 'POST' || states.length >= 12) return;
    states.push({ status: response.status(), command: !!request.headers()['idempotency-key'] });
  };
  page.on('response', observe);
  try {
    await choice.and(page.locator('button:enabled:not([aria-disabled="true"])')).waitFor({ state: 'visible' });
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && !!r.request().headers()['idempotency-key']),
      device === 'phone' ? choice.tap() : choice.click(),
    ]);
    expect(await response.finished()).toBeNull();
    expect(response.ok()).toBe(true);
    return response;
  } catch (error) {
    const votes = await choice
      .evaluateAll((nodes) =>
        nodes.map((element) => ({
          disabled: element.matches(':disabled') || element.getAttribute('aria-disabled') === 'true',
          pressed: element.getAttribute('aria-pressed'),
          unavailable: !!element.closest('[data-slot="vote-unavailable"]'),
          active: document.activeElement === element,
        })),
      )
      .catch(() => []);
    console.info('linked-reading-vote-failure', JSON.stringify({ device, votes, states }));
    throw error;
  } finally {
    page.off('response', observe);
  }
}

/** One real click per transition. Local pressed state, response end and exact private readback are distinct clocks. */
export async function voteOnReply(stack: NativeWebStack, page: Page, id: string, device: string) {
  const path = `/v1/posts/${id}`;
  const group = page.locator(`#post-${id} [data-slot="reactions"]`).first();
  const read = async () => {
    const response = await stack.kernel(path, undefined, 'bob');
    expect(response.status).toBe(200);
    const { post } = (await response.json()) as { post: { id: string; viewerReaction: string | null } };
    expect(post.id).toBe(id);
    return post.viewerReaction;
  };
  expect(await read()).toBeNull();
  for (const [action, button, value] of [
    ['set', 'Upvote', 'upvote'],
    ['change', 'Downvote', 'downvote'],
    ['clear', 'Downvote', null],
  ] as const) {
    const requestStart = (await stack.sampleKernelRequests()).length;
    const mark = `reaction-${action}`;
    const choice = group.locator(`button[aria-label^="${button}"]`);
    await choice.waitFor({ state: 'visible' });
    await group.evaluate(
      (root, { mark, value }) => {
        root.addEventListener(
          'click',
          (event) => {
            if (!event.isTrusted) return;
            performance.mark(mark);
            const observer = new MutationObserver(() => {
              const selected = root.querySelector('[data-slot="reaction-vote-button"][aria-pressed="true"]');
              const name = selected?.getAttribute('aria-label')?.split(' ')[0]?.toLowerCase() ?? null;
              if (name !== value) return;
              observer.disconnect();
              performance.measure(mark + '-local', mark);
              requestAnimationFrame(() => requestAnimationFrame(() => performance.measure(mark + '-frame', mark)));
            });
            observer.observe(root, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
          },
          { capture: true, once: true },
        );
      },
      { mark, value },
    );
    const response = await clickVote(page, choice, device);
    const timing = response.request().timing();
    const current = await read();
    const privateRead = await page.evaluate((name) => performance.measure(name + '-private', name).duration, mark);
    await page.waitForFunction((name) => performance.getEntriesByName(name + '-frame').length === 1, mark);
    const result = await page.evaluate(
      (name) => ({
        start: performance.timeOrigin + performance.getEntriesByName(name)[0]!.startTime,
        local: performance.getEntriesByName(name + '-local')[0]!.duration,
        frame: performance.getEntriesByName(name + '-frame')[0]!.duration,
      }),
      mark,
    );
    const writes = (await stack.sampleKernelRequests())
      .slice(requestStart)
      .filter((r) => !r.fixtureRequest && r.url === path + '/reaction');
    const statuses = writes.map((r) => r.responseStatus);
    const identity = response.request().headers()['idempotency-key'];
    const structuredKey = writes[0]?.idempotencyKey === JSON.stringify(identity);
    console.info(
      'linked-reading-reaction',
      JSON.stringify({
        device,
        action,
        localMs: result.local,
        frameMs: result.frame,
        acknowledgementMs: timing.startTime + timing.responseEnd - result.start,
        privateMs: privateRead,
        correct: current === value,
        statuses,
        structuredKey,
        problem: problemCode(writes[0]?.failure?.body),
      }),
    );
    expect(timing.responseEnd).toBeGreaterThanOrEqual(0);
    expect(statuses).toEqual([value === null ? 204 : 200]);
    expect(structuredKey).toBe(true);
    expect(current).toBe(value);
    expect(await group.locator('[aria-pressed="true"]').count()).toBe(value === null ? 0 : 1);
    expect(await choice.getAttribute('aria-pressed')).toBe(String(value !== null));
  }
}
