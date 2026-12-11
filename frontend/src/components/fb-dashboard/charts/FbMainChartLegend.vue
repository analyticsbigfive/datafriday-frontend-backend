<template>
  <div class="fbc-legend" role="group" :aria-label="t('fbdChartLegendSpaces')">
    <ul v-if="seriesKey.length" class="fbc-series-key">
      <li v-for="s in seriesKey" :key="s.key">
        <span class="fbc-swatch" :style="{ background: s.color }" aria-hidden="true" />
        {{ s.label }}
      </li>
    </ul>
    <button
      v-for="s in spaces"
      :key="s.id"
      type="button"
      class="fbc-chip fbd-hit"
      :class="{ 'fbc-chip--off': !isActive(s.id) }"
      :aria-pressed="isActive(s.id)"
      :aria-label="t('fbdChartToggleSpace').replace('{name}', s.name) + (isActive(s.id) ? '' : ', ' + t('fbdChartLegendInactive'))"
      @click="$emit('toggle-space', s.id)"
    >
      <span class="fbc-swatch" :style="{ background: colorOf(s.id) }" aria-hidden="true" />
      <span class="fbc-chip-label">{{ s.name }}</span>
    </button>
  </div>
</template>

<script setup>
import { useI18n } from '@/i18n/useI18n'

const props = defineProps({
  spaces: { type: Array, required: true },
  // Ids des espaces présents dans la réponse courante ; null = tous actifs.
  activeIds: { type: Array, default: null },
  colorOf: { type: Function, required: true },
  // Cas du rapport Coût : clé RH / Matière, non cliquable.
  seriesKey: { type: Array, default: () => [] },
})
defineEmits(['toggle-space'])

const { t } = useI18n()
const isActive = (id) => !props.activeIds || props.activeIds.includes(id)
</script>

<style scoped>
.fbc-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 8px;
  margin-top: 8px;
  align-items: center;
}
.fbc-series-key {
  display: flex;
  gap: 10px;
  list-style: none;
  padding: 0 8px 0 0;
  margin: 0;
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
}
.fbc-series-key li {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.fbc-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 3px 12px;
  border: 1px solid var(--fbd-border);
  border-radius: 999px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: var(--fs-sm);
}
.fbc-chip--off { color: var(--fbd-muted); }
.fbc-chip--off .fbc-swatch { opacity: 0.45; }
.fbc-chip:hover {
  background: var(--fbd-hover);
}
.fbc-chip:focus-visible {
  outline: 2px solid var(--fbd-focus);
  outline-offset: 2px;
}
.fbc-chip-label {
  overflow-wrap: anywhere;
  text-align: left;
}
.fbc-swatch {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  flex: none;
}
</style>
