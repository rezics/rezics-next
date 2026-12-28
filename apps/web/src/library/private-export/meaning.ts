import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { signalCopy } from '../reading-signals/copy';
import type { ExportFailureKind, ExportSection, ExportState } from './contract';

export function exportSectionLabel(section: string): string {
  if (section === 'fic') return m.library_export_section_fic();
  if (section === 'readingFeedback') return m.library_export_section_reading_feedback();
  if (section === 'entries') return m.library_export_section_entries();
  if (section === 'labels') return m.library_export_section_labels();
  if (section === 'assignments') return m.library_export_section_assignments();
  if (section === 'sessions') return m.library_export_section_sessions();
  if (section === 'units') return m.library_export_section_units();
  if (section === 'history') return m.library_export_section_history();
  if (section === 'holdings') return m.library_export_section_holdings();
  if (section === 'collections') return m.library_export_section_collections();
  if (section === 'collectionPins') return m.library_export_section_pins();
  if (section === 'occurrences') return m.library_export_section_occurrences();
  if (section === 'annotations') return m.library_export_section_annotations();
  if (section === 'provenance') return m.library_export_section_provenance();
  if (section === 'hostedReading') return m.library_export_section_hosted_reading();
  if (section === 'readingDays') return m.library_export_section_reading_days();
  if (section === 'journals') return m.library_export_section_journals();
  if (section === 'bangumiUploads' || section === 'bangumiEvidence') return m.library_export_section_bangumi();
  if (section === 'malImports' || section === 'malEvidence') return m.library_export_section_mal();
  if (section === 'vndbUploads') return m.library_export_section_vndb();
  if (section === 'vndbEvidence') return m.library_export_section_vndb_evidence();
  if (section === 'anilistUploads') return m.library_export_section_anilist();
  if (section === 'anilistEvidence') return m.library_export_section_anilist_evidence();
  return m.library_export_section_other({ section });
}

export function exportFailureLabel(kind: ExportFailureKind, detail?: string): string {
  if (kind === 'denied') return m.library_export_denied();
  if (kind === 'not-found') return m.library_export_not_found();
  if (kind === 'conflict') return m.library_export_conflict();
  if (kind === 'idempotency') return m.library_export_idempotency();
  if (kind === 'invalid-cursor') return m.library_export_invalid_cursor();
  if (kind === 'malformed')
    return detail ? m.library_export_malformed_detail({ detail }) : m.library_export_malformed();
  return m.library_export_unavailable();
}

export function exportTerminalLabel(state: ExportState): string {
  if (state === 'stale') return m.library_export_stale();
  if (state === 'cancelled') return m.library_export_cancelled();
  if (state === 'expired') return m.library_export_expired();
  if (state === 'limit') return m.library_export_limit();
  return m.library_export_unavailable();
}

// Keep short names distinct even when the full coverage text describes both parts of an import.
export function exportSectionName(section: ExportSection): string {
  switch (section) {
    case 'entries':
      return m.library_export_name_entries();
    case 'labels':
      return m.library_labels_heading();
    case 'assignments':
      return m.library_export_name_assignments();
    case 'sessions':
      return m.library_export_name_sessions();
    case 'units':
      return m.library_progress_units();
    case 'history':
      return m.library_export_name_history();
    case 'holdings':
      return m.library_copy_heading();
    case 'collections':
      return m.library_collections();
    case 'collectionPins':
      return m.library_export_name_pins();
    case 'occurrences':
      return m.library_export_name_occurrences();
    case 'annotations':
      return m.library_export_name_annotations();
    case 'provenance':
      return m.library_export_name_provenance();
    case 'hostedReading':
      return m.library_export_name_hosted();
    case 'readingDays':
      return m.library_reading_days_title();
    case 'fic':
      return 'REZICS Fic';
    case 'readingFeedback':
      return signalCopy[getLocale()].add;
    case 'journals':
      return m.library_export_name_journals();
    case 'bangumiUploads':
      return m.library_export_name_uploads({ provider: 'Bangumi' });
    case 'bangumiEvidence':
      return m.library_export_name_evidence({ provider: 'Bangumi' });
    case 'malImports':
      return m.library_export_name_uploads({ provider: 'MyAnimeList' });
    case 'malEvidence':
      return m.library_export_name_evidence({ provider: 'MyAnimeList' });
    case 'vndbUploads':
      return m.library_export_name_uploads({ provider: 'VNDB' });
    case 'vndbEvidence':
      return m.library_export_name_evidence({ provider: 'VNDB' });
    case 'anilistUploads':
      return m.library_export_name_uploads({ provider: 'AniList' });
    case 'anilistEvidence':
      return m.library_export_name_evidence({ provider: 'AniList' });
  }
}
