# Meli's

Frozen family dinners in Twickenham. Olsi cooks on Saturday, the food is frozen the same day, and it is delivered on Sunday afternoon or evening.

Live address: https://gesa21.github.io/frommelis/

The site is 2 parts.

1. **The pages**, served free by GitHub Pages from this repo. Plain HTML, CSS and JavaScript, nothing to build.
2. **The order system**, a small program and database on Cloudflare, in the `worker` folder. It stores interest registrations and orders. Setting it up is described in `worker/README.md`.

Ordering is closed until the go-live gates below pass. Until then the site collects interest registrations only.

## The files

| File | What it is |
|---|---|
| `index.html`, `main.js`, `styles.css` | The main page: menu, price calculator, interest form |
| `config.json` | Every number and date the site and the order system share |
| `menu.json` | The 10 dishes and their details |
| `order.html`, `order.js` | The ordering flow, closed to the public for now |
| `manage.html` | A customer's private order page |
| `admin.html` | Orgesa's page: orders, leads, settings. Needs the admin secret |
| `allergens.html` | Allergens and ingredients, being completed with Olsi |
| `terms.html`, `privacy.html` | Drafts, marked as drafts on the page |
| `worker/` | The Cloudflare order system and its own README |
| `tools/make_assets.py` | Remakes the sharing image, QR code and A4 poster |

## Orgesa's routine for changing the menu or prices

1. Open the file on GitHub and click the pencil to edit: `menu.json` for dishes, `config.json` for prices, dates and the delivery area.
2. In `menu.json`, each dish has fields with a `value` and a `confirmed` flag. Paste Olsi's wording into `value` and set `confirmed` to `true`. Anything not confirmed shows as "Being confirmed" on the site.
3. To take a dish off, set its `available` to `false`. Do not delete it.
4. When the first dish photos are saved in `photos/dishes/`, set `photos_live` at the top of `menu.json` to `true`.
5. Commit the change. GitHub Pages takes up to 10 minutes to publish.
6. Once the order system is live, the same change must also be deployed there: open a terminal in the `worker` folder and run `npx wrangler deploy`. The worker README explains.

## Still needed from Olsi, per dish

Allergens, ingredients, reheating instructions, portion weight and shelf life, for each of the 10 dishes. Also: which meat is in the meatballs, whether any dish may be labelled vegan or gluten free, and whether the right dishes come with rice. None of this is invented anywhere; it all shows as "Being confirmed" until he supplies it.

## Confirmed by Orgesa on 29 December 2026

| What | Value |
|---|---|
| Delivery inside the area | Free |
| Changes close | Thursday 18:00, UK time |
| Cards charged | Thursday 20:00, UK time |
| Limit on portions | None. To stop new orders, turn ordering off on `admin.html` |
| Rice | 1 bag for each household |
| Moussaka | Made with pork and beef |
| Trading name and email | Meli's, melicateringuk@gmail.com |

## Working assumptions, still to confirm with Orgesa

| Assumption | Value |
|---|---|
| Area postcodes | TW1, TW2, TW11 |
| Reminder goes out | Wednesday 10:00 |
| Rice comes with | Chicken cacciatore, lemon and oregano chicken, Tuscan chickpeas, aubergine and chickpea stew, meatballs |
| Minimum order | None |
| Unpaid orders | Left off the cook list from Friday 10:00 unless Orgesa overrides |

Prices, dates, times and postcodes are in `config.json`. Rice and dish notes are in `menu.json`. The times "Thursday at 18:00" and "Thursday at 20:00" are also written in the wording of `index.html`, `order.html`, `manage.html` and `terms.html`, so if either time changes, change those words too.

## Where interest registrations go

1. **The order system**, once it is live: every registration lands in the database and shows on `admin.html`.
2. **Google Form**, optional fallback: paste the form details into the top of `main.js` (the placeholders marked HERE). With the order system live this is not needed.
3. **WhatsApp**: if neither is set up or reachable, the visitor gets a WhatsApp button with their details prefilled.
4. **The phone itself**: every registration is also saved in that browser. Open the site address with `#leads` on the end on the same phone to see them.

## Go-live gates

Nothing takes real money until all 5 are true.

1. Every test passes, including the Stripe test-mode run (stage 2).
2. Allergens are complete for all 10 dishes.
3. The trading name, address and contact email are filled in on the terms and privacy pages. The name and email are in. The address says only Twickenham, and a site that sells must show the business's actual address (Electronic Commerce Regulations 2002, regulation 6), so the full one is still needed.
4. Orgesa places 1 real order with her own card, the Thursday run charges it, and it is refunded.
5. Orgesa says go live.

## The new consumer rules, from 1 January 2027

A weekly order charged to a saved card is a subscription contract under the Digital Markets, Competition and Consumers Act 2024. The rules start on 1 January 2027 (Commencement No. 4, SI 2026/1365). Guidance read on 29 December 2026: the government guidance of 10 December 2026 at gov.uk/government/publications/subscription-contracts.

**Meli's may be excluded.** Schedule 22 paragraph 9 excludes a micro-entity that delivers foodstuffs for household consumption by frequent or regular delivery, not mainly by a third party. The guidance's example is a milkman. A 2-person business delivering its own dinners looks likely to fit, but no official source covers prepared meals, so this is a question for Richmond Trading Standards. The site is built as if the rules apply, which is also the safe course.

