import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { AdminPageHeader } from '../../core/AdminLayout'
import { AdminPanel, StatTile } from '../../core/adminUi'
import { getProblems, updateReport } from '../../core/adminApi'
import type { CustomerReport, Problems, ReportStatus } from '../../core/types'
import { useAutoRefresh } from '../../core/useAutoRefresh'
import { AlertIcon } from '../../../components/icons'
import { ChipButton } from '../../../components/ui/Chip'
import { inputClass } from '../../../components/ui/Field'
import { Loaded } from '../../../components/ui/LoadState'
import { button, ghostButton } from '../../../components/ui/styles'
import { ApiError } from '../../../lib/api'
import { formatDateTime } from '../../../lib/dates'
import { countOf } from '../../../lib/text'
import { useApi } from '../../../lib/useApi'
import { dayLabel } from './reportRange'
import { databaseWord, errorPlace, statusLabels, topicLabels } from './problemsText'

// /admin/problems: what goes wrong for customers. Crashes in browsers and
// in the API (counted per day), and the "Report a problem" messages
// (/report on the shop). The AI Advisor (plan B2) reads the same facts.

const filters: { value: ReportStatus | undefined; label: string }[] = [
  { value: undefined, label: 'Open' },
  { value: 'NEW', label: 'New' },
  { value: 'SEEN', label: 'Seen' },
  { value: 'DONE', label: 'Done' },
]

export default function AdminProblems() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('status')
  const status = raw === 'NEW' || raw === 'SEEN' || raw === 'DONE' ? raw : undefined
  const problems = useApi(`admin:problems:${status ?? 'open'}`, () => getProblems(status))
  useAutoRefresh(() => problems.refresh(), 120_000)

  return (
    <>
      <AdminPageHeader
        title="Problems"
        intro="Errors visitors hit on the site, and messages from the Report a problem page. Last 7 days."
      />
      <div className="flex flex-col gap-8">
        <Loaded state={problems}>
          {(data) => (
            <>
              <Summary p={data} />
              <ErrorList p={data} />
              <AdminPanel
                id="reports-h"
                title="Customer reports"
                aside={`${data.reportCounts.NEW} new · ${data.reportCounts.SEEN} seen · ${data.reportCounts.DONE} done`}
              >
                <ul aria-label="Show" className="flex flex-wrap gap-2">
                  {filters.map((f) => (
                    <li key={f.label}>
                      <ChipButton pressed={f.value === status} onClick={() => setParams(f.value ? { status: f.value } : {})}>
                        {f.label}
                      </ChipButton>
                    </li>
                  ))}
                </ul>
                <ReportList reports={data.reports} onChanged={() => problems.refresh()} />
              </AdminPanel>
            </>
          )}
        </Loaded>
      </div>
    </>
  )
}

function Summary({ p }: { p: Problems }) {
  const web = p.errorDays.reduce((n, d) => n + d.web, 0)
  const api = p.errorDays.reduce((n, d) => n + d.api, 0)
  const reports = Object.values(p.topicCounts).reduce((n, c) => n + c, 0)
  return (
    <section aria-label="Totals" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatTile label="New reports" value={String(p.reportCounts.NEW)} hint={`${countOf(reports, 'report')} in 7 days`} />
      <StatTile label="Browser errors" value={String(web)} hint="Times a page broke for a visitor" />
      <StatTile label="API errors" value={String(api)} hint="Times the server failed an answer" />
      <StatTile label="Database" value={`${p.health.databaseMs} ms`} hint={databaseWord(p.health.databaseMs)} />
    </section>
  )
}

function ErrorList({ p }: { p: Problems }) {
  return (
    <AdminPanel id="errors-h" title="Errors" aside="Most frequent first">
      <ol aria-label="Errors per day" className="grid grid-cols-7 gap-2">
        {p.errorDays.map((d) => (
          <li key={d.date} className="flex flex-col items-center gap-1 rounded-xl border border-line p-2 text-center">
            <span className="text-caption text-ink-subtle">{dayLabel(d.date)}</span>
            <span className="text-body text-ink-strong tabular-nums">{d.web + d.api}</span>
          </li>
        ))}
      </ol>
      {p.errors.length === 0 ? (
        <p className="text-body text-ink-muted">No errors in the last 7 days.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {p.errors.map((e) => (
            <li key={e.source + e.place + e.message} className="flex flex-col gap-1 py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <span className="text-label text-ink-muted wrap-anywhere">{errorPlace(e)}</span>
                <span className="text-caption text-ink-subtle tabular-nums">
                  {countOf(e.hits, 'time')} · last {formatDateTime(e.lastSeen)}
                </span>
              </div>
              <code className="text-label font-normal text-ink wrap-anywhere">{e.message}</code>
            </li>
          ))}
        </ul>
      )}
    </AdminPanel>
  )
}

function ReportList({ reports, onChanged }: { reports: CustomerReport[]; onChanged: () => void }) {
  if (reports.length === 0) return <p className="text-body text-ink-muted">No reports here.</p>
  return (
    <ul className="flex flex-col divide-y divide-line">
      {reports.map((r) => (
        <ReportRow key={r.id} r={r} onChanged={onChanged} />
      ))}
    </ul>
  )
}

function ReportRow({ r, onChanged }: { r: CustomerReport; onChanged: () => void }) {
  const [note, setNote] = useState(r.adminNote)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save(status: ReportStatus) {
    setSaving(true)
    setError('')
    try {
      await updateReport(r.id, status, note)
      onChanged()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const facts = [topicLabels[r.topic], statusLabels[r.status], r.device, r.page].filter(Boolean).join(' · ')
  return (
    <li className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <span className="text-label text-ink-muted wrap-anywhere">{facts}</span>
        <span className="text-caption text-ink-subtle">{formatDateTime(r.createdAt)}</span>
      </div>
      <p className="text-body whitespace-pre-line text-ink-strong wrap-anywhere">{r.message}</p>
      {r.contact && <p className="text-label font-normal text-ink wrap-anywhere">Contact: {r.contact}</p>}
      <label htmlFor={`note-${r.id}`} className="sr-only">
        Your note
      </label>
      <input
        id={`note-${r.id}`}
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Your note (only you see it)"
        className={inputClass}
      />
      <div className="flex flex-wrap items-center gap-3">
        {r.status !== 'DONE' && (
          <button type="button" disabled={saving} onClick={() => save('DONE')} className={button('secondary')}>
            Mark done
          </button>
        )}
        {r.status === 'NEW' && (
          <button type="button" disabled={saving} onClick={() => save('SEEN')} className={ghostButton + ' min-h-11 min-w-11 px-2'}>
            Mark seen
          </button>
        )}
        {r.status === 'DONE' && (
          <button type="button" disabled={saving} onClick={() => save('SEEN')} className={ghostButton + ' min-h-11 min-w-11 px-2'}>
            Open again
          </button>
        )}
        {note !== r.adminNote && (
          <button type="button" disabled={saving} onClick={() => save(r.status)} className={ghostButton + ' min-h-11 min-w-11 px-2'}>
            Save note
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 text-label font-normal text-danger-text">
          <AlertIcon size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
    </li>
  )
}
