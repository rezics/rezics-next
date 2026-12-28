import { createContext, useContext } from 'react';
import type { Request } from '@rezics/browser-sdk';
import type { ManagerCommand, ManagerState } from './catalogue';

type Source = { file: string; url: string; size: number; sha256: string };
export type Receipt = {
  id: string;
  revision: number;
  name: string;
  packageId: string;
  version: string;
  offset: number;
  next: number | null;
  sources: Source[];
};
type ReleaseMatch = {
  id: string;
  type: string;
  labels?: { en?: string };
  summary?: { description?: { value: string } } | null;
};

export type ManagerEvents = {
  navigate: (path: string) => void;
  inbox: (requests: Request[]) => void;
  reload: () => void;
};

export type ManagerServices = {
  path: () => string;
  navigate: (path: string) => void;
  subscribe: (events: ManagerEvents) => () => void;
  protectDraft: () => () => void;
  command: (payload: ManagerCommand) => Promise<ManagerState>;
  requestSites: (origins: string[]) => Promise<boolean>;
  search: (q: string, cursor?: string) => Promise<{ subjects: ReleaseMatch[]; next: string | null }>;
  inspect: (id: string, offset: number) => Promise<Receipt>;
  chooseFile: (accept: string) => Promise<File | undefined>;
  download: (name: string, text: string) => void;
  copy: (text: string) => Promise<void>;
  open: (url: string) => Promise<void>;
};

export const Services = createContext<ManagerServices | null>(null);

export function useManagerServices() {
  const services = useContext(Services);
  if (!services) throw new Error('Mount the scripts manager with browser services.');
  return services;
}
