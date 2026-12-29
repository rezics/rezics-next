import type { Launcher } from '@rezics/launcher-core';
import type { RegisteredAutomationHandler } from './automation-types';
import { record } from './rpc-values';

export const agentOperations = {
  'agent-discover': 'Find the current player offer for a local repair, visual novel match or read-only Overlay status.',
  'agent-plan':
    'Propose the offered repair with offerId alone, or a visual novel match and exact actions. The player approves in REZICS Library.',
  'agent-overlay': 'Read only the offered live session’s Overlay state and recovery advice by offerId.',
  'agent-status': 'Read the progress of one plan by planId.',
  'agent-apply': 'Run a player-approved plan once. Retry a blocked step only after fresh approval.',
} as const;
export type AgentCommand = keyof typeof agentOperations;

// A terminal host has no desktop account or review surface. Never fall back to the script host.
type Dispatch = (command: AgentCommand, args: Record<string, unknown>) => Promise<unknown>;
export const desktopAgents = new WeakMap<Launcher, Dispatch>();

function entry(command: AgentCommand): RegisteredAutomationHandler {
  return {
    description: agentOperations[command],
    input: command === 'agent-discover' ? 'none' : 'json',
    runningHost: true,
    async run(core, argument) {
      const dispatch = desktopAgents.get(core);
      if (!dispatch) return { value: { state: 'desktop-required' }, partial: true };
      try {
        const args = argument === undefined ? {} : record(argument);
        return { value: await dispatch(command, args) };
      } catch {
        // Do not forward paths, validation inputs, credentials or service responses.
        return { value: { state: 'unavailable' }, partial: true };
      }
    },
  };
}

export const agentCommands = {
  'agent-discover': entry('agent-discover'),
  'agent-plan': entry('agent-plan'),
  'agent-overlay': entry('agent-overlay'),
  'agent-status': entry('agent-status'),
  'agent-apply': entry('agent-apply'),
} satisfies Record<AgentCommand, RegisteredAutomationHandler>;
