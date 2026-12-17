# Moteb site: going live on Render

The pages are in `public/`. A small server in `server/` shows them and handles Stripe payments.
`render.yaml` tells Render how to run everything.

## 1. Put the code on GitHub
1. Create a free GitHub account, then a new **private**, empty repository, for example `moteb-site`.
2. Push this folder to it.

## 2. Create the site on Render
1. Sign up at render.com and connect GitHub, giving it access to the `moteb-site` repository only.
2. Choose **New → Blueprint** and pick the repository. Render reads `render.yaml`.
3. When it asks for `STRIPE_SECRET_KEY`, paste the **test** key from Stripe → Developers → API keys (starts `sk_test_`).
   Only ever type the key into Render. Never put it in these files, an email or a chat.
4. When it finishes, Render gives you an address ending in `.onrender.com`.

**Free or paid:** on the free plan the site sleeps after about 15 quiet minutes, and the next visitor can wait
up to a minute. Before real customers use it, switch to a paid always-on plan in the service settings,
and change `plan: free` in `render.yaml` to match.

## 3. Test it
1. Buy a bottle with card `4242 4242 4242 4242`, any future expiry date and any CVC. No real money moves.
2. In Stripe, open **Payments** (test mode) and click the order. The items, name, phone, address and notes
   are in the payment's description and **Metadata**.

### Order emails (sent by Stripe)
- **For the owner:** in her own Stripe profile, open **Communication preferences** and turn on emails for
  **successful payments**. They go to the email address she signs in to Stripe with.
- **For customers:** Stripe sends a receipt for each live payment. Add the business name, support email and logo
  in Stripe's business and branding settings so the receipt looks right.
- Stripe doesn't normally send these emails for test payments.

## 4. Connect motebglobalhairlounge.uk
The domain can stay at Squarespace.
1. In Render, open the service → **Settings → Custom Domains** and add `motebglobalhairlounge.uk`.
2. In Squarespace, open **Domains → DNS settings**, remove the **Squarespace Defaults** records,
   and add the records exactly as Render shows them. This replaces the old site for visitors.
3. Back in Render, press **Verify**. The secure padlock is added automatically.

## 5. Take real payments
1. In Render → **Environment**, replace the test key with the live key (starts `sk_live_` or `rk_live_`).
2. Place one small real order and refund it in Stripe.
3. Cancel the old Squarespace **website plan** only. Keep the **domain registration**.

## The dashboard
Open `/admin` on the website to see sales, visits and orders, and to change the price, stock, main texts and contact links.

**Switch it on:** in Render → **Environment**, add `ADMIN_PASSWORD` with a long password (12 characters or more) and save.
Until that is set, nobody can sign in. Changing it signs everyone out.

- Settings and daily visit counts are kept in Stripe on an archived product called "Website settings (do not delete)".
- **Page text** changes are kept on a second archived product, "Website text (do not delete)". The original wording stays in the pages.
- To make new wording editable, add `data-t="section.number"` to its tag (see `server/texts.mjs`). Never reuse or renumber existing names.
- Once something has been saved in the dashboard, it wins over the values in `public/assets/js/products.js`.
- Sales and orders are read from Stripe. Visits are counted without cookies and no personal details are kept.

## Changing anything else
Edit the files in `public/` and push the change. Render updates the site automatically.

## How an order works
- The customer enters their details, pays on Stripe's page, then returns to a thank-you page.
- The server works out the price itself, so it can't be changed in the browser.
- Stripe saves the payment with the full order details, and emails the owner that a payment has arrived.
- **Stripe → Payments** is the full list of orders to pack.
- If Stripe can't be reached, the customer is told they haven't been charged and is asked to try again.

## Run it on a computer
`npm start`, then open http://localhost:3000
