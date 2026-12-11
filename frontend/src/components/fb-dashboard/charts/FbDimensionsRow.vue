<template>
  <section class="fbd-group" :class="`fbd-group--${layout}`" :aria-label="t('fbdChartGroupDimensions')">
    <FbDonutCard
      v-for="d in dims"
      :key="d.dimension"
      :title="d.title"
      :subtitle="d.subtitle"
      :rows="d.rows"
      :total="d.total"
      :loading="loading"
      :error="error"
      @toggle="(key) => $emit('toggle-dimension', { dimension: d.dimension, key })"
    />
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from '@/i18n/useI18n'
import { formatCurrency } from '@/composables/useFormatters'
import { buildDonutRows } from '@/composables/fb-dashboard/charts/useFbDonutRows'
import FbDonutCard from './FbDonutCard.vue'

// Groupe « Industriels - Marques - Fournisseurs ». Valeurs toujours en euros.
const props = defineProps({
  distributions: { type: Object, default: () => ({}) },
  loading: { type: Boolean, default: false },
  error: { type: Boolean, default: false },
  layout: { type: String, default: 'row' }, // 'row' (3 colonnes) | 'column'
})
defineEmits(['toggle-dimension'])

const { t } = useI18n()

const dims = computed(() => [
  ['industrial', 'fbdChartDonutIndustrial'],
  ['brand', 'fbdChartDonutBrand'],
  ['supplierCost', 'fbdChartDonutSupplier'],
].map(([dimension, titleKey]) => {
  const { rows, total } = buildDonutRows(props.distributions?.[dimension])
  const subtitle = dimension === 'supplierCost'
    ? t('fbdChartSubtitleSupplier').replace('{amount}', formatCurrency(total))
    : t('fbdChartSubtitleCount').replace('{n}', rows.length)
  return { dimension, title: t(titleKey), subtitle, rows, total }
}))
</script>

<style scoped>
.fbd-group {
  display: grid;
  gap: 12px;
}
.fbd-group--row {
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
}
</style>
