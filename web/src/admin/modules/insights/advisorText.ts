// Words and small rules for the AI Advisor page. No React here, so
// advisorText.test.ts can check it with node --test.
import type { AgentRun, AgentStatus } from '../../core/types'
import { countOf } from '../../../lib/text.ts'

// A new chat gets a random id in the browser; the server keeps the questions
// of one chat together under it (agent_runs.conversation_id, 8–64 chars).
export function newChatId(): string {
  return crypto.randomUUID()
}

export function isChatId(id: string | null): id is string {
  return id !== null && /^[A-Za-z0-9-]{8,64}$/.test(id)
}

// Questions to start with, shown on an empty chat.
export const starterQuestions = [
  'How is DRAKON doing this week? What should I do first?',
  'Which coming-soon product should I make first, and why?',
  'What problems are customers facing on the site?',
  'Where do my visitors come from, and how can I get more?',
]

// Why the Advisor cannot answer now, or '' when it can.
export function blockedReason(s: AgentStatus): string {
  if (!s.configured) return 'The AI Advisor is not set up yet. Add the AI_API_TOKEN key on Render (see docs/deploy.md), then reload this page.'
  if (!s.enabled) return 'The AI Advisor is turned off. Turn it on in Setup > Settings (AI Advisor).'
  if (s.usedToday >= s.dailyLimit) {
    const used = s.dailyLimit === 1 ? 'question is' : `${countOf(s.dailyLimit, 'question')} are`
    return `Today's ${used} used up. The Advisor is back tomorrow, or raise the number in Setup > Settings.`
  }
  return ''
}

export function usageLine(s: AgentStatus): string {
  return `${s.usedToday} of ${countOf(s.dailyLimit, 'question')} used today`
}

const toolWords: Record<string, string> = {
  get_visits: 'visits',
  get_sales: 'sales',
  get_problems: 'problems',
  get_low_stock: 'stock',
  get_shop_rules: 'shop rules',
}

// "Looked at sales and visits · 12 s" under an answer.
export function runFootnote(run: Pick<AgentRun, 'toolsUsed' | 'ms' | 'deep'>): string {
  const names = [...new Set(run.toolsUsed.map((t) => toolWords[t] ?? t))]
  const parts: string[] = []
  if (run.deep) parts.push('Thought deeper')
  if (names.length > 0) {
    const list = names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]
    parts.push('Looked at ' + list)
  }
  if (run.ms > 0) parts.push(`${Math.max(1, Math.round(run.ms / 1000))} s`)
  return parts.join(' · ')
}
