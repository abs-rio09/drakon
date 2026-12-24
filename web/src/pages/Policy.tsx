import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { PageIntro } from '../components/ui/PageIntro'
import { PageMeta } from '../components/ui/PageMeta'
import { container, inlineLink } from '../components/ui/styles'
import { useSite } from '../features/site/SiteContext'
import { countOf } from '../lib/text'

// Return / Terms / Privacy. Returns and Terms are still DRAFT text until Abu
// Bakkar Siddik writes them; the numbers come from settings, not from here.

type Section = { heading: string; body: ReactNode }

type PolicyProps = {
  title: string
  intro: string
  sections: Section[]
  draft?: boolean // shows "Draft text" under the intro until the policy is final
  updated?: string // "Last updated" date, for a final policy
}

function PolicyPage({ title, intro, sections, draft = true, updated }: PolicyProps) {
  return (
    <div className={container + ' flex flex-col gap-14 py-16 sm:py-20'}>
      <PageMeta title={`${title}: Drakon`} description={intro} />
      <PageIntro title={title}>
        <p>{intro}</p>
        {draft ? (
          <p className="mt-2 text-caption text-ink-subtle">Draft text. The final policy will replace it before launch.</p>
        ) : (
          updated && <p className="mt-2 text-caption text-ink-subtle">Last updated {updated}.</p>
        )}
      </PageIntro>
      <div className="flex max-w-form flex-col gap-10">
        {sections.map((s) => (
          <section key={s.heading} className="flex flex-col gap-3">
            <h2 className="text-heading-3 text-ink-strong">{s.heading}</h2>
            <div className="flex flex-col gap-3 text-body text-ink">{s.body}</div>
          </section>
        ))}
      </div>
    </div>
  )
}

export function ReturnsPolicy() {
  const days = useSite().settings.returnDays
  return (
    <PolicyPage
      title="Returns and refunds"
      intro={`You can return any order within ${countOf(days, 'day')} of delivery, for any reason.`}
      sections={[
        {
          heading: 'How to return',
          body: (
            <p>
              <Link to="/contact" className={inlineLink}>
                Contact us
              </Link>{' '}
              within {countOf(days, 'day')} of delivery with your order number and the phone number you ordered with. We arrange the
              pickup or tell you where to send it.
            </p>
          ),
        },
        {
          heading: 'Condition',
          body: (
            <p>
              If the item is damaged, wrong or the wrong size, return it as it is. For any other reason it must be unused,
              with tags on and the seal unopened.
            </p>
          ),
        },
        {
          heading: 'Delivery charge',
          body: (
            <p>
              If the item is damaged, wrong or the wrong size, we pay the delivery charge. For any other reason, you pay it.
            </p>
          ),
        },
        {
          heading: 'Refunds',
          body: <p>Once we receive the item and check it, we refund you by bKash, Nagad or cash.</p>,
        },
      ]}
    />
  )
}

export function TermsPolicy() {
  const hours = useSite().settings.codConfirmHours
  return (
    <PolicyPage
      title="Terms"
      intro="The rules for buying from Drakon."
      sections={[
        {
          heading: 'Orders and payment',
          body: (
            <>
              <p>All orders are Cash on Delivery. You pay the courier in cash when the parcel arrives.</p>
              <p>
                We call you within {countOf(hours, 'hour')} to confirm your order. Orders we cannot confirm in that time are cancelled
                automatically.
              </p>
            </>
          ),
        },
        {
          heading: 'Prices and stock',
          body: (
            <p>
              Prices are in Bangladeshi taka. Limited runs are made once and are never restocked. Each product has a limit
              per customer, shown next to the quantity.
            </p>
          ),
        },
        {
          heading: 'Cancelling',
          body: <p>You can cancel an order from the Track order page until it ships.</p>,
        },
        { heading: 'More', body: <p>[Full terms to be written.]</p> },
      ]}
    />
  )
}

// The privacy policy. Written 2026-12-19 for the coming-soon stage, Google
// sign-in and Cash on Delivery orders. Abu Bakkar Siddik checks the text;
// update `privacyUpdated` with every change.
const privacyUpdated = '24 December 2026'

