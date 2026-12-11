<template>
  <div class="fbd-group" :class="`fbd-group--${layout}`">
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
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from '@/i18n/useI18n'
import { buildDonutRows } from '@/composables/fb-dashboard/charts/useFbDonutRows'
import FbDonutCard from './FbDonutCard.vue'

// Colonne droite : Type d'article et Catégorie d'article.
const props = defineProps({
  distributions: { type: Object, default: () => ({}) },
  loading: { type: Boolean, default: false },
  error: { type: Boolean, default: false },
  layout: { type: String, default: 'column' }, // 'column' | 'row'
})
defineEmits(['toggle-dimension'])

const { t } = useI18n()

const dims = computed(() => [
  ['articleType', 'fbdChartDonutType'],
  ['articleCategory', 'fbdChartDonutCategory'],
].map(([dimension, titleKey]) => {
  const { rows, total } = buildDonutRows(props.distributions?.[dimension])
  return {
    dimension,
    title: t(titleKey),
    subtitle: t('fbdChartSubtitleCount').replace('{n}', rows.length),
    rows,
    total,
  }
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
