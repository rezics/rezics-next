import { createContext, type ReactNode } from 'react';
import type { RecordAudience } from '../record-audience';

// Keep the overview's original question, reader lease and disclosed edition facts in the privacy review.
export const BookPrivacyRatingContext = createContext<{
  subjectId: string;
  subjectType: 'schema:Book' | 'bf:Instance';
  locale: string;
  editor: ReactNode;
  audience?: RecordAudience | undefined;
} | null>(null);
