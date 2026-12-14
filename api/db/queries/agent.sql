-- The AI Advisor's runs (migration 00020).

-- name: InsertAgentRun :one
INSERT INTO agent_runs (conversation_id, kind, deep, model, question, answer, tools_used, status, error,
                        prompt_tokens, completion_tokens, ms, admin_id, created_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
RETURNING id, created_at;

-- name: CountAgentRunsSince :one
-- Runs that reached the model (LIMIT rows cost nothing and do not count).
SELECT count(*)::int FROM agent_runs WHERE created_at >= $1 AND status <> 'LIMIT';

-- name: ListConversationRuns :many
-- One chat, oldest first, for the follow-up context and the page.
SELECT id, conversation_id, kind, deep, model, question, answer, tools_used, status, error,
       prompt_tokens, completion_tokens, ms, created_at
FROM agent_runs
WHERE conversation_id = $1
ORDER BY created_at, id
LIMIT 50;

-- name: ListRecentAgentRuns :many
-- Earlier chats, newest first: each by its first question.
SELECT f.conversation_id, f.question, f.kind, f.created_at
FROM (
    SELECT DISTINCT ON (conversation_id) conversation_id, question, kind, created_at
    FROM agent_runs
    ORDER BY conversation_id, created_at
) f
ORDER BY f.created_at DESC
LIMIT 30;

-- name: AgentTokensSince :one
SELECT COALESCE(sum(prompt_tokens), 0)::bigint AS prompt_tokens,
       COALESCE(sum(completion_tokens), 0)::bigint AS completion_tokens,
       count(*)::int AS runs
FROM agent_runs
WHERE created_at >= $1;

-- ---- Daily brief (migration 00021) ----

-- name: LatestBriefSince :one
-- The newest brief that came back OK since a time (start of today).
SELECT id, conversation_id, kind, deep, model, question, answer, tools_used, status, error,
       prompt_tokens, completion_tokens, ms, created_at
FROM agent_runs
WHERE kind = 'brief' AND status = 'OK' AND created_at >= $1
ORDER BY created_at DESC, id DESC
LIMIT 1;

-- name: CountBriefTriesSince :one
SELECT count(*)::int FROM agent_runs WHERE kind = 'brief' AND created_at >= $1;

-- name: InsertAgentSuggestion :exec
INSERT INTO agent_suggestions (run_id, position, text, action, created_at) VALUES ($1, $2, $3, $4, $5);

-- name: ListOpenSuggestions :many
-- Suggestions not answered yet, newest first (the Today page).
SELECT id, run_id, position, text, status, decided_at, created_at, action, action_ran_at
FROM agent_suggestions
WHERE status = 'NEW'
ORDER BY created_at DESC, position
LIMIT 20;

-- name: ListRecentlyDecidedSuggestions :many
-- What the owner did with earlier suggestions, for the next brief.
SELECT id, run_id, position, text, status, decided_at, created_at, action, action_ran_at
FROM agent_suggestions
WHERE status <> 'NEW' AND decided_at >= $1
ORDER BY decided_at DESC
LIMIT 20;

-- name: DecideSuggestion :one
UPDATE agent_suggestions
SET status = sqlc.arg(status)::text,
    decided_at = CASE WHEN sqlc.arg(status)::text = 'NEW' THEN NULL ELSE sqlc.arg(at)::timestamptz END,
    action_ran_at = CASE WHEN sqlc.arg(ran)::bool THEN sqlc.arg(at)::timestamptz ELSE action_ran_at END
WHERE id = sqlc.arg(id)
RETURNING id, run_id, position, text, status, decided_at, created_at, action, action_ran_at;
