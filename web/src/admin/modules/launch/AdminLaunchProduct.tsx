import { useState, type SubmitEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AdminPageHeader } from '../../core/AdminLayout'
import { AdminPanel, FormMessage } from '../../core/adminUi'
import { ensureConfirmed, getAdminProduct, getInterests, interestsCsvUrl, startBatch } from '../../core/adminApi'
import { takaInput } from '../../core/format'
import type { AdminProduct, InterestList } from '../../core/types'
import { useAction } from '../../core/useAction'
import { inputClass } from '../../../components/ui/Field'
import { Loaded } from '../../../components/ui/LoadState'
import { button, ghostButton } from '../../../components/ui/styles'
import { formatDateTime } from '../../../lib/dates'
import { formatTaka } from '../../../lib/money'
import { countOf } from '../../../lib/text'
import { clearApiCache, useApi } from '../../../lib/useApi'
import { activeVariants, batchLines, districtName, percentOf, type BatchRow } from './race'

// /admin/launch/:id: one coming-soon product. Who signed up (filter by
// district, download as CSV, copy the emails) and "Start a batch": the
// final prices and the pieces made, then it goes on sale in one step.
export default function AdminLaunchProduct() {
  const id = Number(useParams().id)
  const product = useApi(`admin:product:${id}`, () => getAdminProduct(id))
  return (
    <Loaded state={product}>
      {(p) => (
        <>
          <AdminPageHeader
            title={p.name}
            intro={
              <Link to="/admin/launch" className="underline underline-offset-4">
                Back to the race
              </Link>
            }
            actions={
              <Link to={`/admin/products/${p.id}`} className={button('secondary')}>
                Product page
              </Link>
            }
          />
          <div className="flex flex-col gap-8">
            <PeoplePanel product={p} />
            {p.status === 'COMING_SOON' ? (
              <BatchPanel product={p} />
            ) : (
              <FormMessage>This product is not coming soon any more, so it has no batch to start.</FormMessage>
            )}
          </div>
        </>
      )}
    </Loaded>
  )
}

function PeoplePanel({ product }: { product: AdminProduct }) {
  // null = every district; '' = people who did not give one.
  const [district, setDistrict] = useState<string | null>(null)
  const list = useApi(`admin:interests:${product.id}:${district ?? '*'}`, () => getInterests(product.id, district))
  return (
    <AdminPanel id="people-h" title="Interested people">
      <Loaded state={list}>{(data) => <People product={product} data={data} district={district} onDistrict={setDistrict} />}</Loaded>
    </AdminPanel>
  )
}

