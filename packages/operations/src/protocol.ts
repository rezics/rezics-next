/** Header names shared by native command transport and operation declarations. */
export const SESSION_HEADER = 'rezics-session-token';
export const IDEMPOTENCY_HEADER = 'idempotency-key';

/** Private questions require rating:vote even when the account can already browse its Library. */
export const PERSONAL_QUESTION_OPERATION_MARKERS = Object.freeze([
  'rating.personal_directory',
  'rating.personal_answers',
  'rating.personal_questions',
  'rating.personal_question_create',
  'rating.personal_question_lifecycle',
  'rating.personal_answer_set',
] as const);

/** The Library controls that require an exact, scoped operation in GET /v1/platform/exposure. */
export const LIBRARY_OPERATION_MARKERS = Object.freeze([
  ...PERSONAL_QUESTION_OPERATION_MARKERS,
  'library_resource.list',
  'library_resource.get',
  'library_resource.put',
  'library_entry.delete',
  'library_entry.restore',
  'library_entry_state_history.list',
  'library_entry_state_history.review',
  'library_entry_state_history.restore',
  'library_label.assignment_list',
  'library_label.list',
  'library_label.create',
  'library_label.rename',
  'library_label.delete',
  'library_label.assign',
  'library_label.unassign',
  'library_operation.preview',
  'library_operation.confirm',
  'library_operation.cancel',
  'library_operation.get',
  'library_operation.outcomes',
  'library_completion.list',
  'library_continue.list',
  'library_record.followed',
  'reading_match.list',
  'reading_match.mine',
  'reading_match.put',
  'library_entry_annotation_correction.create',
  'library_entry_annotation_correction.read',
  'library_entry_annotation_correction.confirm_item',
  'library_entry_annotation_correction.cancel',
  'library_export.create',
  'library_import_anilist.preview',
  'library_import_goodreads.preview',
  'library_bangumi.preview',
  'library_mal.preview',
  'library_vndb.preview',
] as const);
