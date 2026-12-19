# Go Fresh POS offline operation

Deploy the Laravel API and run its migrations before publishing the web build. The API requires the
`pos_operations` table to recognize retried requests. Serve the production Vite build over HTTPS
with the API and Sanctum cookies configured for this site. Use a regular, trusted Chrome or Edge
profile. Clearing site data can permanently erase unsynced work.

1. Sign in online and wait for **Online · Synced**. Open the status control to check the last refresh.
2. During an outage keep the app open. The current tab can reload offline once its service worker
   is active. A fresh sign-in needs a connection. Local records include clients and footwear,
   active orders, the latest 50 orders and tags. Older history and existing photo files may be unavailable.
3. Register clients, take orders, attach intake photos, record payments already received, update
   care stages and print receipts. Offline receipts carry a temporary POS reference searchable
   after sync. Recording a payment does not process a bank, card or mobile money transaction.
4. Reconnection triggers sync while the app is open. If the session expires, the original operator
   must sign back in on the same device and browser profile. Reopen the app online if it was closed.
5. Select **Needs attention** to review rejected saves. Resolve the conflict with a supervisor and
   retry. Do not enter a pending payment again. Changes for the same client or tag can wait behind
   a conflict. Permanent validation failures may require technical assistance.

Reports, staff access, deletion and email sending require connectivity. Treat dashboard totals as
provisional during outages. Protect the Windows account because the local database stores customer
details and pending files. Signing out retains unsynced work for its original user.

## Vue 3 + Vite

This template should help get you started developing with Vue 3 in Vite. The template uses Vue 3 `<script setup>` SFCs, check out the [script setup docs](https://v3.vuejs.org/api/sfc-script-setup.html#sfc-script-setup) to learn more.

Learn more about IDE Support for Vue in the [Vue Docs Scaling up Guide](https://vuejs.org/guide/scaling-up/tooling.html#ide-support).
