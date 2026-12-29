import { useState } from 'react'
import { Link } from 'react-router'
import { AdminPageHeader } from '../../core/AdminLayout'
import { AdminPanel, FormMessage } from '../../core/adminUi'
import { Field, inputClass } from '../../../components/ui/Field'
import { Loaded } from '../../../components/ui/LoadState'
import { button, inlineLink, tapArea } from '../../../components/ui/styles'
import { getAdminProducts, getAdminSettings, saveSettings } from '../../core/adminApi'
import { settingWarning } from './settingWarnings'
import type { AdminProductRow, SettingRow } from '../../core/types'
import { useAction } from '../../core/useAction'
import { useLeaveWarning } from '../../core/useLeaveWarning'
import { formatDateTime } from '../../../lib/dates'
import { clearApiCache } from '../../../lib/apiCache'
import { useApi } from '../../../lib/useApi'
import { ChangePassword } from './ChangePassword'

type Value = number | boolean | string

// The page groups the settings; every key appears once.
const groups: { title: string; keys: string[]; note?: string }[] = [
  { title: 'Orders', keys: ['cod_confirm_hours', 'default_purchase_limit', 'return_days', 'archive_after_days', 'low_stock_threshold'] },
  { title: 'Checkout notes', keys: ['gift_note_max_chars', 'courier_note_max_chars'] },
  { title: 'Delivery', keys: ['free_delivery_enabled'], note: 'delivery' },
  { title: 'Home page', keys: ['home_hero_product_slug'] },
  { title: 'Admin login', keys: ['login_max_failures', 'login_lockout_minutes'] },
  { title: 'Customer sign-in', keys: ['customer_session_days'] },
  {
    title: 'Too many tries (per IP address)',
    keys: [
      'rate_login_tries',
      'rate_login_minutes',
      'rate_order_tries',
      'rate_order_minutes',
      'rate_track_tries',
      'rate_track_minutes',
      'rate_cancel_tries',
      'rate_cancel_minutes',
      'rate_interest_tries',
      'rate_interest_minutes',
      'rate_signin_tries',
      'rate_signin_minutes',
      'rate_report_tries',
      'rate_report_minutes',
      'rate_error_tries',
      'rate_error_minutes',
      'rate_review_tries',
      'rate_review_minutes',
    ],
  },
  { title: 'AI Advisor', keys: ['agent_enabled', 'agent_daily_runs', 'agent_brief_hour', 'agent_model', 'agent_deep_model'], note: 'advisor' },
]

// /admin/settings: every business number, with sane limits. The shop
// uses a new value on its next page load (no code change, no rebuild).
export default function AdminSettings() {
  const loaded = useApi('admin:settings', getAdminSettings)
  const products = useApi('admin:products::', () => getAdminProducts({}))
  return (
    <>
      <AdminPageHeader title="Settings" intro="The numbers the shop works with. Changes show on the website at once." />
      <div className="flex flex-col gap-8">
        <Loaded state={loaded}>{(rows) => <SettingsForm initial={rows} products={products.data?.products ?? []} />}</Loaded>
        <ChangePassword />
      </div>
    </>
  )
}