What is built against the guidance:

| The guidance asks | Built |
|---|---|
| Key pre-contract terms together, prominent, by the commit button (4.1, Annex A) | The key terms box above the order button: repeats and charges weekly until stopped, the weekly price and what it comes to a month, the first charge date and time, no minimum term, the cut-off, the Wednesday reminder, how to skip or stop, the right to cancel |
| Delivery area and means of payment visible without a link (4.3) | The delivery area is at the top of the address screen. "By card" is in the key terms |
| Express acknowledgement of the obligation to pay, as the last step (4.3) | A required tick box, and a button that says "Order and pay weekly". Stage 2 must keep this true once the card step comes last |
| Full pre-contract information behind a clear link (4.2, Annex B) | The terms page, linked above the button. Still a draft. Missing: the full business address, how complaints are handled, a reminder of statutory rights, and what happens to dinners already delivered when someone cancels |
| Durable confirmation after sign-up (4.2) | Stage 2, with the confirmation message |
| Reminder before charges (4.4): roughly every 6 months for weekly billing | The planned Wednesday reminder is weekly, which exceeds the requirement; stage 3 |
| Ending online as easy as joining (4.5, 4.6) | The private order page will carry skip and stop before ordering opens; an end of contract notice within 24 hours is a stage 2 message |
| Cooling off (6, 7) | Draft wording in the terms page: cancel up to 14 days after the first delivery, and dinners not yet delivered are refunded within 14 days. The guidance has a shorter period for perishable goods, but nothing official says frozen dinners count as perishable, so the site uses the longer one |
| A renewal charge must not land before the period it covers starts (4.7) | The terms say the paid week starts with Thursday's charge; also a Trading Standards question |
| Keep proof that notices were sent (8.2) | The order system logs are stage 2 |

### Questions for Richmond Trading Standards

Not sent yet. The first one decides how much the others matter.

1. We are 2 people delivering our own cooked, frozen dinners every week. Does Schedule 22 paragraph 9 take us out of the subscription rules?
2. Do frozen ready meals count as foodstuffs for current household consumption?
3. Customers can skip weeks. Is our delivery still regular?
4. If a driver or courier delivers some weeks, when does it become mainly by a third party? Is a self-employed driver a third party?
5. We are in our first year. What should we keep to show that we are a micro-entity?
6. If we grow out of that, or start using couriers, do the rules then apply to existing customers or only to new ones?
7. Are our weekly deliveries frequent and regular rounds under regulation 6(1)(f) of the Consumer Contracts Regulations 2013, so that those rules do not apply either?
8. If cooling-off rights do apply, are frozen dinners perishable goods? What must we refund for dinners already delivered, opened or unopened?
9. May we charge on Thursday for dinners delivered on Sunday? When does the weekly period start?
10. Is a reminder on Wednesday at 10:00 early enough for a cut-off on Thursday at 18:00?
11. Does a skipped or unpaid week change when the 6-monthly reminder is due?
12. May we retry a failed card payment, how often, and what must we tell the customer?
13. If a customer stops after Thursday's charge, must we refund, or may we deliver that week?
14. If the business is run from home, what address must the website show?

## The web address

The site lives at gesa21.github.io/frommelis, and the printed QR code points there. It can stay there for launch.

**frommelis.co.uk is not registered to anyone.** Nominet, the .uk registry, had no record of it on 29 December 2026, which is why nothing loads there. melicatering.co.uk is registered at Cloudflare until 6 June 2027 and its DNS is there too.

Recommended to Orgesa on 29 December 2026, waiting for her answer: keep the 2 sites separate but on the 1 domain she already owns, with this one at dinners.melicatering.co.uk. It costs nothing, and the same domain can send the order emails. If she prefers a short name later, any new domain can point here in the same way.

There is deliberately no `CNAME` file. As soon as GitHub sees one it forwards gesa21.github.io/frommelis to the new address, so if the address does not work yet, the page and the printed QR code go offline. In this order:

1. In Cloudflare, on melicatering.co.uk, add a CNAME record named `dinners` pointing to `gesa21.github.io`, set to DNS only, like the catering site.
2. Check that the new address resolves before going further.
3. In this repo, create a file named `CNAME` containing exactly `dinners.melicatering.co.uk`. Commit.
4. After 10 to 30 minutes, in Settings, then Pages, tick "Enforce HTTPS".
5. Add `https://dinners.melicatering.co.uk` to `ALLOWED_ORIGINS` in `worker/src/index.js` and deploy the order system again, or it will refuse orders from the new address.

GitHub then forwards the old address to the new one, as it already does for the catering site, so the printed QR code keeps working.

## Printed poster and QR code

`melis-a4-poster.pdf` and `melis-qr.png` were remade on 29 December 2026 with the current claims. Posters printed before that date say the food is cooked on Sunday and delivered the same evening, which is no longer true, so they should come down. To remake the files:

`python tools/make_assets.py images`

`python tools/make_assets.py print https://gesa21.github.io/frommelis/`

## The earlier sites

The August menu site is on the `archive-menu-site` branch. The September interest page this version grew from is in the history of `main`. Nothing was deleted.
