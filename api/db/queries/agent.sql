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
