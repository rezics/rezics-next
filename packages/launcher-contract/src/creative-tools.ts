export type ToolReview = { ticket: string; path: string; name: string };
export type ToolOutcome = 'opened' | 'closed' | 'failed' | 'missing' | 'changed' | 'unavailable';
export type CreativeTool = {
  id: string;
  revision: string;
  name: string;
  path: string;
  running: boolean;
  last?: { at: string; outcome: ToolOutcome; code?: number };
};
export type CreativeToolsApi = {
  listCreativeTools(): Promise<CreativeTool[]>;
  chooseCreativeTool(): Promise<ToolReview | null>;
  saveCreativeTool(ticket: string, name: string, replace?: string): Promise<CreativeTool>;
  startCreativeTool(revision: string): Promise<CreativeTool>;
  forgetCreativeTool(revision: string): Promise<void>;
};
