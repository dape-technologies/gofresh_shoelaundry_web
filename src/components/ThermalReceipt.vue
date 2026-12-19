<script setup>
import { dateTime, money, statusLabel } from '../lib/format'

defineProps({ order: { type: Object, required: true } })
</script>

<template>
  <article class="slip">
    <header>
      <h1>GO FRESH SHOE LAUNDRY</h1>
      <p>Service receipt</p>
      <strong>{{ order.reference }}</strong>
      <p v-if="order.pending_sync">Saved on device · Pending sync</p>
    </header>
    <section>
      <p>Received: {{ dateTime(order.received_at) }}</p>
      <p>Status: <b>{{ statusLabel(order.status) }}</b></p>
      <p>Customer: <b>{{ order.client_name }}</b></p>
      <p v-if="order.notification_phone">Phone: {{ order.notification_phone }}</p>
      <p v-else>{{ order.notification_email }}</p>
      <p>Received by: {{ order.creator.name }}</p>
      <p v-if="order.status === 'cancelled'">Order cancelled. Payments shown for reference only.</p>
      <p v-else-if="order.collected_at">Collected: {{ dateTime(order.collected_at) }}</p>
      <p v-else>Due: {{ dateTime(order.due_at) }}</p>
    </section>
    <section v-for="session in order.cleaning_sessions" :key="session.id">
      <b>{{ session.shoe.display_name }}</b>
      <p>Tag: <strong>{{ session.tag?.label || 'Legacy — no tag' }}</strong> · {{ session.shoe.reference }}</p>
      <div class="line"><span>{{ session.service }}</span><b>{{ money(session.unit_price) }}</b></div>
    </section>
    <dl>
      <div class="line"><dt>Subtotal</dt><dd>{{ money(order.subtotal) }}</dd></div>
      <div class="line"><dt>Discount</dt><dd>{{ money(order.discount) }}</dd></div>
      <div class="line emphasis"><dt>Total</dt><dd>{{ money(order.total) }}</dd></div>
      <div class="line"><dt>Paid</dt><dd>{{ money(order.amount_paid) }}</dd></div>
      <div class="line emphasis"><dt>Balance</dt><dd>{{ money(order.balance) }}</dd></div>
    </dl>
    <section v-for="payment in order.payments" :key="payment.id">
      <div class="line"><b class="capitalize">{{ payment.method.replaceAll('_', ' ') }}</b><span>{{ money(payment.amount) }}</span></div>
      <p>{{ dateTime(payment.paid_at) }}<template v-if="payment.recorder"> · {{ payment.recorder.name }}</template></p>
      <p v-if="payment.reference">Reference: {{ payment.reference }}</p>
    </section>
    <section v-if="!order.payments.length">No payment recorded.</section>
    <footer>
      <b>Thank you for choosing Go Fresh!</b>
      <p>Keep this receipt for your records.</p>
    </footer>
  </article>
</template>

<style scoped>
.slip {
  width: min(100%, 72mm);
  margin: auto;
  padding-block: 2mm;
  background: white;
  color: black;
  font: 10pt/1.3 Arial, sans-serif;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
@media screen {
  .slip { box-shadow: 0 0 0 4mm white, 0 4mm 9mm 3mm #102f4c20; margin-top: 8mm; }
}
header, footer { text-align: center; }
header, section, dl, footer { break-inside: avoid; }
section, dl, footer { margin-top: 1.5mm; padding-top: 1.5mm; border-top: 1px dashed; }
h1, strong, .emphasis { font-size: 11pt; font-weight: bold; text-transform: uppercase; }
.line { display: flex; flex-wrap: wrap; column-gap: 2mm; }
.line > :last-child { margin-left: auto; text-align: right; }
</style>
