import { useState } from 'react'
import { describedBy } from '../../components/ui/describedBy'
import { useSite } from '../../features/site/SiteContext'
import { emptyCheckoutForm, isBdMobile, normalizePhone, validateCheckout, type CheckoutForm, type FieldName } from '../../features/checkout/validation'
import { newRequestKey } from '../../lib/api'

// Everything the checkout form remembers: what the buyer typed, which
// fields they have left, and which messages to show. The sections
// (ContactSection, DeliverySection, GiftSection) only draw it.

// Field order on the page, used to move focus to the first problem.
const fieldOrder: FieldName[] = [
  'name',
  'phone',
  'email',
  'district',
  'districtArea',
  'area',
  'address',
  'courierNote',
  'giftName',
  'giftPhone',
  'giftNote',
]

export const fieldId = (name: FieldName) => `co-${name}`

// The server's longest values (api/internal/orders/validate.go), so the box
// stops there instead of the order being refused after Place order. The two
// notes get their limits from the settings instead.
export const maxLengths: Partial<Record<FieldName, number>> = { name: 100, giftName: 100, email: 254, area: 100, address: 500 }

// The fields that hold text (not the true/false checkboxes).
type TextFieldName = { [K in FieldName]: CheckoutForm[K] extends string ? K : never }[FieldName]
type Messages = Partial<Record<FieldName, string>>

export type CheckoutFields = ReturnType<typeof useCheckoutForm>

export function useCheckoutForm() {
  const { settings, delivery } = useSite()
  const [form, setForm] = useState<CheckoutForm>(emptyCheckoutForm)
  // Problems the server found that the browser could not know about.
  const [serverFields, setServerFields] = useState<Messages>({})
  // Fields the buyer has left at least once. We only show errors for these,
  // so nobody sees red messages before they have even started typing.
  const [touched, setTouched] = useState<ReadonlySet<FieldName>>(new Set())
  const [submitted, setSubmitted] = useState(false)
  // Kept with the form, so a second try of the same checkout has the same key.
  const [requestKey] = useState(newRequestKey)

  const errors = validateCheckout(form, delivery, settings)
  // The first field with a problem, in the order of the page.
  const firstProblem = fieldOrder.find((name) => errors[name])

  const errorFor = (name: FieldName) => (submitted || touched.has(name) ? errors[name] : undefined) ?? serverFields[name]

  // One function updates any field: update('name', 'Nusrat')
  function update<K extends FieldName>(name: K, value: CheckoutForm[K]) {
    setForm((prev) => ({ ...prev, [name]: value }))
    // The buyer is fixing it: drop the server's old message for this field.
    setServerFields((prev) => {
      if (!(name in prev)) return prev
      const next = { ...prev }
      delete next[name]
      return next
    })
  }

  function touch(name: FieldName) {
    setTouched((prev) => new Set(prev).add(name))
  }

  // On leaving a phone field, show a valid number in its clean form:
  // autofill's "(171) 234-5678" becomes "01712345678". A wrong number is
  // left as typed so the buyer can fix it.
  function cleanPhone(name: 'phone' | 'giftPhone') {
    setForm((prev) => {
      const clean = normalizePhone(prev[name])
      return isBdMobile(clean) && clean !== prev[name] ? { ...prev, [name]: clean } : prev
    })
  }

  // Props every text input needs: value, change, leave (blur) and the a11y links.
  function textProps(name: TextFieldName, hint?: unknown) {
    const error = errorFor(name)
    return {
      id: fieldId(name),
      name,
      value: form[name],
      onChange: (e: { target: { value: string } }) => update(name, e.target.value),
      onBlur: () => {
        touch(name)
        if (name === 'phone' || name === 'giftPhone') cleanPhone(name)
      },
      'aria-invalid': error ? true : undefined,
      'aria-describedby': describedBy(fieldId(name), hint, error),
      maxLength: maxLengths[name],
    }
  }

  return {
    form,
    requestKey,
    update,
    touch,
    textProps,
    errorFor,
    firstProblem,
    submitted,
    // "Place order" was pressed: from now on every problem is shown.
    showAllErrors: () => setSubmitted(true),
    showServerErrors: (fields: Messages) => setServerFields(fields),
  }
}

// Moves the cursor to a field with a problem.
export function focusField(name: FieldName) {
  // For the district area choice, focus the first radio button.
  const el =
    name === 'districtArea' ? document.querySelector<HTMLInputElement>('input[name="districtArea"]') : document.getElementById(fieldId(name))
  el?.focus()
}
