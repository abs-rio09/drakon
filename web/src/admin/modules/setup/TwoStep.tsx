import { useState, type SubmitEvent } from 'react'
import { AdminPanel, FormMessage } from '../../core/adminUi'
import { disableTwoStep, enableTwoStep, getTwoStep, renewBackupCodes, startTwoStep } from '../../core/adminApi'
import { backupCodesFile, codeInput } from '../../core/securityText'
import type { TwoStepInfo, TwoStepSetup } from '../../core/types'
import { useAction } from '../../core/useAction'
import { Field, inputClass } from '../../../components/ui/Field'
import { Loaded } from '../../../components/ui/LoadState'
import { button } from '../../../components/ui/styles'
import { formatDateTime } from '../../../lib/dates'
import { countOf } from '../../../lib/text'
import { useApi } from '../../../lib/useApi'

// Part of /admin/security (admin plan A6): 2-step login with an
// authenticator app (Google Authenticator, Microsoft Authenticator, Aegis…).
// The server keeps the app secret encrypted with TOTP_KEY; backup codes are
// shown once and only their hashes are stored.
export function TwoStep({ onSessionsChanged }: { onSessionsChanged: () => void }) {
  const state = useApi('admin:two-step', getTwoStep)
  const [fresh, setFresh] = useState<TwoStepInfo | null>(null)
  return (
    <AdminPanel id="two-step-h" title="2-step login" aside="Password + a code from your phone">
      <Loaded state={state}>
        {(data) => (
          <Body
            data={fresh ?? data}
            onChange={(d) => {
              setFresh(d)
              onSessionsChanged()
            }}
          />
        )}
      </Loaded>
    </AdminPanel>
  )
}

type Mode = { kind: 'idle' } | { kind: 'setup'; setup: TwoStepSetup } | { kind: 'codes'; codes: string[] } | { kind: 'off' }

function Body({ data, onChange }: { data: TwoStepInfo; onChange: (d: TwoStepInfo) => void }) {
  const [mode, setMode] = useState<Mode>({ kind: 'idle' })
  const { run, busy, error, clearError } = useAction()
  const t = data.twoStep

  if (!data.available && !t.on) {
    return (
      <p className="text-body text-ink-muted">
        Not ready on this server yet: it needs the <code className="text-ink-strong">TOTP_KEY</code> setting (see docs/deploy.md). Then
        you can turn it on here.
      </p>
    )
  }

  if (mode.kind === 'codes') {
    return (
      <BackupCodes
        codes={mode.codes}
        onDone={() => {
          setMode({ kind: 'idle' })
          getTwoStep().then(onChange, () => {})
        }}
      />
    )
  }

  if (mode.kind === 'setup') {
    return (
      <Setup
        setup={mode.setup}
        onCancel={() => setMode({ kind: 'idle' })}
        onDone={(codes) => setMode({ kind: 'codes', codes })}
      />
    )
  }

  if (mode.kind === 'off') {
    return (
      <TurnOff
        onCancel={() => setMode({ kind: 'idle' })}
        onDone={(d) => {
          setMode({ kind: 'idle' })
          onChange(d)
        }}
      />
    )
  }

  async function start() {
    const setup = await run(startTwoStep)
    if (setup) setMode({ kind: 'setup', setup })
  }

  async function renew() {
    const r = await run(renewBackupCodes)
    if (r) setMode({ kind: 'codes', codes: r.backupCodes })
  }

  if (!t.on) {
    return (
      <div className="flex flex-col gap-4">
        <p className="max-w-160 text-body text-ink-muted">
          Off. Today a stolen password is enough to get in. With 2-step login on, the admin also asks for a 6-digit code that only
          your phone can make, so a password alone opens nothing.
        </p>
        <button type="button" disabled={busy} onClick={start} className={button('secondary', 'md') + ' self-start'}>
          {busy ? 'Starting…' : 'Turn on 2-step login'}
        </button>
        {error && <FormMessage error>{error.message}</FormMessage>}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-body text-ink-strong">
        On{t.onSince && <span className="text-ink-muted"> since {formatDateTime(t.onSince)}</span>}.{' '}
        <span className={t.backupLeft <= 2 ? 'text-accent-text' : 'text-ink-muted'}>
          {t.backupLeft === 0 ? 'No backup codes left.' : `${countOf(t.backupLeft, 'backup code')} left.`}
        </span>
      </p>
      {!data.available && (
        <FormMessage error>The server has lost its TOTP_KEY setting, so codes cannot be checked. Put the same key back on Render.</FormMessage>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={busy} onClick={renew} className={button('secondary', 'md')}>
          {busy ? 'Making…' : 'New backup codes'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            clearError()
            setMode({ kind: 'off' })
          }}
          className={button('secondary', 'md')}
        >
          Turn off
        </button>
      </div>
      {error && <FormMessage error>{error.message}</FormMessage>}
    </div>
  )
}

// Step 1: scan the QR code (or type the key), step 2: type the code the app shows.
function Setup({ setup, onCancel, onDone }: { setup: TwoStepSetup; onCancel: () => void; onDone: (codes: string[]) => void }) {
  const [code, setCode] = useState('')
  const { run, busy, error } = useAction()

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault()
    const r = await run(() => enableTwoStep(code))
    if (r) onDone(r.backupCodes)
  }

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-body text-ink-muted">
        <li>Install an authenticator app on your phone: Google Authenticator, Microsoft Authenticator or Aegis.</li>
        <li>In the app, add an account and scan this QR code. On this phone? Tap “Open in the app” instead.</li>
        <li>Type the 6-digit code the app shows for DRAKON.</li>
      </ol>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {/* A white frame: QR scanners need light around the code. */}
        <img src={setup.qr} alt="QR code for your authenticator app" width={192} height={192} className="size-48 shrink-0 rounded-xl bg-white p-2" />
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-label text-ink-muted">Cannot scan? Type this key in the app</span>
          <code className="text-body text-ink-strong tracking-wider wrap-anywhere select-all">{setup.secret}</code>
          <a href={setup.uri} className="text-label text-ink-muted underline underline-offset-4 hover:text-ink-strong">
            Open in the app
          </a>
        </div>
      </div>
      <form onSubmit={onSubmit} noValidate aria-label="Turn on 2-step login" className="flex max-w-100 flex-col gap-4">
        <Field id="two-step-code" label="Code from the app" error={error?.fields?.code}>
          <input
            id="two-step-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(codeInput(e.target.value))}
            className={inputClass + ' tracking-widest tabular-nums'}
          />
        </Field>
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={busy} className={button('secondary', 'md')}>
            {busy ? 'Checking…' : 'Turn on'}
          </button>
          <button type="button" onClick={onCancel} className="min-h-11 px-2 text-label text-ink-muted hover:text-ink-strong">
            Cancel
          </button>
        </div>
        {error && !error.fields?.code && <FormMessage error>{error.message}</FormMessage>}
      </form>
    </div>
  )
}

