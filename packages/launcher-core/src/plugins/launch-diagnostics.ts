import {
  launchDiagnosticsPlugin,
  type LaunchIssue,
  type LaunchReport,
  type LaunchSummary,
} from '@rezics/launcher-contract';
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import {
  launchIssues,
  processLaunchIssue,
  safeLaunchFailure,
  visualNovelExecutableIssue,
  visualNovelPresetIssue,
} from '../launch-issues.ts';
import { credentialRedactor, redactDiagnosticCopy, redactLogText } from '../launch-redaction.ts';
import { fileInfo, Locks, readJson, writeJson } from '../storage.ts';
import { crashExcerptLimit, observeMinecraftCrashes } from './minecraft-crash-reports.ts';

const outputLimit = 65_536;
const outputDrainMs = 1_000;
const terminalLimit = 2;
type CrashObservation = Awaited<ReturnType<typeof observeMinecraftCrashes>>;

class Recording {
  private tail = '';
  private truncated = false;
  private state: LaunchReport['state'] = 'running';
  private exitCode: number | null = null;
  private signal: string | null = null;
  private error: string | undefined;
  private issue: LaunchIssue | undefined;
  private crashReport: LaunchReport['crashReport'];
  private userStopped = false;
  visualNovelSetup: LaunchReport['visualNovelSetup'];
  suppressOutput = false;

  constructor(
    private readonly minecraft: boolean,
    private readonly defaultStartupIssue: LaunchIssue,
  ) {}

  get startupIssue() {
    return this.visualNovelSetup?.presetId ? visualNovelPresetIssue : this.defaultStartupIssue;
  }

  view(): LaunchReport {
    return {
      state: this.state,
      ...(this.visualNovelSetup && { visualNovelSetup: this.visualNovelSetup }),
      ...(this.suppressOutput && { outputSuppressed: 'launch-arguments' as const }),
      output: this.suppressOutput ? '' : this.tail,
      truncated: this.truncated,
      exitCode: this.exitCode,
      signal: this.signal,
      ...(this.error && { error: this.error }),
      ...(this.state === 'failed' && this.issue && { issue: this.issue }),
      ...(this.crashReport && { crashReport: this.crashReport }),
    };
  }

  private append(text: string) {
    const next = this.tail + text;
    this.truncated ||= next.length > outputLimit;
    this.tail = next.slice(-outputLimit);
  }

  private observeIssue(line: string) {
    const issue = processLaunchIssue(line);
    if (issue && (!this.issue || (issue.kind === 'memory' && this.issue.kind === 'java'))) this.issue = issue;
  }

  async captureCrash(observe: CrashObservation, accessToken: string | undefined, serverPlay: boolean) {
    if (this.userStopped || !observe) return;
    const report = await observe(accessToken);
    if (!report) return;
    if (!serverPlay) this.crashReport = report;
    for (const line of report.text.split('\n')) this.observeIssue(line);
    this.failIssue(this.issue ?? launchIssues.crash);
  }

  attach(child: ChildProcess, accessToken: string | undefined, serverPlay: boolean, done: () => void) {
    // The game can print a resolved address different from the one the player entered. Keep only the diagnosis.
    if (serverPlay) this.tail = 'Multiplayer Quick Play. Server output and crash text are private to Minecraft.';
    const streams = [child.stdout, child.stderr].filter((stream) => stream !== null);
    for (const stream of streams) {
      const redact = credentialRedactor(accessToken);
      const decoder = new StringDecoder('utf8');
      let pending = '';
      let discardLine = false;

      const receive = (text: string, final = false) => {
        const segments = text.split('\n');
        const fragment = final ? '' : (segments.pop() ?? '');
        const complete: string[] = [];
        for (const segment of segments) {
          if (!discardLine && pending.length + segment.length <= outputLimit) {
            const line = redact(pending + segment);
            if (this.minecraft) this.observeIssue(line);
            if (!serverPlay) complete.push(line + '\n');
          } else {
            this.truncated = true;
          }
          pending = '';
          discardLine = false;
        }
        if (pending.length + fragment.length > outputLimit) {
          pending = '';
          discardLine = true;
          this.truncated = true;
        } else if (!discardLine) {
          pending += fragment;
        }
        if (complete.length) this.append(complete.join(''));
      };

      stream.on('data', (chunk: Buffer) => receive(decoder.write(chunk)));
      const finish = () => {
        stream.removeListener('close', finish);
        stream.removeListener('end', finish);
        const last = decoder.end();
        if (last || pending || discardLine) receive(last, true);
      };
      stream.once('end', finish);
      stream.once('close', finish);
    }
    const ended = (code: number | null, signal: NodeJS.Signals | null) => {
      // A failed spawn can close with an OS error number even though no game process existed.
      if (!child.pid && this.state === 'failed') return;
      this.exitCode = code;
      this.signal = signal;
      if (this.userStopped) {
        this.state = 'exited';
        this.error = undefined;
      } else if (this.state === 'running') this.state = code === 0 && signal === null ? 'exited' : 'failed';
    };
    let drain: ReturnType<typeof setTimeout> | undefined;
    child.once('error', () => this.failIssue(this.startupIssue));
    child.once('exit', (code, signal) => {
      ended(code, signal);
      // A game can leave another process holding the inherited output pipes.
      drain = setTimeout(() => {
        for (const stream of streams) {
          if (stream.readableEnded || stream.destroyed) continue;
          this.truncated = true;
          stream.destroy();
        }
      }, outputDrainMs);
    });
    child.once('close', (code, signal) => {
      clearTimeout(drain);
      ended(code, signal);
      done();
    });
  }

