\set ON_ERROR_STOP on
-- Simula un staging donde la tabla OTP existe desde antes de prechecks.
CREATE SCHEMA IF NOT EXISTS sefel_private;
CREATE TABLE sefel_private.quote_email_challenge (
 id uuid PRIMARY KEY,
 email_hash text NOT NULL CHECK (email_hash ~ '^[a-f0-9]{64}$'),
 ip_hash text NOT NULL CHECK (ip_hash ~ '^[a-f0-9]{64}$'),
 code_hash text NOT NULL CHECK (code_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT (now()+interval '10 minutes'),
 attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
 consumed_at timestamptz
);
INSERT INTO sefel_private.quote_email_challenge(
 id,email_hash,ip_hash,code_hash,attempts,created_at
) VALUES (
 '96000000-0000-4000-8000-000000000001',
 repeat('a',64),repeat('b',64),repeat('c',64),2,now()-interval '2 days'
);
