import { createContext, type ReactNode } from 'react';
import type { ZoneTypeListClusterScope } from '../geography/type-list-map';
import type { TypeListTarget } from './type-list-model';

// Only the owner of a mounted route can supply actions for its admitted lists.
export const TypeListActionContext = createContext<((node: string) => ReactNode) | undefined>(undefined);

export const TypeListContext = createContext<{
  target?: TypeListTarget;
  full?: string;
  wrapPreview?: boolean;
  editionRows?: boolean;
  cursor?: string;
  listHref?: (node: string, cursor?: string) => string | undefined;
  memberHref?: (subject: { id: string; label: string }) => string;
}>({});

/** An admitted configured Zone route can lend its native locator to its authored geographic TypeLists. */
export const ZoneGeoClusterContext = createContext<Omit<ZoneTypeListClusterScope, 'node'> | undefined>(undefined);