  fail(error: unknown) {
    const failure = safeLaunchFailure(error);
    if (failure.presetId !== undefined) this.visualNovelSetup = { presetId: failure.presetId };
    this.failIssue(failure.issue);
  }

  private failIssue(issue: LaunchIssue) {
    this.state = 'failed';
    this.suppressOutput = false;
    this.issue = issue;
    this.error = issue.summary;
  }

  tracking(mode: 'manual' | 'job' | 'sandbox') {
    if (mode === 'sandbox') {
      this.tail = 'Protected play. Game output is not captured.';
      return;
    }
    this.tail =
      mode === 'job'
        ? 'Tracking the Windows process tree. The launch result will follow game closure.'
        : 'Manual tracking. Confirm game closure in Active game to finish this session.';
  }

  handoff(code: number | null, outcome: 'drained' | 'confirm' | 'lost', sandbox?: 'linux' | 'win32') {
    this.state = code === null || code === 0 ? 'exited' : 'failed';
    this.exitCode = code;
    if (sandbox) {
      this.tail =
        sandbox === 'win32'
          ? 'Windows Sandbox closure confirmed. The exit code belongs to the Sandbox client.'
          : 'The Linux sandbox closed. The exit code belongs to the sandbox process.';
      if (code !== 0)
        this.failIssue({
          ...launchIssues.executable,
          summary: 'Protected play failed. Check sandbox support and game compatibility.',
        });
      return;
    }
    this.tail = {
      drained: 'Windows reported that the game process tree closed.',
      confirm: 'The player confirmed game closure after the starting program exited.',
      lost: 'Process tracking was interrupted. The player confirmed closure. No final process result is available.',
    }[outcome];
    if (code !== null) this.tail += ' Exit code refers to the starting program. Game output was not captured.';
  }

  stopped() {
    this.userStopped = true;
  }
}

function storedReport(value?: LaunchReport): LaunchReport | null {
  if (!value || !['running', 'exited', 'failed'].includes(value.state) || typeof value.output !== 'string') return null;
  const setup = value.visualNovelSetup;
  const visualNovelSetup =
    setup &&
    (setup.presetId === null ||
      (typeof setup.presetId === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/iu.test(setup.presetId)))
      ? { presetId: setup.presetId }
      : undefined;
  const suppressed = value.outputSuppressed === 'launch-arguments';
  const output = suppressed ? '' : redactLogText(value.output);
  const issue =
    value.issue &&
    Object.hasOwn(launchIssues, value.issue.kind) &&
    (value.issue.action === launchIssues[value.issue.kind].action ||
      (value.issue.kind === visualNovelExecutableIssue.kind &&
        (value.issue.action === visualNovelExecutableIssue.action ||
          value.issue.action === visualNovelPresetIssue.action))) &&
    typeof value.issue.summary === 'string'
      ? {
          kind: value.issue.kind,
          action: value.issue.action,
          summary: redactLogText(value.issue.summary).slice(0, 320),
        }
      : undefined;
  const error = value.error ? (issue?.summary ?? launchIssues.unknown.summary) : undefined;
  const crash = value.state === 'failed' && typeof value.crashReport?.text === 'string' ? value.crashReport : undefined;
  const crashText = crash ? redactLogText(crash.text) : '';
  return {
    state: value.state,
    ...(visualNovelSetup && { visualNovelSetup }),
    ...(suppressed && { outputSuppressed: 'launch-arguments' as const }),
    output: output.slice(-outputLimit),
    truncated: value.truncated === true || output.length > outputLimit,
    exitCode: Number.isInteger(value.exitCode) ? value.exitCode : null,
    signal: value.signal && /^SIG[A-Z\d]{1,16}$/u.test(value.signal) ? value.signal : null,
    ...(error && { error }),
    ...(issue && { issue }),
    ...(crashText && {
      crashReport: {
        text: crashText.slice(0, crashExcerptLimit),
        truncated: crash?.truncated === true || crashText.length > crashExcerptLimit,
      },
    }),
  };
}

