<script setup>
import { PhDownloadSimple as DownloadIcon } from '@phosphor-icons/vue'
import { installApp, installed, installing, standalone } from '../lib/install'
</script>

<template>
  <button v-if="!standalone && !installed" type="button" :disabled="installing" @click="installApp">
    <DownloadIcon :size="20" weight="bold" /> Install App
  </button>
</template>
