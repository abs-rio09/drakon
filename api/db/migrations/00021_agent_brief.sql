-- The AI Advisor's daily brief (plan B4).
--
-- Once a Bangladesh day, after agent_brief_hour, the background sweep asks
-- the Advisor for a short brief (an agent_runs row with kind = 'brief').
-- Its "What to do next" lines become agent_suggestions that the owner marks
-- Done or Ignore on the Today page. The next brief is told which ones were
-- done or ignored, so it does not repeat them.
--
-- Never edit this file after it has been applied.

-- +goose Up
CREATE TABLE agent_suggestions (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id     BIGINT      NOT NULL REFERENCES agent_runs (id),
    position   SMALLINT    NOT NULL CHECK (position BETWEEN 1 AND 5),
    text       TEXT        NOT NULL CHECK (char_length(text) BETWEEN 1 AND 600),
    status     TEXT        NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'DONE', 'IGNORED')),
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (run_id, position)
);

CREATE INDEX agent_suggestions_open_idx ON agent_suggestions (created_at DESC) WHERE status = 'NEW';

-- The owner's Done / Ignore go into the audit log like every admin change
-- (the sweep's inserts have no admin, so the trigger skips them).
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON agent_suggestions FOR EACH ROW EXECUTE FUNCTION admin_audit_write();

INSERT INTO settings (key, value, description) VALUES
    ('agent_brief_hour', '8', 'Hour of the Bangladesh day after which the AI Advisor writes the daily brief');

-- +goose Down
DELETE FROM settings WHERE key = 'agent_brief_hour';
DROP TABLE agent_suggestions;
