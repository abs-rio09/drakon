import { useState } from 'react'
import { ghostButton } from '../../components/ui/styles'
import { countOf } from '../../lib/text'

// "Copy 12 emails": puts the addresses in the clipboard, ready for the BCC
// line of one email. Each address once; nothing is shown when there is none.
export function CopyEmailsButton({ people }: { people: { email: string }[] }) {
  const [copied, setCopied] = useState(false)
  const emails = [...new Set(people.map((p) => p.email).filter(Boolean))]
  if (emails.length === 0) return null

  async function copy() {
    const text = emails.join(', ')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      window.prompt('Copy these emails', text)
    }
  }

  return (
    <button type="button" onClick={copy} className={ghostButton + ' min-h-11 px-2'}>
      {copied ? 'Copied' : `Copy ${countOf(emails.length, 'email')}`}
    </button>
  )
}
