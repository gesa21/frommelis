# Meli's order system

This folder holds the small program that takes interest forms and orders, and the database behind it. It runs on Cloudflare.

**This repo is public. Never commit a secret or customer data. Secrets live only in Cloudflare.**

That includes the admin secret, spreadsheet exports, and screenshots of orders.

## Put it live

Open a terminal in this `worker` folder. You need Node and a free Cloudflare account.

1. Sign in to Cloudflare, with the login that already holds melicatering.co.uk.

   `npx wrangler login`

2. Create the database.

   `npx wrangler d1 create melis-db`

   Copy the `database_id` it prints. Paste it into `wrangler.toml` in place of `DATABASE_ID_HERE`. The id is not a secret.

3. Create the tables.

   `npx wrangler d1 execute melis-db --file=schema.sql --remote`

4. Set the admin secret. Use a long random password from your password manager, and keep it there.

   `npx wrangler secret put ADMIN_SECRET`

   If it asks whether to create the Worker first, say yes.

5. Deploy.

   `npx wrangler deploy`

6. Find the address. The deploy command prints it. It ends in `workers.dev`. You can also find it in the Cloudflare dashboard, on the `melis-api` page.

7. Check it. Open that address with `/api/status` on the end. You should see the next delivery date.

8. Put the address into `api_base` in `config.json` at the top of the repo, with no slash on the end.

After any change to `config.json` or `menu.json`, run step 5 again. The Worker keeps its own copy of both files from the last deploy.

## Open and close ordering

Ordering starts closed. The switch that counts is in the database, not the `ordering_open` line in `config.json`.

To open it:

`npx wrangler d1 execute melis-db --remote --command "UPDATE settings SET value='true' WHERE key='ordering_open'"`

To close it, run the same line with `false`. The admin address `/api/admin/settings` does the same job.

There is no limit on portions. If a week gets too big for Olsi, close ordering to stop new orders at once.

## Try it on your own computer

This uses a separate practice database on your computer. It never touches real orders.

1. Create the practice tables.

   `npx wrangler d1 execute melis-db --file=schema.sql --local`

2. Start the Worker with a made-up admin secret.

   `npx wrangler dev --local --var ADMIN_SECRET:practice-only`

3. Open `http://localhost:8787/api/status`.

## Run the tests

From the top of the repo:

`node --test "worker/test/*.test.js"`

To check that everything bundles, without signing in to Cloudflare, run this from the `worker` folder:

`npx wrangler deploy --dry-run --outdir=dist`
