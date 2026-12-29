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

Allergens, ingredients, reheating instructions, portion weight and shelf life, for each of the 10 dishes. Also: which meat is in the moussaka, whether any dish may be labelled vegan or gluten free, and whether rice is bagged per portion or per household. None of this is invented anywhere; it all shows as "Being confirmed" until he supplies it.

## Working assumptions on the site, to confirm with Orgesa

These live in `config.json` so each is 1 line to change.

| Assumption | Value |
|---|---|
| Delivery inside the area | Free |
| Area postcodes | TW1, TW2, TW11 |
| Changes close | Thursday 18:00, UK time |
| Cards charged | Thursday 20:00 |
| Reminder goes out | Wednesday 10:00 |
| Capacity | 120 portions per cook day |
| Rice comes with | Chicken cacciatore, lemon and oregano chicken, Tuscan chickpeas, aubergine and chickpea stew, meatballs |
| Minimum order | None |
| Unpaid orders | Left off the cook list from Friday 10:00 unless Orgesa overrides |

## Where interest registrations go

1. **The order system**, once it is live: every registration lands in the database and shows on `admin.html`.
2. **Google Form**, optional fallback: paste the form details into the top of `main.js` (the placeholders marked HERE). With the order system live this is not needed.
3. **WhatsApp**: if neither is set up or reachable, the visitor gets a WhatsApp button with their details prefilled.
4. **The phone itself**: every registration is also saved in that browser. Open the site address with `#leads` on the end on the same phone to see them.

## Go-live gates

Nothing takes real money until all 5 are true.

1. Every test passes, including the Stripe test-mode run (stage 2).
2. Allergens are complete for all 10 dishes.
3. The trading name, address and contact email are filled in on the terms and privacy pages.
4. Orgesa places 1 real order with her own card, the Thursday run charges it, and it is refunded.
5. Orgesa says go live.

## The new consumer rules, from 1 January 2027

A weekly order charged to a saved card is a subscription contract under the Digital Markets, Competition and Consumers Act 2024. The rules start on 1 January 2027 (Commencement No. 4, SI 2026/1365). Guidance read on 29 December 2026: the government guidance of 10 December 2026 at gov.uk/government/publications/subscription-contracts.

**Meli's may be excluded.** Schedule 22 paragraph 9 excludes a micro-entity that delivers foodstuffs for household consumption by frequent or regular delivery, not mainly by a third party. The guidance's example is a milkman. A 2-person business delivering its own dinners looks likely to fit, but no official source covers prepared meals, so this is a question for Richmond Trading Standards. The site is built as if the rules apply, which is also the safe course.

What is built against the guidance:

| The guidance asks | Built |
|---|---|
| Key pre-contract terms together, prominent, by the commit button (guidance 4.1 to 4.3) | The key terms box on the final order screen: repeats weekly, this week's total and charge time, the cut-off, how to skip or stop |
| Express acknowledgement of the obligation to pay (4.3) | A required tick box plus a clearly labelled confirm button |
| Full pre-contract information behind a clear link | The terms page, linked by the tick box; still a draft |
| Durable confirmation after sign-up (4.2) | Stage 2, with the confirmation message |
| Reminder before charges (4.4): roughly every 6 months for weekly billing | The planned Wednesday reminder is weekly, which exceeds the requirement; stage 3 |
| Ending online as easy as joining (4.5, 4.6) | The private order page will carry skip and stop before ordering opens; an end of contract notice within 24 hours is a stage 2 message |
| Cooling off, 14 days (6, 7) | Draft wording in the terms page; perishable dinners already delivered are paid for, the rest refunded within 14 days |
| A renewal charge must not land before the period it covers starts (4.7) | The weekly period will be defined in the terms to start with Thursday's charge; also a Trading Standards question |
| Keep proof that notices were sent (8.2) | The order system logs are stage 2 |

Questions drafted for Richmond Trading Standards are in the project record and cover the micro-entity exclusion, prepared meals as foodstuffs, skipped weeks and the Thursday charge timing.

## Going live on www.frommelis.co.uk

There is deliberately no `CNAME` file. On 29 December 2026 frommelis.co.uk still had no DNS records, and as soon as GitHub sees a `CNAME` file it forwards gesa21.github.io/frommelis to the custom domain. With no DNS behind it, that would take the page and the printed QR code offline.

When ready:

1. In Cloudflare, on a frommelis.co.uk zone, add 2 records like the melicatering site: CNAME `www` to `gesa21.github.io`, and CNAME `frommelis.co.uk` to `gesa21.github.io`.
2. In this repo, create a file named `CNAME` containing exactly `www.frommelis.co.uk`. Commit.
3. After 10 to 30 minutes, in Settings, then Pages, tick "Enforce HTTPS".

The printed QR code keeps working throughout, because GitHub forwards the old address to the new domain.

## Printed poster and QR code

`melis-a4-poster.pdf` and `melis-qr.png` were remade on 29 December 2026 with the current claims. Posters printed before that date say the food is cooked on Sunday and delivered the same evening, which is no longer true, so they should come down. To remake the files:

`python tools/make_assets.py images`

`python tools/make_assets.py print https://gesa21.github.io/frommelis/`

## The earlier sites

The August menu site is on the `archive-menu-site` branch. The September interest page this version grew from is in the history of `main`. Nothing was deleted.
