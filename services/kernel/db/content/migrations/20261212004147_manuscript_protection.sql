-- migrate:up
ALTER TABLE content.account_erasure_progress DROP CONSTRAINT account_erasure_progress_phase_check;
ALTER TABLE content.account_erasure_progress ADD CONSTRAINT account_erasure_progress_phase_check
  CHECK (phase IN ('favorites','slow-mode','publication-shadow','authored','manuscripts','knowledge','uploads',
                   'reactions','poll-ballots','moderation','notices','proof','complete'));

-- Completed documents and revisions leave the work indexes. Neither resumption
-- nor the participant's final proof has to scan the retained tombstones.
CREATE INDEX manuscript_pending_erasure ON content.manuscript(route,author_account_id,catalogue_id,document_id)
  WHERE NOT author_erased OR availability<>'erased';
CREATE INDEX manuscript_revision_pending_erasure ON content.manuscript_revision(route,catalogue_id,document_id,revision_id)
  WHERE availability='available';

-- A revision appeal or a temporary deletion can advance the Post security
-- revision while the same whole-Post takedown is still in force.
ALTER TABLE content.post
  ADD COLUMN takedown_revision bigint,
  ADD CONSTRAINT post_takedown_revision_check CHECK (
    takedown_revision IS NULL OR
    (visibility='taken_down' AND takedown_revision > 0 AND takedown_revision <= security_revision)
  );

-- Keep the Post revision FK intact. Only a whole-target decision carries
-- visibility. Manuscripts have no protected visibility.
ALTER TABLE content.moderation_decision
  DROP CONSTRAINT moderation_decision_target_kind_check,
  ADD CONSTRAINT moderation_decision_target_kind_check CHECK (target_kind IN ('board','thread','post','manuscript')),
  ADD COLUMN manuscript_revision_id uuid,
  ADD COLUMN prior_visibility text CHECK (prior_visibility IN ('draft','published','protected')),
  ADD COLUMN manuscript_id uuid GENERATED ALWAYS AS (CASE WHEN target_kind='manuscript' THEN target_id END) STORED,
  ADD FOREIGN KEY (route,manuscript_id) REFERENCES content.manuscript(route,document_id),
  ADD FOREIGN KEY (route,manuscript_revision_id) REFERENCES content.manuscript_revision(route,revision_id),
  ADD CHECK (CASE WHEN target_kind='manuscript'
    THEN board_id IS NULL AND num_nonnulls(manuscript_revision_id,prior_visibility)=1
      AND prior_visibility IS DISTINCT FROM 'protected'
    WHEN target_kind IN ('thread','post') AND revision_id IS NULL
    THEN manuscript_revision_id IS NULL AND prior_visibility IS NOT NULL
    ELSE manuscript_revision_id IS NULL AND prior_visibility IS NULL END),
  ADD UNIQUE (route,decision_id,manuscript_id,manuscript_revision_id),
  ADD UNIQUE (route,decision_id,manuscript_id);

ALTER TABLE content.manuscript_revision_restriction
  ADD FOREIGN KEY (route,decision_id,document_id,revision_id)
    REFERENCES content.moderation_decision(route,decision_id,manuscript_id,manuscript_revision_id);

CREATE INDEX manuscript_whole_decisions ON content.moderation_decision(route,target_id,security_revision DESC)
  WHERE target_kind='manuscript' AND prior_visibility IS NOT NULL;

ALTER TABLE content.moderation_appeal
  ALTER COLUMN board_id DROP NOT NULL,
  ALTER COLUMN thread_id DROP NOT NULL,
  ADD COLUMN manuscript_id uuid,
  ADD FOREIGN KEY (route,decision_id,manuscript_id)
    REFERENCES content.moderation_decision(route,decision_id,manuscript_id),
  ADD CHECK ((manuscript_id IS NOT NULL AND board_id IS NULL AND thread_id IS NULL)
          OR (manuscript_id IS NULL AND board_id IS NOT NULL AND thread_id IS NOT NULL));
CREATE INDEX manuscript_pending_appeals ON content.moderation_appeal(route,manuscript_id,created_at DESC,appeal_id DESC)
  WHERE outcome IS NULL AND manuscript_id IS NOT NULL AND appellant_account_id IS NOT NULL;

ALTER TABLE content.report
  DROP CONSTRAINT report_target_kind_check, DROP CONSTRAINT report_check2,
  ADD CONSTRAINT report_target_kind_check CHECK (target_kind IN ('board','thread','post','subject','realm','account','manuscript')),
  ADD CONSTRAINT report_check2 CHECK (
    CASE WHEN target_kind='manuscript' THEN revision_id IS NOT NULL AND target_witness IS NOT NULL
      ELSE revision_id IS NULL OR target_kind IN ('thread','post') END
  );
ALTER TABLE content.report_target
  DROP CONSTRAINT report_target_target_kind_check,
  ADD CONSTRAINT report_target_target_kind_check CHECK (target_kind IN ('board','thread','post','subject','realm','account','manuscript'));
ALTER TABLE content.catalogue_report_candidate
  DROP CONSTRAINT catalogue_report_candidate_target_kind_check,
  ADD CONSTRAINT catalogue_report_candidate_target_kind_check CHECK (target_kind IN ('subject','realm','account','manuscript'));

CREATE INDEX manuscript_exact_decisions ON content.moderation_decision(route,target_id,manuscript_revision_id,security_revision DESC)
  WHERE target_kind='manuscript';

-- migrate:down
-- Forward only. Erased payloads and removed private titles cannot be recovered.
