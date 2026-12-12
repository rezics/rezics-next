export type ProtectedGameInput = {
  executable: string;
  directory: string;
  saves: string;
  network: boolean;
  sessionId: string;
};

export type ProtectedGamePlan = {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  cleanup?: () => Promise<void>;
};
