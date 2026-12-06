CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE flags (
  key             text PRIMARY KEY CHECK (key ~ '^[a-z0-9][a-z0-9_.:-]{0,63}$'),
  description     text NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  enabled         boolean NOT NULL DEFAULT false,
  rollout_percent int NOT NULL DEFAULT 0 CHECK (rollout_percent BETWEEN 0 AND 100),
  allowlist       text[] NOT NULL DEFAULT '{}',
  version         int NOT NULL DEFAULT 1,
  updated_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- One row. Every change to the set of flags bumps it in the same transaction,
-- so SDKs can tell "something changed" with a single number.
CREATE TABLE flag_state (
  id      int PRIMARY KEY CHECK (id = 1),
  version bigint NOT NULL
);
INSERT INTO flag_state (id, version) VALUES (1, 1);

CREATE TABLE sdk_keys (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label      text NOT NULL,
  key_hash   text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
