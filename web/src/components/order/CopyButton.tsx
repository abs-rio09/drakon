import { useEffect, useState } from 'react'
import { CheckIcon } from '../icons'
import { button } from '../ui/styles'

// Copies text and says "Copied" for a moment. `what` names it for screen readers.
export function CopyButton({ text, label = 'Copy', what = 'Order number' }: { text: string; label?: string; what?: string }) {
  const [copied, setCopied] = useState<boolean | 'failed'>(false)

  useEffect(() => {
    if (copied === false) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      // Old browser or no permission: the number is on screen to copy by hand.
      setCopied('failed')
    }
  }

  return (
    <>
      <button type="button" onClick={copy} className={button('secondary', 'sm')}>
        {copied === true && <CheckIcon size={16} />}
        {copied === true ? 'Copied' : copied === 'failed' ? 'Copy by hand' : label}
      </button>
      <span role="status" className="sr-only">
        {copied === true ? `${what} copied` : copied === 'failed' ? 'Could not copy. Select the text to copy it.' : ''}
      </span>
    </>
  )
}
