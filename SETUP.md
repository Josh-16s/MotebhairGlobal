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
2. The first order makes FormSubmit email an activation link to motebgloballtd@gmail.com. Click it once.
   That first order's details may not arrive until it is activated, so place a second test order to check.
3. In Stripe's settings, turn on receipts for customers and successful-payment emails for the owner.

## 4. Connect motebglobalhairlounge.uk
The domain can stay at Squarespace.
1. In Render, open the service → **Settings → Custom Domains** and add `motebglobalhairlounge.uk`.
2. In Squarespace, open **Domains → DNS settings**, remove the **Squarespace Defaults** records,
   and add the records exactly as Render shows them. This replaces the old site for visitors.
3. Back in Render, press **Verify**. The secure padlock is added automatically.

## 5. Take real payments
1. In Render → **Environment**, replace the test key with the live key (starts `sk_live_`).
2. Place one small real order and refund it in Stripe.
3. Cancel the old Squarespace **website plan** only. Keep the **domain registration**.

## Changing prices or details
Edit `public/assets/js/products.js` and push the change. Render updates the site automatically,
and the pages and Stripe both use the new price.

## How an order works
- The customer enters their details, pays on Stripe's page, then returns to a thank-you page.
- The server works out the price itself, so it can't be changed in the browser.
- Stripe records the payment, and the order details are emailed to motebgloballtd@gmail.com.
- The order email is sent from the thank-you page. If a customer closes the browser before it loads, that email
  isn't sent, so always treat **Stripe → Payments** as the full list. The name, phone, notes and delivery address
  are saved there too.
- If no Stripe key is set, orders are emailed marked "PAYMENT PENDING".

## Run it on a computer
`npm start`, then open http://localhost:3000
