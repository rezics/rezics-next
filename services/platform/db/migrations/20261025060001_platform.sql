-- migrate:up
-- This database carries the reserved Global anchor only. Main owns community contexts.
CREATE SCHEMA platform_control;
CREATE TABLE platform_control.installation (
    singleton boolean PRIMARY KEY CHECK (singleton),
    installed_at timestamptz NOT NULL DEFAULT now(),
    transferred_at timestamptz
);
INSERT INTO platform_control.installation (singleton) VALUES (true);
CREATE SCHEMA semantic;
CREATE TABLE semantic.context (
    route integer NOT NULL CHECK (route = 0),
    context_id uuid NOT NULL CHECK (context_id = '00000000-0000-8000-8000-000000000000'),
    kind text NOT NULL CHECK (kind = 'global'),
    PRIMARY KEY (route, context_id)
);
INSERT INTO semantic.context VALUES (0, '00000000-0000-8000-8000-000000000000', 'global');

-- migrate:down
DROP TABLE semantic.context;
DROP SCHEMA semantic;
DROP TABLE platform_control.installation;
DROP SCHEMA platform_control;
