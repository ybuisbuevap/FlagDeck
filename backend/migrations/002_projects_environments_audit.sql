CREATE TABLE projects (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80)
);
INSERT INTO projects VALUES ('default', 'Default project');

CREATE TABLE environments (
  scope text PRIMARY KEY,
  project_id text NOT NULL REFERENCES projects(id),
  name text NOT NULL CHECK (name IN ('development', 'staging', 'production')),
  version bigint NOT NULL DEFAULT 1,
  UNIQUE (project_id, name),
  CHECK (scope = project_id || ':' || name)
);
INSERT INTO environments (scope, project_id, name) VALUES
  ('default:development', 'default', 'development'),
  ('default:staging', 'default', 'staging'),
  ('default:production', 'default', 'production');
UPDATE environments SET version = (SELECT version FROM flag_state WHERE id = 1)
  WHERE scope = 'default:production';

ALTER TABLE flags ADD COLUMN scope text NOT NULL DEFAULT 'default:production' REFERENCES environments(scope);
ALTER TABLE flags DROP CONSTRAINT flags_pkey;
ALTER TABLE flags ADD PRIMARY KEY (scope, key);
ALTER TABLE sdk_keys ADD COLUMN scope text NOT NULL DEFAULT 'default:production' REFERENCES environments(scope);
CREATE INDEX sdk_keys_scope_idx ON sdk_keys(scope);
DROP TABLE flag_state;

CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scope text NOT NULL REFERENCES environments(scope),
  flag_key text NOT NULL,
  action text NOT NULL CHECK (action IN ('CREATE', 'UPDATE', 'DELETE')),
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_name text NOT NULL,
  before_value jsonb,
  after_value jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_scope_idx ON audit_logs(scope, id DESC);
