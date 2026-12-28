import { Field, inputClass } from '../../components/ui/Field'
import { FormSection } from './CheckoutParts'
import { fieldId, type CheckoutFields } from './useCheckoutForm'

// Part 1 of the checkout: who is buying, and the phone number we call.
export function ContactSection({ fields }: { fields: CheckoutFields }) {
  const { errorFor, textProps } = fields
  return (
    <FormSection number={1} title="Contact" id="s-contact">
      <div className="grid gap-6 sm:grid-cols-2">
        <Field id={fieldId('name')} label="Full name" required error={errorFor('name')}>
          <input
            {...textProps('name')}
            type="text"
            required
            autoComplete="name"
            placeholder="Your full name"
            className={inputClass}
          />
        </Field>
        <Field
          id={fieldId('phone')}
          label="Phone number"
          required
          hint="We call this number to confirm your order before shipping."
          error={errorFor('phone')}
        >
          <input
            {...textProps('phone', true)}
            type="tel"
            required
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="01XXXXXXXXX"
            className={inputClass + ' tabular-nums'}
          />
        </Field>
      </div>
      <Field
        id={fieldId('email')}
        label="Email"
        optional
        hint="Add your email to get order updates."
        error={errorFor('email')}
      >
        <input
          {...textProps('email', true)}
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          className={inputClass}
        />
      </Field>
    </FormSection>
  )
}
