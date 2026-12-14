import { useState } from 'react'
import { AdminPageHeader } from '../../core/AdminLayout'
import { AdminPanel, FormMessage } from '../../core/adminUi'
import { getSecurity, logoutOtherDevices } from '../../core/adminApi'
import { deviceName, loginKindText } from '../../core/securityText'
import type { SecurityInfo } from '../../core/types'
import { useAction } from '../../core/useAction'
import { Loaded } from '../../../components/ui/LoadState'
import { button } from '../../../components/ui/styles'
import { formatDateTime } from '../../../lib/dates'
import { countOf } from '../../../lib/text'
import { useApi } from '../../../lib/useApi'
import { TwoStep } from './TwoStep'

// /admin/security (admin plan A5): the browsers logged in to the admin,
// "log out other devices", and every login try of the last 90 days.
// A6 added 2-step login (TwoStep.tsx) at the top.
// There is exactly one admin, so anything here that is not you is someone
// trying to get in.
export default function AdminSecurity() {
  const state = useApi('admin:security', getSecurity)
  const [fresh, setFresh] = useState<SecurityInfo | null>(null)
  return (
    <>
      <AdminPageHeader
        title="Security"
        intro="Where you are logged in, and every login try. A device or a try you do not recognise: log out the other devices and change your password in Settings."
      />
      <div className="flex flex-col gap-8">
        <TwoStep
          onSessionsChanged={() => {
            setFresh(null)
            state.refresh()
          }}
        />
        <Loaded state={state}>{(data) => <Body data={fresh ?? data} onChange={setFresh} />}</Loaded>
      </div>
    </>
  )
}

function Body({ data, onChange }: { data: SecurityInfo; onChange: (d: SecurityInfo) => void }) {
  const { run, busy, error } = useAction()
  const others = data.sessions.filter((s) => !s.current).length

  async function logoutOthers() {
    const next = await run(logoutOtherDevices)
    if (next) onChange(next)
  }

  return (
    <div className="flex flex-col gap-8">
      <AdminPanel id="sessions-h" title="Logged in now" aside={countOf(data.sessions.length, 'device')}>
        <ul className="flex flex-col divide-y divide-line">
          {data.sessions.map((s) => (
            <li key={s.id} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0">
              <span className="text-body text-ink-strong">
                {deviceName(s.userAgent)}
                {s.current && <span className="text-caption text-ink-subtle"> · this browser</span>}
              </span>
              <span className="text-caption text-ink-subtle wrap-anywhere">
                Logged in {formatDateTime(s.createdAt)} · last used {formatDateTime(s.lastSeenAt)}
                {s.ip && ` · ${s.ip}`}
              </span>
            </li>
          ))}
        </ul>
        {others > 0 && (
          <div className="flex flex-col gap-3">
            <button type="button" disabled={busy} onClick={logoutOthers} className={button('secondary') + ' self-start'}>
              {busy ? 'Logging out…' : `Log out the other ${others === 1 ? 'device' : `${others} devices`}`}
            </button>
            {error && <FormMessage error>{error.message}</FormMessage>}
          </div>
        )}
      </AdminPanel>

      <AdminPanel id="logins-h" title="Login history" aside="Last 90 days, newest first">
        {data.logins.length === 0 ? (
          <p className="text-body text-ink-muted">No login tries yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {data.logins.map((e, n) => {
              const k = loginKindText[e.kind]
              return (
                <li key={n} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0">
                  <span className={'text-body ' + (k.warn ? 'text-accent-text' : 'text-ink-strong')}>
                    {k.text}
                    {e.emailTried && <span className="text-ink-subtle wrap-anywhere"> ({e.emailTried})</span>}
                  </span>
                  <span className="text-caption text-ink-subtle wrap-anywhere">
                    {formatDateTime(e.at)} · {deviceName(e.userAgent)}
                    {e.ip && ` · ${e.ip}`}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </AdminPanel>
    </div>
  )
}