function SettingsForm({ initial, products }: { initial: SettingRow[]; products: AdminProductRow[] }) {
  const [rows, setRows] = useState(initial)
  const [values, setValues] = useState<Record<string, Value>>(() => Object.fromEntries(initial.map((r) => [r.key, r.value])))
  const [saved, setSaved] = useState(false)
  const { run, busy, error } = useAction()
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]))
  const changed = Object.fromEntries(Object.entries(values).filter(([k, v]) => byKey[k] && v !== byKey[k].value))
  const dirty = Object.keys(changed).length > 0
  useLeaveWarning(dirty)

  function set(key: string, value: Value) {
    setValues((v) => ({ ...v, [key]: value }))
    setSaved(false)
  }

  async function onSave() {
    const r = await run(() => saveSettings(changed))
    if (r) {
      clearApiCache()
      setRows(r)
      setValues(Object.fromEntries(r.map((x) => [x.key, x.value])))
      setSaved(true)
    }
  }

  const heroChoices = products.filter((p) => p.status !== 'DRAFT')
  const warning = (key: string) => settingWarning(key, byKey[key]?.value, values[key])
  const f = error?.fields ?? {}
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        {groups.map((g) => (
          <AdminPanel key={g.title} id={`set-${g.title}`} title={g.title}>
            {g.keys.map((key) => {
              const row = byKey[key]
              if (!row) return null
              const id = `s-${key}`
              const hint = (
                <>
                  {row.description}
                  {row.kind === 'int' && ` (${row.min ?? 0}–${row.max} ${row.unit ?? ''})`}
                  <span className="block">Changed {formatDateTime(row.updatedAt)}</span>
                </>
              )
              if (row.kind === 'bool') {
                return (
                  <label key={key} className="flex items-start gap-3 text-label font-normal text-ink">
                    <input type="checkbox" checked={values[key] === true} onChange={(e) => set(key, e.target.checked)} className="mt-0.5 size-5 accent-ink" />
                    <span>
                      {row.label}
                      {g.note === 'delivery' && (
                        <span className="block text-caption text-ink-subtle">
                          The amount for each zone is on the{' '}
                          <Link to="/admin/delivery" className={inlineLink + ' ' + tapArea}>
                            Delivery
                          </Link>{' '}
                          page.
                        </span>
                      )}
                      {g.note === 'advisor' && (
                        <span className="block text-caption text-ink-subtle">
                          Ask it questions on the{' '}
                          <Link to="/admin/advisor" className={inlineLink + ' ' + tapArea}>
                            AI Advisor
                          </Link>{' '}
                          page. It only reads the shop's numbers; it never changes anything.
                        </span>
                      )}
                      {f[key] && <span className="block text-caption text-danger-text">{f[key]}</span>}
                    </span>
                  </label>
                )
              }
              if (key === 'home_hero_product_slug') {
                return (
                  <Field key={key} id={id} label={row.label} error={f[key]} hint={hint}>
                    <select id={id} value={String(values[key])} onChange={(e) => set(key, e.target.value)} className={inputClass}>
                      <option value="">None</option>
                      {heroChoices.map((p) => (
                        <option key={p.slug} value={p.slug}>
                          {p.name}
                        </option>
                      ))}
                      {values[key] !== '' && !heroChoices.some((p) => p.slug === values[key]) && <option value={String(values[key])}>{String(values[key])}</option>}
                    </select>
                  </Field>
                )
              }
              if (row.kind === 'text') {
                return (
                  <Field key={key} id={id} label={row.label} error={f[key]} hint={hint}>
                    <input
                      id={id}
                      value={String(values[key])}
                      maxLength={200}
                      spellCheck={false}
                      onChange={(e) => set(key, e.target.value)}
                      aria-invalid={f[key] ? true : undefined}
                      className={inputClass}
                    />
                  </Field>
                )
              }
              return (
                <Field key={key} id={id} label={row.label} error={f[key]} hint={hint}>
                  <input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={row.min ?? 0}
                    max={row.max}
                    value={String(values[key])}
                    onChange={(e) => set(key, e.target.value === '' ? '' : Number(e.target.value))}
                    aria-invalid={f[key] ? true : undefined}
                    className={inputClass + ' sm:w-40'}
                  />
                  {/* A lower value acts at once on what is already there (orders, the archive). */}
                  {warning(key) && <FormMessage error>{warning(key)}</FormMessage>}
                </Field>
              )
            })}
          </AdminPanel>
        ))}
      </div>
      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-4 border-t border-line bg-surface px-4 py-4 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
        <button type="button" disabled={!dirty || busy} onClick={onSave} className={button('primary', 'md')}>
          {busy ? 'Saving…' : dirty ? `Save ${Object.keys(changed).length} ${Object.keys(changed).length === 1 ? 'change' : 'changes'}` : 'Save'}
        </button>
        {saved && !dirty && <FormMessage>Saved. The shop uses the new values now.</FormMessage>}
        {error && <FormMessage error>{Object.keys(f).length > 0 ? 'Nothing was saved. Fix the marked values.' : error.message}</FormMessage>}
      </div>
    </div>
  )
}