type Attempt = { recording: Recording; order: number; finishedAt?: number };
type TerminalAttempt = LaunchSummary & { producer: string; order: number };
type SavedReport = { report: LaunchReport; attempts: TerminalAttempt[] };

function storedAttempts(value: unknown): TerminalAttempt[] {
  if (!Array.isArray(value)) return [];
  const attempts: TerminalAttempt[] = [];
  for (const item of value.slice(0, terminalLimit)) {
    if (!item || typeof item !== 'object') continue;
    const { state, exitCode, finishedAt, order, producer, issue } = item as Partial<TerminalAttempt>;
    if (
      (state !== 'failed' && state !== 'exited') ||
      (exitCode !== null && (typeof exitCode !== 'number' || !Number.isSafeInteger(exitCode))) ||
      typeof finishedAt !== 'number' ||
      !Number.isSafeInteger(finishedAt) ||
      finishedAt < 0 ||
      finishedAt > 8.64e15 ||
      typeof order !== 'number' ||
      !Number.isSafeInteger(order) ||
      order < 1 ||
      typeof producer !== 'string' ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(producer)
    )
      continue;
    attempts.push({
      producer,
      order,
      finishedAt,
      state,
      exitCode,
      ...(state === 'failed' && typeof issue === 'string' && Object.hasOwn(launchIssues, issue) && { issue }),
    });
  }
  return attempts;
}

function remember(attempts: TerminalAttempt[], next: TerminalAttempt): TerminalAttempt[] {
  // A process can exit before its output drains. A reopened host starts after every saved attempt.
  const later = attempts.filter(({ producer, order }) => producer === next.producer && order > next.order);
  const earlier = attempts.filter(({ producer, order }) => producer !== next.producer || order < next.order);
  return [...later, next, ...earlier].slice(0, terminalLimit);
}

function reportWithSummaries(report: LaunchReport, attempts: TerminalAttempt[]): LaunchReport {
  if (!attempts.length) return report;
  return {
    ...report,
    terminalSummaries: attempts.map(({ finishedAt, state, exitCode, issue }) => ({
      finishedAt,
      state,
      exitCode,
      ...(issue && { issue }),
    })),
  };
}

class GameLogs {
  private readonly producer = randomUUID();
  private nextOrder = 0;
  private readonly live = new Map<string, Attempt>();
  private readonly writes = new Locks();
  private readonly observers = new Set<(instanceId: string) => void>();

  constructor(private readonly directory: (instanceId: string) => string) {}

  subscribe(observer: (instanceId: string) => void) {
    this.observers.add(observer);
    return () => {
      this.observers.delete(observer);
    };
  }

  private publish(id: string) {
    for (const observe of this.observers) {
      try {
        observe(id);
      } catch {
        // The launch and its report outlive any observer.
      }
    }
  }

  private path(id: string) {
    return join(this.directory(id), 'last-launch.json');
  }

  private async readSaved(id: string): Promise<SavedReport | null> {
    const path = this.path(id);
    const info = await fileInfo(path);
    if (!info?.isFile() || info.size > 524_288) return null;
    const stored = await readJson<LaunchReport & { terminalAttempts?: unknown }>(path);
    const report = storedReport(stored);
    return report ? { report, attempts: storedAttempts(stored?.terminalAttempts) } : null;
  }

  private terminalAttempt(attempt: Attempt, report: LaunchReport): TerminalAttempt | undefined {
    if (attempt.finishedAt === undefined || report.state === 'running') return;
    return {
      producer: this.producer,
      order: attempt.order,
      finishedAt: attempt.finishedAt,
      state: report.state,
      exitCode: report.exitCode,
      ...(report.issue && { issue: report.issue.kind }),
    };
  }

  async read(id: string): Promise<LaunchReport | null> {
    return this.writes.run(id, async () => {
      const saved = await this.readSaved(id).catch(() => {
        if (!this.live.has(id)) throw new Error('The saved launch report could not be read.');
        return null;
      });
      const live = this.live.get(id);
      if (!live) return saved ? reportWithSummaries(saved.report, saved.attempts) : null;
      const report = live.recording.view();
      const terminal = this.terminalAttempt(live, report);
      const attempts = saved?.attempts ?? [];
      return reportWithSummaries(report, terminal ? remember(attempts, terminal) : attempts);
    });
  }

