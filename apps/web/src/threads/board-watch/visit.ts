import type {
  BoardWatchCommand,
  BoardWatchCommandResult,
  BoardWatchNative,
  BoardWatchPage,
  BoardWatchReadRequest,
  BoardWatchReadResult,
  BoardWatchTarget,
} from './contract';

export type BoardWatchVisitBinding = Readonly<{
  boardId: string;
  accountId: string;
  csrfToken: string;
  authorityKey: string;
  choice?: BoardWatchTarget;
  isCurrent: () => boolean;
  native: BoardWatchNative;
}>;

export type BoardWatchView = Readonly<{
  phase: 'checking' | 'current' | 'read-failed' | 'conflict' | 'denied' | 'unavailable' | 'unknown' | 'retired';
  page?: BoardWatchPage;
  command: 'none' | 'sending' | 'acknowledged' | 'unknown' | 'conflict' | 'denied';
  retryWatching?: boolean;
  retryReplace?: boolean;
  retryEdit?: 'add' | 'remove' | 'keep';
  reviewingListed?: boolean;
  acknowledgement?: Readonly<{ watching: boolean; revision: number }>;
}>;

type LiveBinding = Readonly<{ value: BoardWatchVisitBinding }>;

function sameVisit(left: BoardWatchVisitBinding, right: BoardWatchVisitBinding): boolean {
  return (
    left.boardId === right.boardId &&
    left.accountId === right.accountId &&
    left.csrfToken === right.csrfToken &&
    left.authorityKey === right.authorityKey &&
    left.choice?.choiceId === right.choice?.choiceId &&
    left.choice?.policyRevision === right.choice?.policyRevision &&
    left.native === right.native
  );
}

/** One page visit owns one exact native read and immutable, replayable command operands. */
export class BoardWatchVisit {
  private view: BoardWatchView = Object.freeze({ phase: 'checking', command: 'none' });
  private readonly listeners = new Set<() => void>();
  private owner: (BoardWatchReadRequest & { isCurrent: () => boolean }) | undefined;
  private readonly original: BoardWatchVisitBinding;
  private readonly latest: () => LiveBinding;
  private started = false;
  private connected = false;
  private retired = false;
  private connection = 0;
  private active: object | undefined;
  private command: BoardWatchCommand | undefined;
  private edit: BoardWatchView['retryEdit'];
  private choicesAllowed: boolean | undefined;
  private choiceVersion = 0;
  private waitingForChoices = false;

  constructor(binding: BoardWatchVisitBinding, latest: () => LiveBinding) {
    this.original = binding;
    this.latest = latest;
    this.owner = Object.freeze({
      boardId: binding.boardId,
      accountId: binding.accountId,
      csrfToken: binding.csrfToken,
      isCurrent: binding.isCurrent,
    });
  }

  matches(binding: BoardWatchVisitBinding): boolean {
    return sameVisit(this.original, binding);
  }

  snapshot = (): BoardWatchView => this.view;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private publish(view: BoardWatchView) {
    this.view = Object.freeze(
      view.command === 'unknown' && this.command
        ? {
            ...view,
            retryWatching: this.command.watching,
            retryReplace: !!this.command.replace,
            ...(this.edit ? { retryEdit: this.edit } : {}),
          }
        : view,
    );
    for (const listener of this.listeners) listener();
  }

  retire = () => {
    if (this.retired) return;
    this.retired = true;
    this.connected = false;
    this.connection++;
    this.active = undefined;
    this.command = undefined;
    this.owner = undefined;
    this.publish({ phase: 'retired', command: 'none' });
  };

  private current(): boolean {
    const owner = this.owner;
    if (this.retired || !this.connected || !owner) return false;
    const live = this.latest().value;
    if (!sameVisit(this.original, live) || !owner.isCurrent?.() || !live.isCurrent()) {
      this.retire();
      return false;
    }
    return true;
  }

  connect = () => {
    if (this.retired) return () => {};
    this.connected = true;
    const ticket = ++this.connection;
    if (!this.started) {
      this.started = true;
      void this.read();
    }
    return () => {
      if (!this.connected || ticket !== this.connection) return;
      this.connected = false;
      const disconnected = ++this.connection;
      queueMicrotask(() => {
        if (!this.connected && this.connection === disconnected) this.retire();
      });
    };
  };

  // A classification grant governs only the optional scope, never the watch episode or its receipt.
  observeChoices = (admitted: boolean) => {
    if (this.retired || admitted === this.choicesAllowed) return;
    this.choicesAllowed = admitted;
    const page = this.view.page;
    if (!admitted) {
      this.choiceVersion++;
      this.waitingForChoices = false;
      if (page?.viewer.scope) {
        this.publish({
          ...this.view,
          reviewingListed: false,
          page: { ...page, viewer: { ...page.viewer, scope: null } },
        });
        return;
      }
    } else if (this.waitingForChoices && !this.active && page && this.view.command !== 'unknown') {
      void this.read();
      return;
    }
    if (this.original.choice || this.command?.selection || page?.viewer.scope === null) this.publish({ ...this.view });
  };