// Shown once, right after they are made. The server keeps only hashes.
function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false)

  function download() {
    const blob = new Blob([backupCodesFile(codes, new Date())], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'drakon-backup-codes.txt'
    a.click()
    URL.revokeObjectURL(url)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'))
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-160 text-body text-ink-strong">
        Save these backup codes now. Each one logs you in once if you lose your phone. You will not see them again.
      </p>
      <ul aria-label="Backup codes" className="grid max-w-100 grid-cols-2 gap-x-6 gap-y-1 rounded-xl border border-line p-4">
        {codes.map((c) => (
          <li key={c} className="font-mono text-body text-ink-strong tabular-nums">
            {c}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={download} className={button('secondary', 'md')}>
          Download as a file
        </button>
        <button type="button" onClick={copy} className={button('secondary', 'md')}>
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" onClick={onDone} className="min-h-11 px-2 text-label text-ink-muted hover:text-ink-strong">
          I saved them
        </button>
      </div>
    </div>
  )
}

function TurnOff({ onCancel, onDone }: { onCancel: () => void; onDone: (d: TwoStepInfo) => void }) {
  const [code, setCode] = useState('')
  const { run, busy, error } = useAction()

  async function onSubmit(e: SubmitEvent) {
    e.preventDefault()
    const d = await run(() => disableTwoStep(code))
    if (d) onDone(d)
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Turn off 2-step login" className="flex max-w-100 flex-col gap-4">
      <p className="text-body text-ink-muted">To turn it off, type a code from the app (or a backup code). Your password alone will be enough again.</p>
      <Field id="two-step-off-code" label="Code" error={error?.fields?.code}>
        <input
          id="two-step-off-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          spellCheck={false}
          value={code}
          onChange={(e) => setCode(codeInput(e.target.value))}
          className={inputClass + ' tracking-widest tabular-nums'}
        />
      </Field>
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className={button('secondary', 'md')}>
          {busy ? 'Checking…' : 'Turn off 2-step login'}
        </button>
        <button type="button" onClick={onCancel} className="min-h-11 px-2 text-label text-ink-muted hover:text-ink-strong">
          Cancel
        </button>
      </div>
      {error && !error.fields?.code && <FormMessage error>{error.message}</FormMessage>}
    </form>
  )
}
