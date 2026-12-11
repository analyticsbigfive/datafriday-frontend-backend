<template>
  <div class="fbk" role="tablist">
    <button
      v-for="card in cards"
      :key="card.key"
      type="button"
      class="fbk-card fbd-surface"
      :class="{ 'fbk-card--active': card.key === activeKey, 'fbk-card--loading': loading }"
      role="tab"
      :aria-selected="card.key === activeKey"
      @click="emit('select-kpi', card.key)"
    >
      <span class="fbk-head">
        <span class="fbk-icon" :style="{ background: card.iconBg }">
          <component :is="card.icon" :size="14" :color="card.color" />
        </span>
        <span class="fbk-label">{{ card.label }}</span>
        <v-tooltip v-if="card.missing && !card.pending" location="top" :text="card.hint">
          <template #activator="{ props: tip }">
            <v-icon v-bind="tip" size="16" class="fbk-info">mdi-information-outline</v-icon>
          </template>
        </v-tooltip>
      </span>
      <span v-if="card.pending" class="fbk-skel" aria-hidden="true" />
      <span v-else class="fbk-value" :style="{ color: card.missing ? undefined : card.color }">{{ card.text }}</span>
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { Banknote, Coins, Percent, TrendingUp } from 'lucide-vue-next'
import { useI18n } from '@/i18n/useI18n'
import { formatCurrency, formatPercent } from '@/composables/useFormatters'

const props = defineProps({
  kpis: { type: Object, default: () => ({}) },
  activeKey: { type: String, default: 'totalRevenue' },
  loading: { type: Boolean, default: false },
})
const emit = defineEmits(['select-kpi'])
const { t } = useI18n()

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

const cards = computed(() => {
  const k = props.kpis || {}
  const money = (v) => (isNum(v) ? formatCurrency(v) : t('fbdNotAvailable'))
  // Premier chargement : pas encore de valeur, un squelette remplace « N/D » (qui dirait « sans donnée »).
  const pend = (v) => props.loading && !isNum(v)
  return [
    { key: 'totalRevenue', label: t('fbdTotalRevenue'), color: 'var(--fbd-kpi-revenue)', iconBg: 'color-mix(in srgb, var(--fbd-kpi-revenue) 14%, transparent)', icon: TrendingUp,
      text: money(k.totalRevenue), missing: !isNum(k.totalRevenue), pending: pend(k.totalRevenue), hint: '' },
    { key: 'netRevenue', label: t('fbdNetRevenue'), color: 'var(--fbd-kpi-net)', iconBg: 'color-mix(in srgb, var(--fbd-kpi-net) 14%, transparent)', icon: Banknote,
      text: money(k.netRevenue), missing: !isNum(k.netRevenue), pending: pend(k.netRevenue), hint: t('fbdNetUnavailable') },
    { key: 'totalCost', label: t('fbdTotalCost'), color: 'var(--fbd-kpi-cost)', iconBg: 'color-mix(in srgb, var(--fbd-kpi-cost) 14%, transparent)', icon: Coins,
      text: money(k.totalCost), missing: !isNum(k.totalCost), pending: pend(k.totalCost), hint: t('fbdCostUnavailable') },
    { key: 'marginPct', label: t('fbdMargin'), color: 'var(--fbd-kpi-margin)', iconBg: 'color-mix(in srgb, var(--fbd-kpi-margin) 14%, transparent)', icon: Percent,
      text: isNum(k.marginPct) ? formatPercent(k.marginPct) : t('fbdNotAvailable'), missing: !isNum(k.marginPct), pending: pend(k.marginPct), hint: t('fbdMarginUnavailable') },
  ]
})
</script>

<style scoped>
.fbk { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.fbk-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 40px;
  padding: 14px 16px;
  text-align: left;
  color: var(--fbd-text);
  cursor: pointer;
  transition: border-color .15s ease, box-shadow .15s ease;
}
.fbk-card:hover { border-color: var(--fbd-accent); }
.fbk-card:disabled { cursor: default; }
.fbk .fbk-card--active { border-color: var(--fbd-accent); box-shadow: 0 0 0 2px var(--fbd-accent-soft); }
.fbk-card--loading { opacity: .7; }
.fbk-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.fbk-icon { display: inline-flex; padding: 5px; border-radius: 8px; flex-shrink: 0; }
.fbk-label { font-size: var(--fs-base); font-weight: var(--fw-semibold); color: var(--fbd-muted); min-width: 0; }
.fbk-info { color: var(--fbd-muted); flex-shrink: 0; }
.fbk-skel { display: block; height: 1.2em; width: 60%; margin: 4px 0; border-radius: 6px; background: var(--fbd-hover); }
.fbk-value { font-size: var(--fs-xl); font-weight: var(--fw-bold); font-variant-numeric: tabular-nums; }
@media (max-width: 960px) { .fbk { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
