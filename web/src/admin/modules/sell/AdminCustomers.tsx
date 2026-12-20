import { AdminPageHeader } from '../../core/AdminLayout'
import { AdminPanel, StatTile } from '../../core/adminUi'
import { getCustomers } from '../../core/adminApi'
import type { CustomerList } from '../../core/types'
import { useAutoRefresh } from '../../core/useAutoRefresh'
import { Loaded } from '../../../components/ui/LoadState'
import { formatDateTime } from '../../../lib/dates'
import { countOf } from '../../../lib/text'
import { useApi } from '../../../lib/useApi'

// /admin/customers: people who signed in with Google (customer accounts),
// newest first. Read only. Their hearts count in the Coming soon race like
// any other heart; here you see who is behind the account ones.
export default function AdminCustomers() {
  const list = useApi('admin:customers', getCustomers)
  // New sign-ups show up while the page is open (pauses when hidden).
  useAutoRefresh(() => list.refresh(), 5 * 60_000)

  return (
    <>
      <AdminPageHeader
        title="Customers"
        intro="People who signed in with Google. The phone number is asked only at checkout, so it is not here."
      />
      <Loaded state={list}>{(data) => <Customers data={data} />}</Loaded>
    </>
  )
}

function Customers({ data }: { data: CustomerList }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:max-w-2xl">
        <StatTile label="Accounts" value={String(data.total)} />
        <StatTile
          label="Signed in lately"
          value={String(data.recent)}
          hint={`In the last ${countOf(data.recentDays, 'day')}`}
        />
      </div>

      <AdminPanel id="customers-h" title={countOf(data.customers.length, 'account') + ', newest first'}>
        {data.customers.length === 0 ? (
          <p className="text-body text-ink-muted">
            Nobody has signed in yet. The person icon at the top of the shop opens Sign in with Google.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {data.customers.map((c) => (
              <li key={c.email} className="flex flex-col gap-1 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-body font-medium text-ink-strong wrap-anywhere">{c.name || 'No name'}</span>
                  <span className="text-label text-ink-muted tabular-nums">
                    {c.hearts === 0 ? 'No hearts' : countOf(c.hearts, 'heart')}
                  </span>
                </div>
                <span className="text-label font-normal text-ink wrap-anywhere">{c.email}</span>
                <span className="text-caption text-ink-subtle">
                  Joined {formatDateTime(c.createdAt)}
                  {c.lastSigninAt && ` · last sign-in ${formatDateTime(c.lastSigninAt)}`}
                  {c.closed && ' · Account closed'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </AdminPanel>
    </div>
  )
}