  async copy(id: string, paths: readonly string[]) {
    const report = await this.read(id);
    if (!report) return null;
    const lines = [
      'REZICS Library · Launcher diagnosis',
      `Status ${report.state}`,
      ...(report.exitCode !== null ? [`Exit code ${report.exitCode}`] : []),
      ...(report.signal ? [`Signal ${report.signal}`] : []),
      ...(report.issue?.summary || report.error ? [report.issue?.summary ?? report.error!] : []),
    ];
    const summary = redactDiagnosticCopy(lines.join('\n'), paths);
    if (report.outputSuppressed) return summary + '\nOutput capture disabled to protect launch arguments.';
    const crashText = report.crashReport && redactDiagnosticCopy(report.crashReport.text, paths).trimEnd();
    const crashTruncated = report.crashReport?.truncated || (crashText?.length ?? 0) > crashExcerptLimit;
    const crash = crashText
      ? `\n\nMinecraft crash report${crashTruncated ? ' (excerpt)' : ''}\n${crashText.slice(0, crashExcerptLimit)}`
      : '';
    const output = redactDiagnosticCopy(report.output, paths).trimEnd();
    const heading = '\n\nRecent output';
    const full = summary + crash + heading + '\n' + output;
    if (!report.truncated && full.length <= outputLimit) return full;
    const prefix = summary + crash + heading + ' (truncated)\n';
    return prefix + output.slice(-(outputLimit - prefix.length));
  }

  begin(id: string, minecraft: boolean, startupIssue: LaunchIssue) {
    const recording = new Recording(minecraft, startupIssue);
    const attempt: Attempt = { recording, order: ++this.nextOrder };
    let observeCrashes: CrashObservation;
    let completion: Promise<void> | undefined;
    this.live.set(id, attempt);
    const persist = () => {
      attempt.finishedAt ??= Date.now();
      return this.writes.run(id, async () => {
        const report = recording.view();
        const terminal = this.terminalAttempt(attempt, report);
        if (!terminal) return;
        let saved = false;
        try {
          const previous = await this.readSaved(id).catch((error: unknown) => {
            if (error instanceof SyntaxError) return null;
            throw error;
          });
          const terminalAttempts = remember(previous?.attempts ?? [], terminal);
          if (!terminalAttempts.includes(terminal)) return;
          const latest = terminalAttempts[0] !== terminal && previous ? previous.report : report;
          await writeJson(this.path(id), { ...latest, terminalAttempts });
          saved = true;
        } finally {
          const current = this.live.get(id) === attempt;
          if (saved && current) this.live.delete(id);
          if (saved || current) this.publish(id);
        }
      });
    };
    return {
      get startupIssue() {
        return recording.startupIssue;
      },
      directLaunch(presetId: string | null | undefined, suppressOutput: boolean) {
        if (presetId !== undefined) recording.visualNovelSetup = { presetId };
        recording.suppressOutput = suppressOutput;
      },
      async prepareMinecraftCrashReports(game: string) {
        observeCrashes = await observeMinecraftCrashes(game);
      },
      watch(child: ChildProcess, secret?: string, serverPlay = false) {
        return (completion ??= new Promise<void>((resolve) => {
          recording.attach(child, secret, serverPlay, () => {
            // Storage failure leaves the current report readable in this Launcher session.
            void recording
              .captureCrash(observeCrashes, secret, serverPlay)
              .catch(() => undefined)
              .then(persist)
              .then(resolve, resolve);
          });
        }));
      },
      tracking(mode: 'manual' | 'job' | 'sandbox') {
        recording.tracking(mode);
      },
      handoff(code: number | null, outcome: 'drained' | 'confirm' | 'lost', sandbox?: 'linux' | 'win32') {
        recording.handoff(code, outcome, sandbox);
        return (completion ??= persist());
      },
      fail(error: unknown) {
        // Once a child is observed, its close owns the terminal report and final output.
        if (!completion) {
          recording.fail(error);
          completion = persist();
        }
        return completion;
      },
      stopped() {
        recording.stopped();
      },
    };
  }
}

/** The bundled backend receives an instance storage port and the process it can observe. */
export function createLaunchDiagnostics(directory: (instanceId: string) => string) {
  const logs = new GameLogs(directory);
  return {
    manifest: launchDiagnosticsPlugin,
    begin: (
      id: string,
      minecraft = false,
      startupIssue: LaunchIssue = minecraft ? launchIssues.java : launchIssues.executable,
    ) => logs.begin(id, minecraft, startupIssue),
    subscribe: (observer: (instanceId: string) => void) => logs.subscribe(observer),
    read: (id: string) => logs.read(id),
    copy: (id: string, paths: readonly string[]) => logs.copy(id, paths),
  };
}
