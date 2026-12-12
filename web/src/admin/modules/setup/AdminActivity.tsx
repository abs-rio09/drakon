import { useSearchParams } from 'react-router'
import { AdminPageHeader } from '../../core/AdminLayout'
import { inputClass } from '../../../components/ui/Field'
import { ActivityList } from '../../core/ActivityList'
import { activityTables, tableName } from '../../core/activityText'

// /admin/activity: every change made in the admin, who made it and the old
// and new values (the audit log, migration 00013). Nothing here can be
// edited or deleted, not even by the Owner.
export default function AdminActivity() {
  const [params, setParams] = useSearchParams()
  const table = params.get('table') ?? ''
  return (
    <>
      <AdminPageHeader
        title="Activity"
        intro="Every change made in the admin, with the old and the new value. It is kept forever and cannot be edited."
      />
      <div className="mb-6 flex flex-col gap-2 sm:max-w-xs">
        <label htmlFor="act-table" className="text-label text-ink">
          Show
        </label>
        <select
          id="act-table"
          value={table}
          onChange={(e) => setParams(e.target.value ? { table: e.target.value } : {}, { replace: true })}
          className={inputClass}
        >
          <option value="">Everything</option>
          {activityTables.map((t) => (
            <option key={t} value={t}>
              {tableName(t)}
            </option>
          ))}
        </select>
      </div>
      <ActivityList filter={{ table: table || undefined }} empty="Nothing changed yet. Changes you make in the admin show up here." />
    </>
  )
}
