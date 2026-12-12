export type GameSaveAccess = 'read' | 'write';
export type GameSaveCloseReason = 'denied' | 'disconnected' | 'unavailable';
export type GameSaveErrorCode = GameSaveCloseReason | 'invalid' | 'conflict' | 'quota';

export class GameSaveError extends Error {
  readonly code: GameSaveErrorCode;
  constructor(code: GameSaveErrorCode);
}

export interface GameSaves {
  /** The player's actual grant. Write includes read. */
  readonly access: GameSaveAccess;
  readonly closed: Promise<GameSaveCloseReason>;
  list(): Promise<{ revision: number; slots: { name: string; bytes: number }[] }>;
  read(name: string): Promise<{ revision: number; data: Uint8Array | null }>;
  /** The expected revision covers every slot in the game. */
  write(name: string, data: Uint8Array, revision: number): Promise<{ revision: number }>;
  remove(name: string, revision: number): Promise<{ revision: number }>;
  disconnect(): void;
}

/** Call directly from a player gesture. Access defaults to read. */
export function connectGameSaves(game: string, access?: GameSaveAccess): Promise<GameSaves>;
