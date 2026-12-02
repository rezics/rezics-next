export type StoryOutcome = {
  storyId: string;
  renderId?: number;
  cycle: number;
  phase?: string;
  status?: string;
  errors: string[];
};
export type StoryPreview = {
  __STORYBOOK_PREVIEW__?: {
    currentRender?: {
      id: string;
      renderId: number;
      phase?: string;
      abortController: { signal: AbortSignal };
      storyContext?: () => { globals?: { viewport?: { value?: string } } };
    };
  };
  __STORYBOOK_ADDONS_CHANNEL__?: { on: <T>(event: string, listener: (data: T) => void) => void };
  __REZICS_STORY_OUTCOME__?: { read: () => StoryOutcome | undefined };
};

// Serializable by Playwright: this runs in the story iframe.
export function measureStoryViewport(): { width: number; height: number; global: string | null } {
  const preview = globalThis as StoryPreview;
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    global: preview.__STORYBOOK_PREVIEW__?.currentRender?.storyContext?.().globals?.viewport?.value ?? null,
  };
}

/** Installed before preview code: Storybook's channel slot is assigned before it emits render events. */
export function observeStorybook(): void {
  const preview = globalThis as StoryPreview;
  let channel: StoryPreview['__STORYBOOK_ADDONS_CHANNEL__'];
  let render: NonNullable<StoryPreview['__STORYBOOK_PREVIEW__']>['currentRender'];
  let signal: AbortSignal | undefined;
  let outcome: StoryOutcome | undefined;
  let finishing = false;
  let running = false;
  let cycle = 0;
  const errors: string[] = [];
  const rememberError = (message: string) => {
    if (errors.length < 20) errors.push(message.slice(0, 1_000));
  };
  const current = () => preview.__STORYBOOK_PREVIEW__?.currentRender;
  preview.__REZICS_STORY_OUTCOME__ = {
    read: () => {
      if (!render || current() !== render || render.abortController.signal !== signal) return undefined;
      if (signal?.aborted)
        return {
          storyId: render.id,
          renderId: render.renderId,
          cycle,
          phase: 'aborted',
          status: 'error',
          errors: [...errors],
        };
      if (render.phase !== outcome?.phase) return undefined;
      return outcome && { ...outcome, ...(errors.length ? { status: 'error' } : {}), errors: [...errors] };
    },
  };
  Object.defineProperty(preview, '__STORYBOOK_ADDONS_CHANNEL__', {
    configurable: true,
    get: () => channel,
    set: (next: typeof channel) => {
      if (!next || next === channel) {
        channel = next;
        return;
      }
      channel = next;
      next.on('storyRenderPhaseChanged', (event: { storyId: string; renderId: number; newPhase: string }) => {
        const active = current();
        if (
          !active ||
          active.id !== event.storyId ||
          active.renderId !== event.renderId ||
          active.phase !== event.newPhase
        )
          return;
        if (active !== render || active.abortController.signal !== signal || event.newPhase === 'loading') {
          // Concurrent cycles reuse renderId in Storybook. Their outcomes cannot be attributed safely.
          if (running) rememberError('Overlapping Storybook render cycles have no attributable outcome.');
          render = active;
          signal = active.abortController.signal;
          cycle += 1;
        }
        if (event.newPhase === 'loading') running = true;
        if (['finished', 'aborted', 'errored'].includes(event.newPhase)) running = false;
        outcome = { storyId: event.storyId, renderId: event.renderId, cycle, phase: event.newPhase, errors: [] };
        finishing = event.newPhase === 'finished';
        // STORY_FINISHED has no renderId; StoryRender emits it synchronously inside this finished phase.
        queueMicrotask(() => {
          finishing = false;
        });
      });
      next.on(
        'storyFinished',
        (event: {
          storyId: string;
          status: string;
          reporters: { type: string; status: string; result: unknown }[];
        }) => {
          if (
            !finishing ||
            !outcome ||
            event.storyId !== render?.id ||
            current() !== render ||
            signal !== render.abortController.signal ||
            signal.aborted
          )
            return;
          finishing = false;
          for (const report of event.reporters ?? []) {
            if (report.status === 'failed') {
              let detail: string | undefined;
              try {
                detail = JSON.stringify(report.result);
              } catch {
                detail = String(report.result);
              }
              rememberError(`${report.type}: ${detail}`);
            }
          }
          outcome.status = event.status === 'success' && errors.length === 0 ? 'success' : 'error';
        },
      );
      const recordError = (error: { message?: string; title?: string; description?: string }) => {
        if (current() === render)
          rememberError(error.message ?? [error.title, error.description].filter(Boolean).join(': '));
      };
      for (const event of ['playFunctionThrewException', 'storyThrewException', 'storyErrored'])
        next.on(event, recordError);
      next.on('unhandledErrorsWhilePlaying', (errors: Parameters<typeof recordError>[0][]) =>
        errors.forEach(recordError),
      );
      // Requests invalidate an earlier result even before Storybook starts the next render cycle.
      for (const event of ['updateStoryArgs', 'resetStoryArgs', 'updateGlobals', 'forceRemount', 'forceReRender']) {
        next.on(event, (data: { storyId?: string } = {}) => {
          if (!data.storyId || data.storyId === render?.id) {
            outcome = undefined;
            finishing = false;
          }
        });
      }
    },
  });
}
