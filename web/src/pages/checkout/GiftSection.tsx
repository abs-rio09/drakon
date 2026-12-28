import { CashIcon } from '../../components/icons'
import { Field, inputClass, textareaClass } from '../../components/ui/Field'
import { useSite } from '../../features/site/SiteContext'
import { formatTaka } from '../../lib/money'
import { fieldId, type CheckoutFields } from './useCheckoutForm'

// "This is a gift": the receiver, a note for the box, and prices on or off
// the packing slip. The fields show only when the box is ticked.
export function GiftSection({ fields, totalPaisa }: { fields: CheckoutFields; totalPaisa: number }) {
  const { form, update, textProps, errorFor } = fields
  const { settings } = useSite()
  return (
    <div className="flex flex-col gap-6 border-t border-line pt-6">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={form.isGift}
          onChange={(e) => update('isGift', e.target.checked)}
          aria-controls="gift-box"
          aria-expanded={form.isGift}
          className="mt-0.5 size-5 shrink-0 accent-ink-strong"
        />
        <span className="flex flex-col">
          <span className="text-body font-medium text-ink-strong">This is a gift</span>
          <span className="text-caption text-ink-muted">Send it to someone else, with a note in the box.</span>
        </span>
      </label>

      {form.isGift && (
        <div id="gift-box" className="flex flex-col gap-6 rounded-2xl border border-line bg-surface p-4 sm:p-6">
          <div className="grid gap-6 sm:grid-cols-2">
            <Field id={fieldId('giftName')} label="Receiver's name" required error={errorFor('giftName')}>
              <input
                {...textProps('giftName')}
                type="text"
                // A separate autofill section: the browser must not fill in
                // the buyer's own name and phone for the receiver.
                autoComplete="section-gift name"
                required
                placeholder="Who gets the gift"
                className={inputClass}
              />
            </Field>
            <Field
              id={fieldId('giftPhone')}
              label="Receiver's phone"
              required
              hint="The courier calls this number. We still call you to confirm the order."
              error={errorFor('giftPhone')}
            >
              <input
                {...textProps('giftPhone', true)}
                type="tel"
                autoComplete="section-gift tel-national"
                required
                inputMode="tel"
                placeholder="01XXXXXXXXX"
                className={inputClass + ' tabular-nums'}
              />
            </Field>
          </div>
          <Field
            id={fieldId('giftNote')}
            label="Gift note"
            optional
            hint={
              <span className="tabular-nums">
                {[...form.giftNote].length} of {settings.giftNoteMaxChars} characters. We print it on a card inside the box.
              </span>
            }
            error={errorFor('giftNote')}
          >
            <textarea
              {...textProps('giftNote', true)}
              rows={3}
              maxLength={settings.giftNoteMaxChars}
              placeholder="Happy birthday. Stay up late, build great things."
              className={textareaClass + ' min-h-24'}
            />
          </Field>
          <label className="flex cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={form.hidePrices}
              onChange={(e) => update('hidePrices', e.target.checked)}
              className="size-4 shrink-0 accent-ink-strong"
            />
            <span className="text-label font-normal text-ink">Leave prices off the packing slip</span>
          </label>
          <p role="note" className="flex items-start gap-3 border-t border-line pt-4 text-label font-normal text-ink">
            <CashIcon size={16} className="mt-0.5 shrink-0 text-ink-muted" />
            <span>
              Cash on Delivery: the person who receives the parcel pays the courier{' '}
              <span className="text-ink-strong tabular-nums">{formatTaka(totalPaisa)}</span>. Let them know before it
              arrives.
            </span>
          </p>
        </div>
      )}
    </div>
  )
}