function People({
  product,
  data,
  district,
  onDistrict,
}: {
  product: AdminProduct
  data: InterestList
  district: string | null
  onDistrict: (d: string | null) => void
}) {
  const [copied, setCopied] = useState(false)
  const emails = [...new Set(data.interests.map((i) => i.email).filter(Boolean))]

  async function copyEmails() {
    try {
      await navigator.clipboard.writeText(emails.join(', '))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      window.prompt('Copy these emails', emails.join(', '))
    }
  }

  const chip = (label: string, value: string | null, n: number) => (
    <button
      key={value ?? '*'}
      type="button"
      aria-pressed={district === value}
      onClick={() => onDistrict(value)}
      className={
        'min-h-11 rounded-full border px-3 text-caption transition-colors duration-fast ' +
        (district === value ? 'border-ink-strong text-ink-strong' : 'border-line text-ink-muted hover:text-ink-strong')
      }
    >
      {label} <span className="tabular-nums">{n}</span>
    </button>
  )

  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="text-heading-3 text-ink-strong tabular-nums">
          {data.count} <span className="text-body text-ink-muted">of {data.goal} wanted</span>
        </span>
        <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-field">
          <span className="block h-full rounded-full bg-ink-strong" style={{ width: `${percentOf(data.count, data.goal)}%` }} />
        </span>
        <span className="text-caption text-ink-subtle">
          The goal is set on the <Link to={`/admin/products/${product.id}`} className="underline underline-offset-4">product page</Link>.
        </span>
      </div>

      {data.districts.length > 0 && (
        <div role="group" aria-label="Filter by district" className="flex flex-wrap gap-2">
          {chip('All', null, data.count)}
          {data.districts.map((d) => chip(districtName(d.district), d.district, d.interested))}
        </div>
      )}

      {data.interests.length === 0 ? (
        <p className="text-body text-ink-muted">Nobody has signed up yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-label text-ink-muted">
              {countOf(data.interests.length, 'person', 'people')}
              {district !== null && ` in ${districtName(district)}`}, newest first
            </span>
            <span className="flex flex-wrap gap-4">
              {emails.length > 0 && (
                <button type="button" onClick={copyEmails} className={ghostButton + ' min-h-11 px-2'}>
                  {copied ? 'Copied' : `Copy ${countOf(emails.length, 'email')}`}
                </button>
              )}
              <a
                href={interestsCsvUrl(product.id, district)}
                download
                // The file holds people's emails: the server asks for the
                // password again first (10 minutes), so check before the link.
                onClick={async (e) => {
                  e.preventDefault()
                  const href = e.currentTarget.href
                  if (await ensureConfirmed()) window.location.assign(href)
                }}
                className={ghostButton + ' inline-flex min-h-11 items-center px-2'}
              >
                Download CSV
              </a>
            </span>
          </div>
          <ul className="flex max-h-96 flex-col divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {data.interests.map((i, n) => (
              <li key={n} className="flex flex-col px-3 py-2">
                <span className="text-label font-normal text-ink wrap-anywhere">
                  {i.name || 'No name'}
                  {i.district && <span className="text-ink-subtle"> · {i.district}</span>}
                </span>
                <span className="text-caption text-ink-subtle wrap-anywhere">
                  {i.email || 'No email'} · {formatDateTime(i.at)}
                  {i.signedIn && <span className="text-ink-muted"> · Signed in</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

function BatchPanel({ product }: { product: AdminProduct }) {
  const navigate = useNavigate()
  const [rows, setRows] = useState<BatchRow[]>(() =>
    activeVariants(product.variants).map((v) => ({
      variantId: v.id,
      label: v.label,
      sku: v.sku,
      price: v.pricePaisa > 0 ? takaInput(v.pricePaisa) : '',
      pieces: '',
    })),
  )
  const [sure, setSure] = useState(false)
  const { run, busy, error } = useAction()
  const built = batchLines(rows)

  function edit(i: number, change: Partial<BatchRow>) {
    setRows((rs) => rs.map((r, n) => (n === i ? { ...r, ...change } : r)))
    setSure(false)
  }

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault()
    if ('problem' in built || !sure) return
    const done = await run(() => startBatch(product.id, built.lines))
    if (done) {
      clearApiCache()
      navigate(`/admin/products/${product.id}`)
    }
  }

  return (
    <AdminPanel id="batch-h" title="Start a batch">
      <p className="max-w-text text-body text-ink-muted">
        When enough people want it and the first batch is made: enter the final price and how many pieces you made of each
        option. The product then goes on sale, and its prices are locked like any published product.
      </p>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {rows.map((r, i) => (
          <fieldset key={r.variantId} className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_10rem_10rem] sm:items-end">
            <legend className="col-span-2 mb-2 text-label text-ink-strong sm:col-span-3">
              {r.label} <span className="text-caption text-ink-subtle">{r.sku}</span>
            </legend>
            <span className="hidden sm:block" />
            <label className="flex flex-col gap-1.5 text-caption text-ink-muted">
              Price in Taka
              <input inputMode="decimal" value={r.price} onChange={(e) => edit(i, { price: e.target.value })} className={inputClass} />
            </label>
            <label className="flex flex-col gap-1.5 text-caption text-ink-muted">
              Pieces made
              <input
                inputMode="numeric"
                value={r.pieces}
                placeholder="0"
                onChange={(e) => edit(i, { pieces: e.target.value.replace(/[^0-9]/g, '') })}
                className={inputClass}
              />
            </label>
          </fieldset>
        ))}

        {'problem' in built ? (
          <p className="text-caption text-ink-subtle">{built.problem}</p>
        ) : (
          <label className="flex min-h-11 items-start gap-3 text-body text-ink">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-1 size-4" />
            <span>
              I checked: {countOf(built.pieces, 'piece')} go on sale at{' '}
              {built.lines.map((l, n) => (
                <span key={l.variantId}>
                  {n > 0 && ', '}
                  {formatTaka(l.pricePaisa)}
                  {rows.length > 1 && ` (${rows[n].label})`}
                </span>
              ))}
              .
            </span>
          </label>
        )}
        <button type="submit" disabled={busy || 'problem' in built || !sure} className={button('primary') + ' self-start'}>
          {busy ? 'Starting…' : 'Start selling'}
        </button>
        {error && <FormMessage error>{error.message}</FormMessage>}
      </form>
    </AdminPanel>
  )
}
