--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: footprint; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA footprint;


--
-- Name: buckets(timestamp with time zone, date); Type: FUNCTION; Schema: footprint; Owner: -
--

CREATE FUNCTION footprint.buckets(started_at timestamp with time zone, reported_day date) RETURNS SETOF date
    LANGUAGE sql IMMUTABLE
    AS $$
    SELECT '-infinity'::date
    UNION ALL
    SELECT COALESCE(reported_day, (started_at AT TIME ZONE 'UTC')::date)
    WHERE started_at IS NOT NULL OR reported_day IS NOT NULL
$$;


--
-- Name: project_entry(); Type: FUNCTION; Schema: footprint; Owner: -
--

CREATE FUNCTION footprint.project_entry() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    -- Serialize projection updates per owner. A total can be deleted when its last entry leaves.
    IF TG_OP <> 'INSERT' AND OLD.deletion_id IS NULL THEN
        DELETE FROM footprint.timeline WHERE route = OLD.route AND account_id = OLD.account_id AND id = OLD.id;
        UPDATE footprint.total AS total
        SET entry_count = entry_count - 1,
            measured_count = measured_count - (OLD.duration_seconds IS NOT NULL)::integer,
            duration_seconds = total.duration_seconds - COALESCE(OLD.duration_seconds, 0)
        WHERE total.route = OLD.route AND total.account_id = OLD.account_id
          AND total.measurement = OLD.measurement
          AND total.bucket_day IN (SELECT footprint.buckets(OLD.started_at, OLD.reported_day))
          AND total.scope IN (SELECT footprint.scopes(OLD.target_id, OLD.device_id, OLD.software_id, OLD.platform_id, OLD.progress_session_id));
        DELETE FROM footprint.total WHERE route = OLD.route AND account_id = OLD.account_id AND entry_count = 0
          AND measurement = OLD.measurement
          AND bucket_day IN (SELECT footprint.buckets(OLD.started_at, OLD.reported_day))
          AND scope IN (SELECT footprint.scopes(OLD.target_id, OLD.device_id, OLD.software_id, OLD.platform_id, OLD.progress_session_id));
    END IF;
    IF TG_OP <> 'DELETE' AND NEW.deletion_id IS NULL THEN
        INSERT INTO footprint.timeline (route, account_id, scope, sort_at, id)
        SELECT NEW.route, NEW.account_id, scope,
               COALESCE(NEW.started_at, NEW.reported_day::timestamp AT TIME ZONE 'UTC', '-infinity'::timestamptz),
               NEW.id
        FROM footprint.scopes(NEW.target_id, NEW.device_id, NEW.software_id, NEW.platform_id, NEW.progress_session_id) AS scope;

        INSERT INTO footprint.total AS total
            (route, account_id, scope, bucket_day, measurement, entry_count, measured_count, duration_seconds)
        SELECT NEW.route, NEW.account_id, scope, bucket_day, NEW.measurement, 1,
               (NEW.duration_seconds IS NOT NULL)::integer, COALESCE(NEW.duration_seconds, 0)
        FROM footprint.scopes(NEW.target_id, NEW.device_id, NEW.software_id, NEW.platform_id, NEW.progress_session_id) AS scope
        CROSS JOIN footprint.buckets(NEW.started_at, NEW.reported_day) AS bucket_day
        ON CONFLICT (route, account_id, scope, bucket_day, measurement) DO UPDATE
        SET entry_count = total.entry_count + 1,
            measured_count = total.measured_count + excluded.measured_count,
            duration_seconds = total.duration_seconds + excluded.duration_seconds;
    END IF;
    RETURN NULL;
END
$$;