  canRetry = () => this.view.phase !== 'denied' && (!this.command?.selection || this.choicesAllowed === true);

  canBegin = (): boolean => {
    const page = this.view.page;
    if (!this.connected || this.retired || this.view.phase !== 'current' || !page || this.active) return false;
    if (this.view.command === 'sending' || this.view.command === 'unknown' || this.view.command === 'denied')
      return false;
    if (this.original.choice && !page.viewer.watching && !this.choicesAllowed) return false;
    const advice = page.viewer.watching ? page.actions.unwatch : page.actions.watch;
    return advice === 'available';
  };

  private canChangeScope() {
    const page = this.view.page;
    return this.canBegin() && page?.viewer.watching && page.actions.replace === 'available';
  }

  canReplace = (): boolean => {
    if (!this.canChangeScope() || (this.original.choice && !this.choicesAllowed)) return false;
    const scope = this.view.page!.viewer.scope;
    if (scope && this.original.choice && this.original.choice.policyRevision !== scope.policyRevision) return false;
    return this.original.choice
      ? !!scope?.incomplete ||
          scope?.choices.length !== 1 ||
          this.original.choice.choiceId !== scope.choices[0]?.choiceId
      : scope !== undefined;
  };

  canAdd = (): boolean => {
    const { choice } = this.original;
    const scope = this.view.page?.viewer.scope;
    return !!(
      this.canChangeScope() &&
      choice &&
      scope &&
      !scope.incomplete &&
      scope.choices.length < 32 &&
      choice.policyRevision === scope.policyRevision &&
      !scope.choices.some((item) => item.choiceId === choice.choiceId)
    );
  };

  canRemove = (): boolean => {
    const scope = this.view.page?.viewer.scope;
    return !!(this.canChangeScope() && scope && !scope.incomplete && scope.choices.length > 1);
  };

  canKeepListed = () =>
    this.choicesAllowed === true && this.view.page?.viewer.scope?.incomplete === true && this.canReplace();

  reviewListed = (observed: BoardWatchView) => {
    if (observed !== this.view || !this.current() || !this.canKeepListed()) return;
    this.publish({ ...observed, reviewingListed: !observed.reviewingListed });
  };

  keepListed = (observed: BoardWatchView) => {
    if (observed === this.view && observed.reviewingListed) this.change('keep');
  };

  begin = () => this.change('toggle');
  replace = () => this.change('replace');
  add = () => this.change('add');
  remove = (id: string) => this.change('remove', id);

  private change(action: 'toggle' | 'replace' | 'add' | 'remove' | 'keep', removeId?: string) {
    if (!this.canBegin() || !this.current()) return;
    const page = this.view.page!;
    const { scope, watching } = page.viewer;
    const replace = action !== 'toggle';
    const choice = this.original.choice;
    let selected: { choiceIds: string[]; policyRevision: number } | undefined;
    if (action === 'keep') {
      if (!scope || !this.canKeepListed()) return;
      // Keep the reviewed IDs together so each surviving option retains its original enrollment.
      selected = { choiceIds: scope.choices.map((item) => item.choiceId), policyRevision: scope.policyRevision };
    } else if (action === 'add' || action === 'remove') {
      if (!scope || (action === 'add' ? !this.canAdd() : !this.canRemove())) return;
      const ids = scope.choices.map((item) => item.choiceId);
      if (action === 'remove' && (!removeId || !ids.includes(removeId))) return;
      selected = {
        choiceIds: action === 'add' ? [...ids, choice!.choiceId] : ids.filter((id) => id !== removeId),
        policyRevision: scope.policyRevision,
      };
    } else {
      if (replace && !this.canReplace()) return;
      if ((replace || !watching) && choice)
        selected = { choiceIds: [choice.choiceId], policyRevision: choice.policyRevision };
    }
    const owner = this.owner!;
    const command: BoardWatchCommand = Object.freeze({
      boardId: owner.boardId,
      accountId: owner.accountId,
      csrfToken: owner.csrfToken,
      isCurrent: () => owner.isCurrent() && (!selected || this.choicesAllowed === true),
      watching: replace || !page.viewer.watching,
      ...(replace ? { replace: true as const } : {}),
      ...(selected
        ? {
            selection: Object.freeze({
              choiceIds: Object.freeze(selected.choiceIds.sort()),
              policyRevision: selected.policyRevision,
            }),
          }
        : {}),
      expectedRevision: page.viewer.revision,
      idempotencyKey: crypto.randomUUID(),
    });
    this.edit = action === 'toggle' || action === 'replace' ? undefined : action;
    this.command = command;
    void this.submit(command);
  }

