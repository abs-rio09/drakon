# Running the shop: the admin, day to day

A short guide to the admin pages (`/admin`) for the Owner. It follows blueprint part 8 and uses the names you see on screen. The numbers in brackets are the starting values; change them in **Settings** (no code change needed).

## Every day: orders

Orders move `Pending call → Confirmed → Shipped → Delivered`, or `Cancelled`.

1. **Dashboard → To call today.** The oldest waiting order is first, with the time left before it cancels by itself (48 hours). The Dashboard and the Orders list update by themselves every minute while you use them; no need to reload.
2. **Open the order → Call to confirm this order.** Tap the phone number to call.
   - The buyer agrees: **Mark as confirmed**.
   - Wrong order, no answer for days, fake: **Cancel order** and write why. The pieces go back into stock at once; the buyer sees the reason on Track.
   - A number that keeps ordering and never takes the parcel: **Block this phone number** (Customer and delivery panel). It can be unblocked on **Blocked phones**.
3. **Ready to ship.** Pack the parcel.
   - **Packing slip** (top of the order) prints the paper for the box. For a gift with "hide prices" no amount is printed.
   - **Copy for courier** (Customer and delivery panel) copies the receiver's name, phone, address and the cash to collect. Paste it into the Steadfast / Pathao / RedX booking form.
   - Choose the courier, type its tracking code, **Mark as shipped**. The buyer sees the courier and code on Track.
4. **On the way.** When the courier pays you: **Yes, delivered and paid**. The Cash on Delivery payment is then recorded as collected.

Not confirmed in time: the server cancels the order by itself and puts the stock back. Nothing to do.

Finding an order: the search on **Orders** takes the order number, the buyer's name or the phone (any format), or several words together ("nusrat 01712").

## Customers

**Customers** (in Sell) lists the people who signed in with Google: name, email, when they joined and how many hearts they gave. It only shows; nothing here changes an account. On a Coming soon product's **Interested people** list, a heart from a signed-in customer says **Signed in** (and the CSV has a Signed in column). A signed-in person counts once per product, on every device.

## Returns (rule 3)

Returns are open for 3 days after delivery. The buyer contacts you; you record it on the order page, under **Returns → Record a return**:

- **Why did it come back?** "Our mistake" (broken, wrong product or size): the company pays the delivery. "Other reason": the buyer pays, and the pieces must be unused, with tags, seal not opened. Tick that you checked.
- **Which pieces came back?** Mark each one that can be sold again; only those go back into stock.
- **Refund:** the amount you sent, how (bKash, Nagad or cash) and the transaction id. Leave 0 for no refund. The refunds of one order can never add up to more than was paid.

## Products

- **New product** starts as a Draft, hidden from the shop. Fill in Basics and Details, add **Photos** (at least one) and **Variants** with their price (at least one), then **Change stock → New stock arrived**.
- **Publish** shows every price once more. **Yes, publish at these prices** puts it on sale. From then on the prices and SKUs are locked.
- A wrong price on a live product: **Fix the price** on that variant, with a reason. It is saved in the product's record. Orders already placed keep their old price.
- **Limited** runs: at 0 stock the product becomes Sold out, and moves to the Archived showcase after 7 days (or **Archive now**). It is never restocked. Bringing an archived product back needs a reason, and is recorded.
- **Ordinary** products at 0 show "Out of stock" and can be restocked any time.
- **Running low** on the Dashboard lists variants that are nearly gone.
- Products are never deleted.

## Settings and delivery

- **Delivery:** zones and their charge (Inside Dhaka ৳60, Outside Dhaka ৳100), which district (or part of a district) belongs to which zone, and the "free over" amount of each zone. **Settings → Free delivery** turns free delivery on or off for all zones.
- **Settings:** hours to confirm by phone (48), purchase limit per product (5, or each product's own), return days (3), archive days (7), the "only a few left" number, note lengths, the product under the home page photo, and the login and rate limits. A red note warns when a lower value acts at once: fewer hours to confirm cancels the orders already waiting longer.
- **Categories:** the collections in the shop menu. Turning one off hides it from the menu; its products stay on sale.

## Reports and safety

- **Reports:** sales for any period (orders delivered and paid, by day of delivery), refunds and best sellers.
- **Your password:** change it in Settings. After 5 wrong passwords in a row the login pauses for 15 minutes. Never share the password; a Staff role comes later.
- Nobody else can reach the admin: it is not linked from the shop and search engines are told to skip it.
