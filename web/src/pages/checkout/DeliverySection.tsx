import { useMemo, type ReactNode } from 'react'
import { Combobox } from '../../components/ui/Combobox'
import { describedBy } from '../../components/ui/describedBy'
import { Field, FieldError, inputClass, textareaClass } from '../../components/ui/Field'
import { button } from '../../components/ui/styles'
import { districtAliases } from '../../features/checkout/districtAliases'
import { areaAfterDistrictChange, areaSuggestions, findDistrict, needsAreaChoice } from '../../features/checkout/validation'
import { useSite } from '../../features/site/SiteContext'
import { getZone } from '../../lib/delivery'
import { formatTaka } from '../../lib/money'
import { ChoiceCard, DeliveryStatus, FormSection } from './CheckoutParts'
import { fieldId, maxLengths, type CheckoutFields } from './useCheckoutForm'

type DeliverySectionProps = {
  fields: CheckoutFields
  // From the server's price check; undefined until the district is chosen.
  charge?: { paisa: number; zoneName: string; free: boolean }
  // The last price check failed (bad connection).
  quoteFailed?: { error: Error; retry: () => void }
  children?: ReactNode // the gift part
}

// Part 2 of the checkout: district, then (Dhaka only) city or outside, then
// the area and the address. The delivery charge shows under the district.
export function DeliverySection({ fields, charge, quoteFailed, children }: DeliverySectionProps) {
  const { form, update, touch, textProps, errorFor } = fields
  const { settings, delivery } = useSite()
  const district = findDistrict(delivery, form.district)
  const hasChoice = needsAreaChoice(district)
  const choiceAreas = hasChoice && district ? district.areas : []

  // Both lists are long (64 districts, hundreds of thanas) and the page
  // draws again for every letter typed: make them only when they change.
  const districtOptions = useMemo(
    () => delivery.districts.map((d) => ({ value: d.name, label: d.name, aliases: districtAliases[d.name] })),
    [delivery],
  )
  const areaOptions = useMemo(
    () => areaSuggestions(delivery, { district: form.district, districtArea: form.districtArea }).map((name) => ({ value: name, label: name })),
    [delivery, form.district, form.districtArea],
  )

  return (
    <FormSection number={2} title="Delivery" id="s-delivery">
      <Field
        id={fieldId('district')}
        label="District"
        required
        hint={
          <DeliveryStatus
            district={form.district}
            hasChoice={hasChoice}
            chargePaisa={charge?.paisa}
            zoneName={charge?.zoneName}
            free={charge?.free ?? false}
            failed={quoteFailed !== undefined}
          />
        }
        error={errorFor('district')}
      >
        <Combobox
          id={fieldId('district')}
          name="district"
          listLabel="Districts"
          value={form.district}
          options={districtOptions}
          // Keep the Dhaka choice: if the buyer switches away and back,
          // their answer and the charge come back instead of a blank.
          onChange={(name) => {
            update('area', areaAfterDistrictChange(delivery, form, name))
            update('district', name)
          }}
          onBlur={() => touch('district')}
          placeholder="Search your district"
          noMatchText="No district matches"
          required
          aria-invalid={errorFor('district') ? true : undefined}
          aria-describedby={describedBy(fieldId('district'), true, errorFor('district'))}
        />
      </Field>

      {/* Only for districts with a choice (Dhaka). It appears and rises
          in (opacity and transform only: drakon-motion skill); the
          fields below move down at once, after the buyer's own choice. */}
      {hasChoice && (
        <fieldset
          className="flex flex-col gap-3 motion-safe:animate-rise"
          aria-describedby={errorFor('districtArea') ? `${fieldId('districtArea')}-error` : undefined}
        >
          <legend className="mb-3 text-label text-ink-muted">
            Where in {district?.name ?? 'the'} district?
            <span aria-hidden="true" className="ml-1 text-accent-text">
              *
            </span>
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {choiceAreas.map((a) => {
              const zone = getZone(delivery, a.zoneCode)
              const id = String(a.id)
              return (
                <ChoiceCard key={a.id} checked={form.districtArea === id}>
                  <input
                    type="radio"
                    name="districtArea"
                    value={id}
                    checked={form.districtArea === id}
                    onChange={() => {
                      update('districtArea', id)
                      touch('districtArea')
                    }}
                    className="mt-0.5 size-4.5 shrink-0 accent-ink-strong"
                  />
                  <span className="flex flex-col">
                    <span className="text-body font-medium text-ink-strong">{a.label}</span>
                    <span className="text-caption text-ink-subtle tabular-nums">
                      {[a.hint, zone ? formatTaka(zone.chargePaisa) : ''].filter(Boolean).join(', ')}
                    </span>
                  </span>
                </ChoiceCard>
              )
            })}
          </div>
          {errorFor('districtArea') && (
            <FieldError id={`${fieldId('districtArea')}-error`}>{errorFor('districtArea')}</FieldError>
          )}
        </fieldset>
      )}

      {quoteFailed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-raised px-4 py-3">
          <p className="text-label font-normal text-danger-text">{quoteFailed.error.message}</p>
          <button type="button" onClick={quoteFailed.retry} className={button('secondary', 'md')}>
            Try again
          </button>
        </div>
      )}

      <Field
        id={fieldId('area')}
        label="Area / Thana"
        required
        hint={district ? undefined : 'Choose your district first'}
        error={errorFor('area')}
      >
        {/* Free text; the list only suggests the chosen district's thanas. */}
        <Combobox
          id={fieldId('area')}
          name="area"
          listLabel={`Areas in ${district?.name ?? 'your district'}`}
          value={form.area}
          options={areaOptions}
          onChange={(text) => update('area', text)}
          onBlur={() => touch('area')}
          maxLength={maxLengths.area}
          freeText
          disabled={!district}
          placeholder="e.g. Mirpur 10"
          required
          aria-invalid={errorFor('area') ? true : undefined}
          aria-describedby={describedBy(fieldId('area'), !district, errorFor('area'))}
        />
      </Field>

      <Field id={fieldId('address')} label="Full address" required error={errorFor('address')}>
        <textarea
          {...textProps('address')}
          required
          rows={3}
          autoComplete="street-address"
          placeholder="House, road, block, landmark"
          className={textareaClass + ' min-h-26'}
        />
      </Field>

      <Field
        id={fieldId('courierNote')}
        label="Note for the courier"
        optional
        error={errorFor('courierNote')}
      >
        <input
          {...textProps('courierNote')}
          type="text"
          maxLength={settings.courierNoteMaxChars}
          placeholder="e.g. Call before coming"
          className={inputClass}
        />
      </Field>

      {children}
    </FormSection>
  )
}
