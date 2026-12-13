-- The AI Advisor (plan B2): every question the owner asks it, and every
-- daily brief, with the answer, the tools it used and how many tokens it
-- took. It is the Advisor's memory of a conversation and the owner's record
-- of what it said. The Advisor only reads shop data; this is the one table
-- it writes.
--
-- conversation_id  a random id the admin page makes; questions with the same
--                  id are one chat, so a follow-up question has context
-- kind             'chat' (asked on the Advisor page) or 'brief' (daily, B4)
-- deep             true = "Think deeper" (the bigger model)
-- status           OK, FAILED (provider or tool error), LIMIT (the free
--                  allowance or the daily limit was used up)
--
-- Settings: agent_enabled (off until the owner turns it on), the two model
-- names, and agent_daily_runs (questions per Bangladesh day, so the free
-- allowance lasts). The provider URL and token are Render env vars
-- (AI_API_TOKEN, AI_ACCOUNT_ID or AI_API_URL), never in the database.
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
CREATE TABLE agent_runs (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    conversation_id   TEXT        NOT NULL CHECK (char_length(conversation_id) BETWEEN 8 AND 64),
    kind              TEXT        NOT NULL CHECK (kind IN ('chat', 'brief')),
    deep              BOOLEAN     NOT NULL DEFAULT false,
    model             TEXT        NOT NULL CHECK (char_length(model) <= 100),
    question          TEXT        NOT NULL CHECK (char_length(question) BETWEEN 1 AND 2000),
    answer            TEXT        NOT NULL DEFAULT '' CHECK (char_length(answer) <= 20000),
    tools_used        TEXT[]      NOT NULL DEFAULT '{}',
    status            TEXT        NOT NULL CHECK (status IN ('OK', 'FAILED', 'LIMIT')),
    error             TEXT        NOT NULL DEFAULT '' CHECK (char_length(error) <= 500),
    prompt_tokens     INTEGER     NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
    completion_tokens INTEGER     NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
    ms                INTEGER     NOT NULL DEFAULT 0 CHECK (ms >= 0),
    admin_id          BIGINT      REFERENCES admins (id),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX agent_runs_conversation_idx ON agent_runs (conversation_id, created_at);
CREATE INDEX agent_runs_created_idx ON agent_runs (created_at DESC);

INSERT INTO settings (key, value, description) VALUES
    ('agent_enabled',    'false',                          'The AI Advisor answers questions (off = it does nothing and costs nothing)'),
    ('agent_model',      '"@cf/zai-org/glm-4.7-flash"',    'Model for everyday Advisor answers'),
    ('agent_deep_model', '"@cf/openai/gpt-oss-120b"',      'Model for "Think deeper" (slower, uses more of the free allowance)'),
    ('agent_daily_runs', '20',                             'Advisor questions per Bangladesh day, so the free AI allowance lasts');

-- +goose Down
DELETE FROM settings WHERE key IN ('agent_enabled', 'agent_model', 'agent_deep_model', 'agent_daily_runs');
DROP TABLE agent_runs;
