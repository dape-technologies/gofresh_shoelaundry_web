<script setup>
import { ref, watch } from 'vue'
import { connection, synchronize } from '../services/offline'
import { installed, showInstallHelp } from '../lib/install'
import { useRegisterSW } from 'virtual:pwa-register/vue'

const details = ref(null)
const help = ref(null)
const secure = window.isSecureContext
watch(showInstallHelp, open => {
  if (open) help.value.showModal()
  else help.value.close()
}, { flush: 'post' })
const { needRefresh, updateServiceWorker } = useRegisterSW()
</script>

<template>
  <dialog ref="help" class="m-auto w-[min(26rem,92vw)] rounded-xl p-6 text-sm leading-relaxed text-ink shadow-xl backdrop:bg-navy/45 print:hidden"
    aria-labelledby="install-title" @close="showInstallHelp = false">
    <h2 id="install-title" class="section-title">{{ installed ? 'Go Fresh installed' : 'Install Go Fresh' }}</h2>
    <p v-if="!secure" class="mt-3">Open Go Fresh using its secure HTTPS address to install the app.</p>
    <p v-else-if="!installed" class="mt-3">In Chrome or Edge on Windows, select the install icon in the address bar and confirm Install. If the icon is missing, check the browser menu for the option to install this site as an app.</p>
    <h3 class="mt-4 font-bold text-navy">Add a desktop icon</h3>
    <p class="mt-1">If the shortcut is missing after installation, open a new browser tab and follow the steps for your browser.</p>
    <p class="mt-3"><strong>Edge</strong> — Enter <code>edge://apps</code>, open Details for Go Fresh and select Create desktop shortcut.</p>
    <p class="mt-3"><strong>Chrome</strong> — Enter <code>chrome://apps</code>, right-click Go Fresh, select Create shortcut and choose Desktop.</p>
    <button type="button" class="button-primary mt-5 w-full justify-center" @click="showInstallHelp = false">Done</button>
  </dialog>
  <dialog ref="details" class="m-auto w-[min(28rem,92vw)] rounded-xl p-5 text-sm text-ink backdrop:bg-navy/50 print:hidden" aria-label="Sync details">
    <h2 class="section-title">Device sync</h2>
    <p class="mt-3">{{ connection.pending }} changes waiting to sync.</p>
    <p v-if="connection.lastSync">Last refreshed {{ new Date(connection.lastSync).toLocaleString() }}</p>
    <p v-if="connection.warning" class="alert-error mt-3">{{ connection.warning }}</p>
    <p v-if="connection.ready" class="mt-3">Offline access includes clients, active orders and 50 recent orders. Keep this device’s data until sync finishes. Email delivery and administration require a connection.</p>
    <p v-else class="mt-3">Connect and sign in to prepare this device for offline work.</p>
    <p v-for="issue in connection.issues" :key="issue.id" class="alert-error mt-3"><strong>{{ issue.label }}</strong><br>{{ issue.message }}</p>
    <div class="mt-4 flex justify-end gap-2">
      <button class="button-secondary" @click="details.close()">Close</button>
      <button class="button-primary" :disabled="connection.syncing" @click="synchronize(true)">Retry sync</button>
    </div>
  </dialog>
  <button v-if="connection.offline || connection.ready || connection.warning" class="sync-status fixed bottom-2 right-3 z-40 min-h-11 rounded-xl border px-3 text-xs font-bold shadow-md print:hidden"
    :class="connection.offline || connection.warning || connection.issues.length ? 'border-amber-300 bg-amber-100 text-amber-950' : 'border-line bg-white text-navy'"
    aria-live="polite" @click="details.showModal()">
    {{ connection.offline ? 'Offline' : connection.syncing ? 'Syncing…' : 'Online' }}
    <span v-if="connection.issues.length || connection.warning"> · Needs attention</span>
    <span v-if="connection.pending"> · {{ connection.pending }} pending</span>
    <span v-else-if="connection.offline">{{ connection.ready ? ' · Saving on device' : ' · Sign-in required' }}</span>
    <span v-else-if="!connection.warning"> · Synced</span>
  </button>
  <div v-if="needRefresh && !connection.pending && !connection.offline" class="fixed bottom-16 right-4 z-50 max-w-sm rounded-xl border border-line bg-white p-4 shadow-xl print:hidden" role="status"><strong class="text-navy">An update is ready</strong><p class="mt-1 text-sm text-muted">Refresh to use the latest version.</p><button class="button-primary mt-3" type="button" @click="updateServiceWorker(true)">Refresh app</button></div>
</template>
