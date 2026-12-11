<template>
  <table class="fbc-sr-only">
    <caption>{{ caption }}</caption>
    <thead>
      <tr>
        <th scope="col">{{ t('fbdChartMonth') }}</th>
        <th v-for="d in datasets" :key="d.key" scope="col">{{ d.label }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="(m, i) in monthLabels" :key="m + i">
        <th scope="row">{{ m }}</th>
        <td v-for="d in datasets" :key="d.key">{{ format(d.data[i]) }}</td>
      </tr>
    </tbody>
  </table>
</template>

<script setup>
import { useI18n } from '@/i18n/useI18n'

defineProps({
  caption: { type: String, required: true },
  monthLabels: { type: Array, required: true },
  datasets: { type: Array, required: true },
  format: { type: Function, required: true },
})

const { t } = useI18n()
</script>

<style scoped>
.fbc-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
