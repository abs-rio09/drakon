import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { AdminPageHeader } from '../../core/AdminLayout'
import { AdminPanel } from '../../core/adminUi'
import { askAgent, getAgent, getAgentChat } from '../../core/adminApi'
import type { AgentRun, AgentStatus } from '../../core/types'
import { AlertIcon, SparkIcon } from '../../../components/icons'
import { ChipButton } from '../../../components/ui/Chip'
import { textareaClass } from '../../../components/ui/Field'
import { Loaded } from '../../../components/ui/LoadState'
import { button, ghostButton, inlineLink, tapArea } from '../../../components/ui/styles'
import { ApiError } from '../../../lib/api'
import { formatDateTime } from '../../../lib/dates'
import { useApi } from '../../../lib/useApi'
import { blockedReason, isChatId, newChatId, runFootnote, starterQuestions, usageLine } from './advisorText'

// /admin/advisor: ask the AI Advisor about the shop (plan B2/B3). The server
// sends the model a summary of this week (visits, sign-ups, orders,
// problems) and lets it look up more; the model only reads. Each chat has
// an id in the address (?chat=...), so a chat can be opened again later.

export default function AdminAdvisor() {
  const status = useApi('admin:agent', getAgent)
  const [params, setParams] = useSearchParams()
  const fromUrl = params.get('chat')
  const [draftId, setDraftId] = useState(newChatId)
  const chatId = isChatId(fromUrl) ? fromUrl : draftId

  function startNewChat() {
    setDraftId(newChatId())
    setParams({})
  }

  return (
    <>
      <AdminPageHeader
        title="AI Advisor"
        intro="Ask about your shop. It reads this week's visits, sign-ups, orders and problems, then tells you what it sees and what to do next. It only reads: it never changes anything."
        actions={
          <button type="button" onClick={startNewChat} className={button('secondary')}>
            New chat
          </button>
        }
      />
      <Loaded state={status}>
        {(s) => (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
            <Chat
              key={chatId}
              chatId={chatId}
              existing={isChatId(fromUrl)}
              status={s}
              onAsked={() => {
                if (!isChatId(fromUrl)) setParams({ chat: chatId }, { replace: true })
                status.refresh()
              }}
            />
            <EarlierChats s={s} current={chatId} />
          </div>
        )}
      </Loaded>
    </>
  )
}