  retry = () => {
    if (this.view.command !== 'unknown' || !this.command || !this.canRetry() || !this.current() || this.active) return;
    void this.submit(this.command);
  };

  read = async () => {
    if (!this.current() || this.active) return;
    const ticket = {};
    this.active = ticket;
    const command = this.view.command;
    const choiceVersion = this.choicesAllowed === false ? undefined : this.choiceVersion;
    this.waitingForChoices = false;
    this.publish({
      phase: 'checking',
      command,
      ...(this.view.acknowledgement ? { acknowledgement: this.view.acknowledgement } : {}),
    });
    const owner = this.owner!;
    const request: BoardWatchReadRequest = Object.freeze({ ...owner });
    try {
      const result = await this.original.native.read(request);
      if (!this.current() || this.active !== ticket) return;
      if (
        result.kind === 'current' &&
        result.page.viewer.scope &&
        (!this.choicesAllowed || this.choiceVersion !== choiceVersion)
      ) {
        this.waitingForChoices = this.choicesAllowed === undefined;
        const { page } = result;
        this.acceptRead({ kind: 'current', page: { ...page, viewer: { ...page.viewer, scope: null } } }, command);
      } else this.acceptRead(result, command);
    } catch {
      if (this.current() && this.active === ticket)
        this.publish({
          phase: 'read-failed',
          command,
          ...(this.view.acknowledgement ? { acknowledgement: this.view.acknowledgement } : {}),
        });
    } finally {
      if (this.active === ticket) this.active = undefined;
    }
  };

  private acceptRead(result: BoardWatchReadResult, command: BoardWatchView['command']) {
    if (result.kind === 'current') {
      // A successful explicit inspection retires a ruled-out command, but not an uncertain or acknowledged one.
      const recoveredCommand = command === 'denied' || command === 'conflict' ? 'none' : command;
      if (command === 'conflict') this.command = undefined;
      this.publish({
        phase: 'current',
        page: result.page,
        command: recoveredCommand,
        ...(this.view.acknowledgement ? { acknowledgement: this.view.acknowledgement } : {}),
      });
    } else if (result.kind === 'access-lost') {
      if (command !== 'unknown') this.command = undefined;
      this.publish({ phase: 'denied', command: command === 'unknown' ? command : 'denied' });
    } else if (result.kind === 'conflict') {
      this.publish({
        phase: 'conflict',
        command,
        ...(this.view.acknowledgement ? { acknowledgement: this.view.acknowledgement } : {}),
      });
    } else if (result.kind === 'unavailable') {
      this.publish({
        phase: 'unavailable',
        command,
        ...(this.view.acknowledgement ? { acknowledgement: this.view.acknowledgement } : {}),
      });
    } else {
      this.publish({
        phase: 'read-failed',
        command,
        ...(this.view.acknowledgement ? { acknowledgement: this.view.acknowledgement } : {}),
      });
    }
  }

  private async submit(command: BoardWatchCommand) {
    if (!this.current() || this.active) return;
    const replay = this.view.command === 'unknown';
    const ticket = {};
    this.active = ticket;
    this.publish({
      phase: 'current',
      ...(this.view.page ? { page: this.view.page } : {}),
      command: 'sending',
      ...(this.view.acknowledgement ? { acknowledgement: this.view.acknowledgement } : {}),
    });
    let inspectAfter = false;
    try {
      const result = await this.original.native.set(command);
      if (!this.current() || this.active !== ticket) return;
      inspectAfter = this.acceptCommand(result, replay);
    } catch {
      if (this.current() && this.active === ticket) this.publish({ phase: 'unknown', command: 'unknown' });
    } finally {
      if (this.active === ticket) this.active = undefined;
      if (inspectAfter) void this.read();
    }
  }

  private acceptCommand(result: BoardWatchCommandResult, replay: boolean): boolean {
    if (result.kind === 'acknowledged') {
      this.command = undefined;
      const acknowledgement = Object.freeze({ watching: result.watching, revision: result.revision });
      this.publish({ phase: 'checking', command: 'acknowledged', acknowledgement });
      return true;
    }
    if (result.kind === 'conflict') {
      this.publish({ phase: 'conflict', command: 'conflict' });
    } else if (result.kind === 'unknown') {
      this.publish({ phase: 'unknown', command: 'unknown' });
    } else if (result.kind === 'refused') {
      // A refused retry says nothing about a request whose outcome was already unknown.
      if (!replay) this.command = undefined;
      this.publish({
        phase: result.reason === 'unavailable' ? 'unavailable' : 'denied',
        command: replay ? 'unknown' : 'denied',
      });
    }
    return false;
  }
}
