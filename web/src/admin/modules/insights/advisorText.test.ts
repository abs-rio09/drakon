import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AgentStatus } from '../../core/types'
import { blockedReason, isChatId, newChatId, runFootnote, usageLine } from './advisorText.ts'

const status: AgentStatus = {
  configured: true,
  enabled: true,
  model: 'm',
  deepModel: 'd',
  usedToday: 3,
  dailyLimit: 20,
  tokensToday: 0,
  chats: [],
}

test('a new chat id is one the server takes', () => {
  assert.ok(isChatId(newChatId()))
  assert.equal(isChatId('short'), false)
  assert.equal(isChatId('../../etc/passwd'), false)
  assert.equal(isChatId(null), false)
})

test('blockedReason', () => {
  assert.equal(blockedReason(status), '')
  assert.match(blockedReason({ ...status, configured: false }), /not set up/)
  assert.match(blockedReason({ ...status, enabled: false }), /turned off/)
  assert.match(blockedReason({ ...status, usedToday: 20 }), /20 questions are used up/)
  assert.match(blockedReason({ ...status, usedToday: 1, dailyLimit: 1 }), /Today's question is used up/)
})

test('usageLine', () => {
  assert.equal(usageLine(status), '3 of 20 questions used today')
  assert.equal(usageLine({ ...status, usedToday: 0, dailyLimit: 1 }), '0 of 1 question used today')
})

test('runFootnote', () => {
  assert.equal(runFootnote({ toolsUsed: [], ms: 0, deep: false }), '')
  assert.equal(runFootnote({ toolsUsed: ['get_sales'], ms: 12_400, deep: false }), 'Looked at sales · 12 s')
  assert.equal(
    runFootnote({ toolsUsed: ['get_sales', 'get_visits', 'get_sales', 'get_problems'], ms: 300, deep: true }),
    'Thought deeper · Looked at sales, visits and problems · 1 s',
  )
})