--
-- Name: scopes(uuid, uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: footprint; Owner: -
--

CREATE FUNCTION footprint.scopes(target uuid, device uuid, software uuid, platform uuid, progress_session uuid) RETURNS SETOF text
    LANGUAGE sql IMMUTABLE
    AS $$
    SELECT DISTINCT concat_ws('/',
        CASE WHEN mask & 1 <> 0 THEN COALESCE(target::text, '') ELSE '' END,
        CASE WHEN mask & 2 <> 0 THEN COALESCE(device::text, '') ELSE '' END,
        CASE WHEN mask & 4 <> 0 THEN COALESCE(software::text, '') ELSE '' END,
        CASE WHEN mask & 8 <> 0 THEN COALESCE(platform::text, '') ELSE '' END,
        CASE WHEN mask & 16 <> 0 THEN COALESCE(progress_session::text, '') ELSE '' END)
    FROM generate_series(0, 31) AS mask
    ORDER BY 1
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: entry; Type: TABLE; Schema: footprint; Owner: -
--

CREATE TABLE footprint.entry (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    id uuid NOT NULL,
    target_id uuid NOT NULL,
    deletion_id uuid,
    device_id uuid,
    software_id uuid,
    platform_id uuid,
    progress_session_id uuid,
    started_at timestamp(3) with time zone,
    ended_at timestamp(3) with time zone,
    reported_day date,
    duration_seconds integer,
    measurement text NOT NULL,
    origin_id uuid,
    revision integer DEFAULT 1 NOT NULL,
    recorded_at timestamp(3) with time zone NOT NULL,
    CONSTRAINT entry_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT entry_check1 CHECK ((route = ((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)))),
    CONSTRAINT entry_check2 CHECK (((started_at IS NULL) = (ended_at IS NULL))),
    CONSTRAINT entry_check3 CHECK (((started_at IS NULL) OR ((ended_at > started_at) AND (reported_day IS NULL)))),
    CONSTRAINT entry_check4 CHECK (((started_at IS NULL) OR (duration_seconds IS NULL) OR ((duration_seconds)::numeric <= EXTRACT(epoch FROM (ended_at - started_at))))),
    CONSTRAINT entry_check5 CHECK (((started_at IS NOT NULL) OR (reported_day IS NOT NULL) OR (duration_seconds IS NOT NULL))),
    CONSTRAINT entry_check6 CHECK (((measurement = 'process_elapsed'::text) = (origin_id IS NOT NULL))),
    CONSTRAINT entry_check7 CHECK (((measurement <> 'process_elapsed'::text) OR ((started_at IS NOT NULL) AND (duration_seconds IS NOT NULL)))),
    CONSTRAINT entry_duration_seconds_check CHECK (((duration_seconds >= 0) AND (duration_seconds <= 2678400))),
    CONSTRAINT entry_measurement_check CHECK ((measurement = ANY (ARRAY['reported'::text, 'process_elapsed'::text]))),
    CONSTRAINT entry_revision_check CHECK ((revision > 0))
);


--
-- Name: provider_total; Type: TABLE; Schema: footprint; Owner: -
--

CREATE TABLE footprint.provider_total (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    id uuid NOT NULL,
    target_id uuid NOT NULL,
    deletion_id uuid,
    provider text NOT NULL,
    source_account text NOT NULL COLLATE pg_catalog."C",
    external_title text NOT NULL COLLATE pg_catalog."C",
    "window" text NOT NULL,
    observed_at timestamp(3) with time zone NOT NULL,
    duration_seconds bigint NOT NULL,
    CONSTRAINT provider_total_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT provider_total_check1 CHECK ((route = ((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)))),
    CONSTRAINT provider_total_duration_seconds_check CHECK (((duration_seconds >= 0) AND (duration_seconds <= '31557600000'::bigint))),
    CONSTRAINT provider_total_external_title_check CHECK (((octet_length(external_title) >= 1) AND (octet_length(external_title) <= 128))),
    CONSTRAINT provider_total_provider_check CHECK ((provider = ANY (ARRAY['steam'::text, 'xbox'::text, 'playstation'::text, 'epic'::text]))),
    CONSTRAINT provider_total_source_account_check CHECK (((octet_length(source_account) >= 1) AND (octet_length(source_account) <= 128))),
    CONSTRAINT provider_total_window_check CHECK (("window" = ANY (ARRAY['lifetime'::text, 'recent_two_weeks'::text])))
);


--
-- Name: timeline; Type: TABLE; Schema: footprint; Owner: -
--

CREATE TABLE footprint.timeline (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    scope text NOT NULL COLLATE pg_catalog."C",
    sort_at timestamp(3) with time zone NOT NULL,
    id uuid NOT NULL
);


--
-- Name: total; Type: TABLE; Schema: footprint; Owner: -
--

CREATE TABLE footprint.total (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    scope text NOT NULL COLLATE pg_catalog."C",
    bucket_day date NOT NULL,
    measurement text NOT NULL,
    entry_count bigint NOT NULL,
    measured_count bigint NOT NULL,
    duration_seconds bigint NOT NULL,
    CONSTRAINT total_check CHECK (((measured_count >= 0) AND (measured_count <= entry_count))),
    CONSTRAINT total_duration_seconds_check CHECK ((duration_seconds >= 0)),
    CONSTRAINT total_entry_count_check CHECK ((entry_count >= 0))
);


--
-- Name: entry entry_pkey; Type: CONSTRAINT; Schema: footprint; Owner: -
--

ALTER TABLE ONLY footprint.entry
    ADD CONSTRAINT entry_pkey PRIMARY KEY (route, account_id, id);


--
-- Name: entry entry_route_account_id_origin_id_key; Type: CONSTRAINT; Schema: footprint; Owner: -
--

ALTER TABLE ONLY footprint.entry
    ADD CONSTRAINT entry_route_account_id_origin_id_key UNIQUE (route, account_id, origin_id);


--
-- Name: provider_total provider_total_pkey; Type: CONSTRAINT; Schema: footprint; Owner: -
--

ALTER TABLE ONLY footprint.provider_total
    ADD CONSTRAINT provider_total_pkey PRIMARY KEY (route, account_id, id);


--
-- Name: timeline timeline_pkey; Type: CONSTRAINT; Schema: footprint; Owner: -
--

ALTER TABLE ONLY footprint.timeline
    ADD CONSTRAINT timeline_pkey PRIMARY KEY (route, account_id, scope, sort_at, id);


--
-- Name: total total_pkey; Type: CONSTRAINT; Schema: footprint; Owner: -
--

ALTER TABLE ONLY footprint.total
    ADD CONSTRAINT total_pkey PRIMARY KEY (route, account_id, scope, bucket_day, measurement);


--
-- Name: footprint_provider_live; Type: INDEX; Schema: footprint; Owner: -
--

CREATE UNIQUE INDEX footprint_provider_live ON footprint.provider_total USING btree (route, account_id, provider, source_account, external_title, "window") WHERE (deletion_id IS NULL);


--
-- Name: footprint_provider_target; Type: INDEX; Schema: footprint; Owner: -
--

CREATE INDEX footprint_provider_target ON footprint.provider_total USING btree (route, account_id, target_id, id) WHERE (deletion_id IS NULL);


--
-- Name: footprint_timeline_entry; Type: INDEX; Schema: footprint; Owner: -
--

CREATE INDEX footprint_timeline_entry ON footprint.timeline USING btree (route, account_id, id);


--
-- Name: entry footprint_project_entry; Type: TRIGGER; Schema: footprint; Owner: -
--

CREATE TRIGGER footprint_project_entry AFTER INSERT OR DELETE OR UPDATE ON footprint.entry FOR EACH ROW EXECUTE FUNCTION footprint.project_entry();


--
-- Name: timeline timeline_route_account_id_id_fkey; Type: FK CONSTRAINT; Schema: footprint; Owner: -
--

ALTER TABLE ONLY footprint.timeline
    ADD CONSTRAINT timeline_route_account_id_id_fkey FOREIGN KEY (route, account_id, id) REFERENCES footprint.entry(route, account_id, id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


