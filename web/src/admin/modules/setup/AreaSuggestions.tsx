import { useState, type SubmitEvent } from 'react'
import { AdminPanel, FormMessage } from '../../core/adminUi'
import { Field, inputClass } from '../../../components/ui/Field'
import { Loaded } from '../../../components/ui/LoadState'
import { button, ghostButton } from '../../../components/ui/styles'
import { addSuggestion, getSuggestions, setSuggestionActive } from '../../core/adminApi'
import type { AdminArea, AreaSuggestion, SuggestionList } from '../../core/types'
import { useAction } from '../../core/useAction'
import { clearApiCache } from '../../../lib/apiCache'
import { useApi } from '../../../lib/useApi'

// The Area / Thana names the checkout offers, per district. They only help
// the buyer type: the order's area stays free text.
export function AreaSuggestions({ areas }: { areas: AdminArea[] }) {
  const districts = [...new Set(areas.map((a) => a.district))].sort()
  const [district, setDistrict] = useState(districts[0] ?? '')
  return (
    <AdminPanel id="suggest-h" title="Area / Thana suggestions">
      <Field id="sg-district" label="District">
        <select id="sg-district" value={district} onChange={(e) => setDistrict(e.target.value)} className={inputClass + ' sm:max-w-80'}>
          {districts.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </Field>
      {/* key: a new district starts with an empty form */}
      <DistrictList key={district} district={district} areas={areas.filter((a) => a.district === district)} />
    </AdminPanel>
  )
}

function DistrictList({ district, areas }: { district: string; areas: AdminArea[] }) {
  const loaded = useApi(`admin:suggestions:${district}`, () => getSuggestions(district))
  const [fresh, setFresh] = useState<SuggestionList | null>(null)
  const changed = (list: SuggestionList) => {
    clearApiCache() // the checkout's list changed too
    setFresh(list)
  }
  return (
    <Loaded state={loaded}>
      {(data) => {
        const list = fresh ?? data
        return (
          <div className="flex flex-col gap-5">
            <AddName district={district} areas={areas} onChange={changed} />
            {list.suggestions.length === 0 ? (
              <p className="text-body text-ink-muted">No names for this district yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {list.suggestions.map((s) => (
                  <Row key={s.id} row={s} onChange={changed} />
                ))}
              </ul>
            )}
          </div>
        )
      }}
    </Loaded>
  )
}

function Row({ row, onChange }: { row: AreaSuggestion; onChange: (list: SuggestionList) => void }) {
  const { run, busy, error } = useAction()
  async function toggle() {
    const list = await run(() => setSuggestionActive(row.id, !row.isActive))
    if (list) onChange(list)
  }
  return (
    <li className="flex flex-col gap-1 py-1">
      <div className="flex items-center justify-between gap-4">
        <span className="flex min-w-0 flex-col">
          <span className={'text-body ' + (row.isActive ? 'text-ink-strong' : 'text-ink-subtle')}>
            {row.name}
            {!row.isActive && <span className="ml-2 text-caption">(turned off)</span>}
          </span>
          {row.cityAreaLabel && <span className="text-caption text-ink-subtle">{row.cityAreaLabel}</span>}
        </span>
        <button type="button" disabled={busy} onClick={toggle} aria-label={`${row.isActive ? 'Turn off' : 'Turn on'} ${row.name}`} className={ghostButton + ' min-h-11 shrink-0'}>
          {row.isActive ? 'Turn off' : 'Turn on'}
        </button>
      </div>
      {error && <FormMessage error>{error.message}</FormMessage>}
    </li>
  )
}

function AddName({ district, areas, onChange }: { district: string; areas: AdminArea[]; onChange: (list: SuggestionList) => void }) {
  const [name, setName] = useState('')
  const [areaId, setAreaId] = useState('')
  const { run, busy, error } = useAction()

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault()
    const list = await run(() => addSuggestion({ district, cityAreaId: areaId === '' ? null : Number(areaId), name }))
    if (list) {
      setName('')
      onChange(list)
    }
  }

  return (
    <form onSubmit={onSubmit} aria-label={`Add a name in ${district}`} className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <Field id="sg-name" label="New name" error={error?.fields?.name}>
        <input id="sg-name" type="text" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </Field>
      {areas.length > 1 && (
        <Field id="sg-area" label="For">
          <select id="sg-area" value={areaId} onChange={(e) => setAreaId(e.target.value)} className={inputClass}>
            <option value="">The whole district</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="flex flex-col gap-2">
        <span aria-hidden="true" className="hidden text-label sm:block">
          &nbsp;
        </span>
        <button type="submit" disabled={busy} className={button('secondary', 'md')}>
          {busy ? 'Adding…' : 'Add'}
        </button>
      </div>
      {error && !error.fields?.name && <FormMessage error>{error.message}</FormMessage>}
    </form>
  )
}
