-- =============================================================
-- DashBuild MVP schema + seed data
-- =============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------
-- TABLES
-- ---------------------------------------------------------------

CREATE TABLE apps (
    id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    name             TEXT        NOT NULL,
    table_whitelist  TEXT[]      NOT NULL DEFAULT '{}',
    locked_filters   JSONB       NOT NULL DEFAULT '[]',
    created_at       TIMESTAMPTZ          DEFAULT now()
);

CREATE TABLE users (
    id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    email         TEXT        UNIQUE NOT NULL,
    password_hash TEXT        NOT NULL DEFAULT '',
    app_id        UUID        REFERENCES apps(id),
    role          TEXT        NOT NULL,
    profile       JSONB       NOT NULL DEFAULT '{}',
    created_at    TIMESTAMPTZ          DEFAULT now()
);

CREATE TABLE app_roles (
    id              UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
    app_id          UUID    REFERENCES apps(id),
    role            TEXT    NOT NULL,
    row_filters     JSONB   NOT NULL DEFAULT '[]',
    allowed_columns TEXT[],
    can_build       BOOL             DEFAULT false,
    can_publish     BOOL             DEFAULT false,
    can_export      BOOL             DEFAULT false,
    can_nl_search   BOOL             DEFAULT false,
    UNIQUE (app_id, role)
);

CREATE TABLE charts (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id   UUID        REFERENCES users(id),
    app_id     UUID        REFERENCES apps(id),
    title      TEXT        NOT NULL,
    config     JSONB       NOT NULL,
    visibility TEXT        NOT NULL DEFAULT 'private',
    created_at TIMESTAMPTZ          DEFAULT now()
);

CREATE TABLE dashboards (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id   UUID        REFERENCES users(id),
    app_id     UUID        REFERENCES apps(id),
    name       TEXT        NOT NULL,
    chart_ids  UUID[]      NOT NULL DEFAULT '{}',
    layout     JSONB       NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ          DEFAULT now()
);

CREATE TABLE schema_registry (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    app_id     UUID        REFERENCES apps(id),
    table_name TEXT        NOT NULL,
    label      TEXT        NOT NULL,
    columns    JSONB       NOT NULL DEFAULT '[]',
    synced_at  TIMESTAMPTZ          DEFAULT now(),
    UNIQUE (app_id, table_name)
);

-- ---------------------------------------------------------------
-- INDEXES
-- ---------------------------------------------------------------

CREATE INDEX idx_users_app          ON users (app_id);
CREATE INDEX idx_app_roles_app      ON app_roles (app_id);
CREATE INDEX idx_charts_app         ON charts (app_id);
CREATE INDEX idx_charts_owner       ON charts (owner_id);
CREATE INDEX idx_dashboards_app     ON dashboards (app_id);
CREATE INDEX idx_schema_registry_app ON schema_registry (app_id, table_name);

-- ---------------------------------------------------------------
-- SEED DATA
-- ---------------------------------------------------------------

-- HR Portal app (fixed UUID)
INSERT INTO apps (id, name, table_whitelist, locked_filters) VALUES
    ('11111111-1111-1111-1111-111111111111',
     'HR Portal',
     '{FACT_HEADCOUNT,DIM_EMPLOYEE}',
     '[]');

-- Users — one per role, all belonging to HR Portal
-- password_hash is bcrypt of "peekr123" (dev seed only)
INSERT INTO users (id, email, password_hash, app_id, role) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001',
     'platform_admin@dashbuild.internal',
     '$2b$12$aaXaM/vjL.NWu4hA5hk9Oe3F4Jav15is4zv5//dRg3XTt.k1MKZRy',
     '11111111-1111-1111-1111-111111111111',
     'platform_admin'),
    ('aaaaaaaa-0000-0000-0000-000000000002',
     'app_admin@dashbuild.internal',
     '$2b$12$aaXaM/vjL.NWu4hA5hk9Oe3F4Jav15is4zv5//dRg3XTt.k1MKZRy',
     '11111111-1111-1111-1111-111111111111',
     'app_admin'),
    ('aaaaaaaa-0000-0000-0000-000000000003',
     'analyst@dashbuild.internal',
     '$2b$12$aaXaM/vjL.NWu4hA5hk9Oe3F4Jav15is4zv5//dRg3XTt.k1MKZRy',
     '11111111-1111-1111-1111-111111111111',
     'analyst'),
    ('aaaaaaaa-0000-0000-0000-000000000004',
     'viewer@dashbuild.internal',
     '$2b$12$aaXaM/vjL.NWu4hA5hk9Oe3F4Jav15is4zv5//dRg3XTt.k1MKZRy',
     '11111111-1111-1111-1111-111111111111',
     'viewer');

-- app_roles — permission config per role for HR Portal
INSERT INTO app_roles (app_id, role, row_filters, allowed_columns, can_build, can_publish, can_export, can_nl_search) VALUES
    ('11111111-1111-1111-1111-111111111111', 'platform_admin', '[]', NULL, true,  true,  true,  true),
    ('11111111-1111-1111-1111-111111111111', 'app_admin',      '[]', NULL, true,  true,  true,  true),
    ('11111111-1111-1111-1111-111111111111', 'analyst',        '[]', NULL, true,  false, true,  true),
    ('11111111-1111-1111-1111-111111111111', 'viewer',         '[]', NULL, false, false, false, false);
