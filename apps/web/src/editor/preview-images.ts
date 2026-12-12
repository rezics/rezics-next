import { createContext } from 'react';
import type { DocumentImagePresentation } from '../threads/document-media';

export const PreviewImages = createContext<(id: string) => DocumentImagePresentation | null>(() => null);
