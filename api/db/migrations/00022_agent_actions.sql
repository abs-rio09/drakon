-- One-tap actions for the AI Advisor's suggestions (plan B5).
--
-- While writing the daily brief, the Advisor may attach an action to one of
-- its numbered steps (set a coming-soon goal, mark a customer report done,
-- change a shop setting, open an admin page). The server checks each one and
-- stores it as the exact admin request to send ("action"). The owner taps it
-- on the Today page, confirms, and the web sends that request through the
-- normal admin route: the same checks, password step and audit log as doing
-- it by hand. Nothing runs by itself.
--
-- Never edit this file after it has been applied.

-- +goose Up
ALTER TABLE agent_suggestions
    ADD COLUMN action        JSONB,       -- {"kind","label","method","path","body"}; NULL = advice only
    ADD COLUMN action_ran_at TIMESTAMPTZ; -- when the owner ran it

-- +goose Down
ALTER TABLE agent_suggestions DROP COLUMN action_ran_at, DROP COLUMN action;
