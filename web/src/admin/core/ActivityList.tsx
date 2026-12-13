import { useState } from 'react'
import { FormMessage } from './adminUi'
import { getActivity, type ActivityFilter } from './adminApi'
import type { ActivityEntry, ActivityPage } from './types'
import { useAction } from './useAction'
import { Loaded } from '../../components/ui/LoadState'
import { secondaryButton } from '../../components/ui/styles'
import { formatDateTime } from '../../lib/dates'
import { useApi } from '../../lib/useApi'
import { actionName, changeLines, groupByRequest, rowTitle } from './activityText'

// The audit log as a list of admin actions, newest first, 50 rows at a
// time with "Show older". Used by the Activity page and by the History
// panels on a product and an order. A product or order page passes the
// thing it shows as `watch`: when it changes (a save), the list loads again.
export function ActivityList({ filter, empty, watch }: { filter: Omit<ActivityFilter, 'before'>; empty: string; watch?: unknown }) {
  const key = `admin:activity:${filter.product ?? ''}:${filter.order ?? ''}:${filter.table ?? ''}:${watch === undefined ? '' : hash(JSON.stringify(watch))}`
  const first = useApi(key, () => getActivity(filter))
  return <Loaded state={first}>{(page) => <Pages key={key} filter={filter} first={page} empty={empty} />}</Loaded>
}

function Pages({ filter, first, empty }: { filter: Omit<ActivityFilter, 'before'>; first: ActivityPage; empty: string }) {
  const [older, setOlder] = useState<ActivityEntry[]>([])
  const [next, setNext] = useState(first.nextBefore)
  const { run, busy, error } = useAction()
  const entries = [...first.entries, ...older]

  async function showOlder() {
    const page = await run(() => getActivity({ ...filter, before: next }))
    if (page) {
      setOlder((o) => [...o, ...page.entries])
      setNext(page.nextBefore)
    }
  }

  if (entries.length === 0) return <p className="text-body text-ink-muted">{empty}</p>
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-3">
        {groupByRequest(entries).map((g) => (
          <li key={g.requestId + g.entries[0].id} className="flex flex-col gap-2 rounded-xl border border-line p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <span className="text-label text-ink-strong">{actionName(g.action)}</span>
              <time dateTime={g.at} className="text-caption text-ink-subtle tabular-nums">
                {formatDateTime(g.at)}
              </time>
            </div>
            <ul className="flex flex-col gap-2">
              {g.entries.map((e) => (
                <li key={e.id} className="flex flex-col gap-1">
                  <span className="text-caption text-ink-muted wrap-anywhere">{rowTitle(e)}</span>
                  {changeLines(e).map((l, i) => (
                    <span key={i} className="text-caption text-ink wrap-anywhere">
                      <span className="text-ink-subtle">{l.field}: </span>
                      {l.from !== undefined && <span className={l.to !== undefined ? 'text-ink-subtle line-through' : ''}>{l.from}</span>}
                      {l.from !== undefined && l.to !== undefined && <span aria-label="changed to"> → </span>}
                      {l.to !== undefined && <span>{l.to}</span>}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {error && <FormMessage error>{error.message}</FormMessage>}
      {next > 0 && (
        <button type="button" onClick={showOlder} disabled={busy} className={secondaryButton + ' self-start'}>
          {busy ? 'Loading…' : 'Show older'}
        </button>
      )}
    </div>
  )
}

// A short number for a long text (djb2), to put a version into a cache key.
function hash(text: string): number {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return h >>> 0
}
