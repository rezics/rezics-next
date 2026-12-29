import { PERSONAL_QUESTION_OPERATION_MARKERS } from '@rezics/operations/protocol';

export const defaultStoryAdmissions = [
  'selling',
  'purchases',
  'agent_verification',
  'personal_library',
  ...PERSONAL_QUESTION_OPERATION_MARKERS,
  'library_entry.restore',
  'reading_progress',
  'library_continue.list',
  'library_record.followed',
  'collections',
] as const;
