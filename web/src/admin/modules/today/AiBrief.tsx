import { useState } from 'react'
import { Link } from 'react-router'
import { AdminPanel } from '../../core/adminUi'
import { decideSuggestion, getBrief, writeBrief } from '../../core/adminApi'
import type { AgentSuggestion, BriefState, SuggestionStatus } from '../../core/types'
import { AlertIcon, SparkIcon } from '../../../components/icons'
import { Loaded } from '../../../components/ui/LoadState'
import { button, ghostButton, inlineLink, tapArea } from '../../../components/ui/styles'
import { ApiError } from '../../../lib/api'
import { formatDateTime } from '../../../lib/dates'
import { useApi } from '../../../lib/useApi'
import { noBriefText, splitSuggestions } from './briefText'

// The AI Advisor's daily brief on Today (plan B4). The sweep writes it once
// a day; its "What to do next" lines are suggestions to mark Done or Ignore.
export function AiBrief() {
  const state = useApi('admin:agent:brief', getBrief)
  return <Loaded state={state}>{(data) => <BriefPanel initial={data} onChanged={() => state.refresh()} />}</Loaded>
}

function BriefPanel({ initial, onChanged }: { initial: BriefState; onChanged: () => void }) {
  const [data, setData] = useState(initial)
  const [writing, setWriting] = useState(false)
  const [error, setError] = useState('')
  const [seen, setSeen] = useState(initial)
  if (seen !== initial) {
    // A quiet refresh brought newer data.
    setSeen(initial)
    setData(initial)
  }

  async function writeNow() {
    setWriting(true)
    setError('')
    try {
      const next = await writeBrief()
      setData(next)
      if (next.status && next.status !== 'OK') setError(next.error || 'The brief could not be written. Please try again later.')
      onChanged()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setWriting(false)
    }
  }

  const { today, older } = splitSuggestions(data.suggestions, data.brief?.id)
  const brief = data.brief
  return (
    <AdminPanel id="brief-h" title="AI brief" aside={brief ? formatDateTime(brief.createdAt) : undefined}>
      {brief ? (
        <>
          <p className="text-body whitespace-pre-line text-ink wrap-anywhere">{brief.answer}</p>
          <Link to={`/admin/advisor?chat=${encodeURIComponent(brief.conversationId)}`} className={inlineLink + ' ' + tapArea + ' self-start text-label'}>
            Ask about this brief
          </Link>
        </>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="flex items-start gap-2 text-body text-ink-muted">
            <SparkIcon size={20} className="mt-0.5 shrink-0" />
            {writing ? 'Writing today’s brief… the free model can take up to a minute.' : noBriefText(data.briefHour, data.blocked)}
          </p>
          {!data.blocked && (
            <button type="button" disabled={writing} onClick={writeNow} className={button('secondary') + ' self-start'}>
              {writing ? 'Writing…' : 'Write it now'}
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-2 text-label font-normal text-danger-text">
          <AlertIcon size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
      {today.length > 0 && <Suggestions title="Suggested today" list={today} onChanged={onChanged} />}
      {older.length > 0 && <Suggestions title="Still open from earlier" list={older} onChanged={onChanged} />}
    </AdminPanel>
  )
}

function Suggestions({ title, list, onChanged }: { title: string; list: AgentSuggestion[]; onChanged: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-label text-ink-muted">{title}</h3>
      <ul className="flex flex-col divide-y divide-line">
        {list.map((s) => (
          <SuggestionRow key={s.id} s={s} onChanged={onChanged} />
        ))}
      </ul>
    </div>
  )
}

function SuggestionRow({ s, onChanged }: { s: AgentSuggestion; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<SuggestionStatus | null>(null)
  const [error, setError] = useState('')

  async function decide(status: SuggestionStatus) {
    setBusy(true)
    setError('')
    try {
      await decideSuggestion(s.id, status)
      setDone(status === 'NEW' ? null : status)
      if (status === 'NEW') onChanged()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex flex-col gap-2 py-3">
      <p className={'text-body wrap-anywhere ' + (done ? 'text-ink-subtle line-through' : 'text-ink-strong')}>{s.text}</p>
      <div className="flex flex-wrap items-center gap-4">
        {done ? (
          <>
            <span className="text-caption text-ink-subtle">{done === 'DONE' ? 'Marked done' : 'Ignored'}</span>
            <button type="button" disabled={busy} onClick={() => decide('NEW')} className={ghostButton + ' min-h-11 min-w-11 px-2'}>
              Undo
            </button>
          </>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => decide('DONE')} className={button('secondary')}>
              Done
            </button>
            <button type="button" disabled={busy} onClick={() => decide('IGNORED')} className={ghostButton + ' min-h-11 min-w-11 px-2'}>
              Ignore
            </button>
          </>
        )}
      </div>
      {error && <p role="alert" className="text-label font-normal text-danger-text">{error}</p>}
    </li>
  )
}
