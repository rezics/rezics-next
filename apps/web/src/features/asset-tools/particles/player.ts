import { createRenderer } from './render';
import { height, hz, Simulation, width } from './simulation';
import type { Profile } from './profile';

export type Status = { playing: boolean; frame: number; count: number; unavailable: boolean };

const previewFrame = 120;

export function startPlayer(canvas: HTMLCanvasElement, profile: Profile, publish: (status: Status) => void) {
  const paint = createRenderer();
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let playing = motion?.matches === false;
  let intersecting = true;
  let unavailable = false;
  let disposed = false;
  let previous: number | undefined;
  let reported = 0;
  let carry = 0;
  let rate = 1;
  let request: number | undefined;
  let simulation = new Simulation(profile);
  simulation.advance(previewFrame);

  const report = () => {
    publish({ playing, frame: simulation.frame, count: simulation.particles.length, unavailable });
  };

  function draw() {
    if (!paint(canvas, simulation)) {
      unavailable = true;
      playing = false;
      report();
    }
  }

  function tick(time: number) {
    request = undefined;
    if (previous !== undefined) {
      // Drop stalled time rather than blocking the next input on a backlog of frames.
      carry += Math.min(0.1, (time - previous) / 1000) * hz * rate;
      const steps = Math.floor(carry);
      if (steps > 0) {
        carry -= steps;
        simulation.advance(steps);
        draw();
      }
    }
    previous = time;
    if (time - reported >= 200) {
      report();
      reported = time;
    }
    schedule();
  }

  function schedule() {
    if (playing && !unavailable && intersecting && !document.hidden) {
      if (request === undefined) request = window.requestAnimationFrame(tick);
    } else {
      if (request !== undefined) window.cancelAnimationFrame(request);
      request = undefined;
      previous = undefined;
    }
  }

  function pauseForMotion() {
    if (!motion?.matches) return;
    playing = false;
    schedule();
    report();
  }

  function replace(next: Profile, frame: number) {
    simulation = new Simulation(next);
    carry = 0;
    previous = undefined;
    simulation.advance(frame);
    draw();
    report();
  }

  const observer =
    typeof IntersectionObserver === 'undefined'
      ? undefined
      : new IntersectionObserver(([entry]) => {
          intersecting = !!entry?.isIntersecting;
          schedule();
        });
  observer?.observe(canvas);
  motion?.addEventListener?.('change', pauseForMotion);
  document.addEventListener('visibilitychange', schedule);
  draw();
  report();
  schedule();

  return {
    dispose() {
      disposed = true;
      playing = false;
      schedule();
      observer?.disconnect();
      motion?.removeEventListener?.('change', pauseForMotion);
      document.removeEventListener('visibilitychange', schedule);
    },
    edit(next: Profile) {
      if (next !== simulation.profile) replace(next, previewFrame);
    },
    restart() {
      replace(simulation.profile, 0);
    },
    step() {
      playing = false;
      schedule();
      simulation.advance(1);
      draw();
      report();
    },
    toggle() {
      playing = !playing;
      schedule();
      report();
    },
    setRate(value: number) {
      rate = value;
    },
    async snapshot(mode: 'frame' | 'alpha' | 'sheet') {
      const output = document.createElement('canvas');
      output.width = width * 2;
      output.height = height * 2;
      if (mode === 'sheet') {
        const ctx = output.getContext('2d');
        if (!ctx) return null;
        const tile = document.createElement('canvas');
        tile.width = width / 2;
        tile.height = height / 2;
        const capture = simulation.fork();
        const renderTile = createRenderer();
        for (let i = 0; i < 16; i++) {
          if (disposed || !renderTile(tile, capture, true)) return null;
          ctx.drawImage(tile, (i % 4) * tile.width, Math.floor(i / 4) * tile.height);
          if (i === 15) break;
          capture.advance(hz / 10);
          // Let input and window dismissal run between tiles on slower devices.
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
      } else if (!paint(output, simulation, mode === 'alpha')) return null;
      return new Promise<Blob | null>((resolve) => output.toBlob(resolve, 'image/png'));
    },
  };
}