function Chat({ chatId, existing, status, onAsked }: { chatId: string; existing: boolean; status: AgentStatus; onAsked: () => void }) {
  const [runs, setRuns] = useState<AgentRun[]>([])
  const [loading, setLoading] = useState(existing)
  const [loadError, setLoadError] = useState('')
  const [question, setQuestion] = useState('')
  const [deep, setDeep] = useState(false)
  const [asking, setAsking] = useState('') // the question on its way
  const [error, setError] = useState('')
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (!existing) return
    let live = true
    getAgentChat(chatId)
      .then((r) => live && setRuns(r))
      .catch((err) => live && setLoadError(err instanceof ApiError ? err.message : 'Could not load this chat.'))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [chatId, existing])

  useEffect(() => {
    formRef.current?.scrollIntoView({ block: 'nearest' })
  }, [runs.length, asking])

  const blocked = blockedReason(status)

  async function ask(text: string) {
    const q = text.trim()
    if (!q || asking) return
    setAsking(q)
    setError('')
    try {
      const run = await askAgent(chatId, q, deep)
      setRuns((r) => [...r, run])
      setQuestion('')
      onAsked()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setAsking('')
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void ask(question)
  }

  return (
    <section aria-label="Chat" className="flex min-w-0 flex-col gap-6">
      {loading && <p className="text-body text-ink-muted">Loading the chat…</p>}
      {loadError && <Problem text={loadError} />}

      {!loading && runs.length === 0 && !asking && (
        <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface-raised p-5 sm:p-6">
          <p className="flex items-center gap-2 text-title text-ink-strong">
            <SparkIcon size={20} />
            Ask anything about DRAKON
          </p>
          <p className="text-body text-ink-muted">Or start with one of these:</p>
          <ul className="flex flex-wrap gap-2">
            {starterQuestions.map((q) => (
              <li key={q} className="max-w-full">
                <ChipButton sentence pressed={false} onClick={() => setQuestion(q)}>
                  {q}
                </ChipButton>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(runs.length > 0 || asking) && (
        <ol className="flex flex-col gap-6">
          {runs.map((r) => (
            <li key={r.id} className="flex flex-col gap-3">
              <Question text={r.question} />
              <Answer run={r} />
            </li>
          ))}
          {asking && (
            <li className="flex flex-col gap-3">
              <Question text={asking} />
              <p role="status" className="rounded-2xl border border-line bg-surface-raised p-5 text-body text-ink-muted">
                Thinking… the free model can take up to a minute. You can leave this page; the answer is saved in this chat.
              </p>
            </li>
          )}
        </ol>
      )}

      <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-raised p-5 sm:p-6">
        <label htmlFor="advisor-q" className="text-label text-ink">
          Your question
        </label>
        <textarea
          id="advisor-q"
          rows={3}
          maxLength={2000}
          value={question}
          disabled={blocked !== '' || asking !== ''}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            // Ctrl+Enter (or Cmd+Enter) sends; Enter alone makes a new line.
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              void ask(question)
            }
          }}
          placeholder="For example: why did sign-ups drop this week?"
          className={textareaClass + ' wrap-anywhere'}
        />
        <label className="flex items-start gap-3 text-label font-normal text-ink">
          <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} className="mt-0.5 size-5 accent-ink" />
          <span>
            Think deeper
            <span className="block text-caption text-ink-subtle">A bigger model: better for planning, slower, and it uses more of the free daily allowance.</span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={blocked !== '' || asking !== '' || question.trim() === ''} className={button('primary', 'md')}>
            {asking ? 'Thinking…' : 'Ask'}
          </button>
          <span className="text-caption text-ink-subtle">{usageLine(status)}</span>
        </div>
        {blocked && <Problem text={blocked} />}
        {error && <Problem text={error} />}
      </form>
    </section>
  )
}

function Question({ text }: { text: string }) {
  return (
    <p className="self-end rounded-2xl border border-line-strong px-4 py-3 text-body whitespace-pre-line text-ink-strong wrap-anywhere sm:max-w-[85%]">
      {text}
    </p>
  )
}

function Answer({ run }: { run: AgentRun }) {
  if (run.status !== 'OK') {
    return <Problem text={run.error || 'The Advisor could not answer. Please try again.'} />
  }
  const foot = runFootnote(run)
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface-raised p-5">
      <p className="text-body whitespace-pre-line text-ink wrap-anywhere">{run.answer}</p>
      <p className="text-caption text-ink-subtle">
        {formatDateTime(run.createdAt)}
        {foot && ` · ${foot}`}
      </p>
    </div>
  )
}

function Problem({ text }: { text: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-label font-normal text-danger-text">
      <AlertIcon size={16} className="mt-0.5 shrink-0" />
      {text}
    </p>
  )
}

function EarlierChats({ s, current }: { s: AgentStatus; current: string }) {
  return (
    <AdminPanel id="chats-h" title="Earlier chats">
      {s.chats.length === 0 ? (
        <p className="text-body text-ink-muted">Your chats show here.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {s.chats.map((c) => (
            <li key={c.conversationId} className="flex flex-col gap-1">
              <Link
                to={`/admin/advisor?chat=${encodeURIComponent(c.conversationId)}`}
                aria-current={c.conversationId === current ? 'page' : undefined}
                className={inlineLink + ' ' + tapArea + ' line-clamp-2 text-label wrap-anywhere'}
              >
                {c.question}
              </Link>
              <span className="text-caption text-ink-subtle">{formatDateTime(c.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-caption text-ink-subtle">
        Change the models or the daily limit in{' '}
        <Link to="/admin/settings" className={ghostButton}>
          Setup &gt; Settings
        </Link>
        .
      </p>
    </AdminPanel>
  )
}