export function PrivacyPolicy() {
  return (
    <PolicyPage
      title="Privacy"
      intro="What we keep about you, why we keep it, and who else sees it."
      draft={false}
      updated={privacyUpdated}
      sections={[
        {
          heading: 'Who we are',
          body: (
            <p>
              Drakon is a small shop in Bangladesh that makes limited playcards, toys, tech pieces and clothes. We run this
              website ourselves. If you have a question about your data, or want us to remove it,{' '}
              <Link to="/contact" className={inlineLink}>
                contact us
              </Link>
              .
            </p>
          ),
        },
        {
          heading: 'Hearts on Coming soon pieces',
          body: (
            <>
              <p>
                When you tap the heart on a Coming soon piece, we save that this browser wants it. This browser keeps a
                random number for that (it says nothing about who you are) and the list of pieces you tapped. If you also
                give a name, district or email, we keep them with the heart.
              </p>
              <p>
                Only we see how many people tapped a heart, and who. We use it to decide what to make, and we may email you
                once, when a piece you want is ready, if you gave an email. Tap the heart again and it is removed, with
                anything you gave with it.
              </p>
            </>
          ),
        },
        {
          heading: 'Signing in with Google',
          body: (
            <>
              <p>
                You can sign in with your Google account. Google tells us your name, your email address and an account
                number that stays the same. We never see your Google password, and we do not ask Google for your contacts,
                photos or anything else.
              </p>
              <p>
                While you are signed in, your hearts belong to your account, so they show on every device you sign in on.
                A sign-in cookie keeps you signed in. It holds only a random key, and the website's own code cannot read it.
                It ends when you sign out, or after a set number of days. Signing out also clears this browser's hearts.
              </p>
            </>
          ),
        },
        {
          heading: 'Orders',
          body: (
            <p>
              When you order, we need your name, phone number and delivery address, and an email if you give one. We use
              them to call you to confirm the order, to deliver it, and for returns. We keep orders as a record of what we
              sold, also after delivery.
            </p>
          ),
        },
        {
          heading: 'On this device',
          body: (
            <p>
              Your cart (which items and how many) is stored in this browser only. So are the orders you place here:
              their order number and a secret key, so you can open them again from the Track page. When you visit the
              shop, it uses them to check whether an order has news, and marks "Track order" if so. Anyone using this
              browser can open those orders and cancel one that has not shipped. Your name, phone number and address
              are never stored in the browser. The night on the home page also remembers here which embers you found
              and that you finished the walk. We never receive it.
            </p>
          ),
        },
        {
          heading: 'Visit counting',
          body: (
            <p>
              To learn which pages and products people like, the shop counts page visits itself: which page, how long
              it was on screen, how far it was scrolled, the website that linked here, your city and whether you use a
              phone or a computer. It uses no cookies and no outside tracking services, and it never saves your IP
              address. The browser keeps only the date of your last visit and a random number for the current tab,
              which is forgotten when the tab closes. If your browser asks sites not to track you (Do Not Track or
              Global Privacy Control), nothing is counted.
            </p>
          ),
        },
        {
          heading: 'Comments and reviews',
          body: (
            <p>
              You can write a comment or a review on a product page without an account. We keep the name you type, your
              words, the stars you give and the date. We read it first, and if we approve it, everyone can see it on that
              page. Please do not put a phone number or an address in it.{' '}
              <Link to="/contact" className={inlineLink}>
                Contact us
              </Link>{' '}
              if you want yours taken down.
            </p>
          ),
        },
        {
          heading: 'Problem reports',
          body: (
            <p>
              If you send us a problem on the Report a problem page, we keep your message, the page it was about, and the
              email or phone you give (both optional). When the website itself breaks in your browser, it sends us the
              error so we can fix it, with numbers and email addresses taken out. Our private admin tool may pass a
              report's message (never the email or phone you left) to Cloudflare's AI service to help us sort them;
              Cloudflare does not keep it.
            </p>
          ),
        },
        {
          heading: 'Who else sees it',
          body: (
            <>
              <p>We never sell your data, and we do not use advertising or social media trackers.</p>
              <p>
                Your name, phone and address go to the courier who delivers your order, and to nobody else. To run the
                website we use a few services that store or carry data for us: Cloudflare (the website), Render (our server)
                and Neon (our database, in Singapore). Google handles sign-in.
              </p>
            </>
          ),
        },
        {
          heading: 'Your choices',
          body: (
            <p>
              You can take back any heart by tapping it again, and sign out at any time.{' '}
              <Link to="/contact" className={inlineLink}>
                Contact us
              </Link>{' '}
              to see what we keep about you, to correct it, or to close your account. A closed account cannot sign in
              again, and its hearts are removed. Orders stay as our sales record.
            </p>
          ),
        },
      ]}
    />
  )
}
