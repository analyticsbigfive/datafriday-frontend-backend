<template>
  <v-card variant="flat" class="pa-3 fbd-card fbd-surface">
    <div class="fbd-title">{{ title }}</div>
    <div class="fbd-subtitle mb-2">{{ loading ? "\u00a0" : subtitle }}</div>

    <FbChartState v-if="loading" kind="loading" :min-height="200" />
    <FbChartState v-else-if="error" kind="error" :min-height="200" />
    <FbChartState v-else-if="!rows.length" kind="empty" :min-height="200" />
    <template v-else>
      <div class="fbd-canvas" role="img" :aria-label="t('fbdChartDonutAria').replace('{title}', title)">
        <Doughnut :data="chartData" :options="chartOptions" />
      </div>
      <ul class="fbd-legend">
        <li v-for="r in rows" :key="r.key">
          <button
            type="button"
            class="fbd-row"
            :aria-label="t('fbdChartFilterOn').replace('{name}', r.label)"
            @click="$emit('toggle', r.key)"
          >
            <span class="fbd-dot" :style="{ background: r.color }" aria-hidden="true" />
            <span class="fbd-label" :title="r.label">{{ r.label }}</span>
            <span class="fbd-value">{{ formatCurrency(r.value) }}</span>
            <span class="fbd-share">{{ formatShare(r.value, total) }}</span>
          </button>
        </li>
      </ul>
      <button ref="allBtn" type="button" class="fbd-all" @click="dialog = true">
        {{ t('fbdChartShowAll').replace('{n}', rows.length) }}
      </button>
    </template>
    <!-- Hors du v-else : le dialogue survit au rechargement déclenché par un clic de ligne. -->
    <FbDistributionDialog
      :model-value="dialog"
      :title="title"
      :rows="rows"
      :total="total"
      @update:model-value="onDialog"
      @toggle="(k) => $emit('toggle', k)"
    />
  </v-card>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import { Doughnut } from 'vue-chartjs'
import { useTheme } from 'vuetify'
import { registerChartJs } from '@/lib/chartjs'
import { formatCurrency, formatShare } from '@/composables/useFormatters'
import { useI18n } from '@/i18n/useI18n'
import FbChartState from './FbChartState.vue'
import FbDistributionDialog from './FbDistributionDialog.vue'

registerChartJs()

const props = defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  // Lignes déjà construites par buildDonutRows ({ key, label, value, color }).
  rows: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
  loading: { type: Boolean, default: false },
  error: { type: Boolean, default: false },
})
const emit = defineEmits(['toggle'])

const { t } = useI18n()
const theme = useTheme()
const surfaceColor = computed(() => theme.current.value.colors.surface)
const dialog = ref(false)
const allBtn = ref(null)
// À la fermeture, le focus revient sur « Tout afficher » (le bouton peut avoir été remonté entre-temps).
function onDialog(open) {
  dialog.value = open
  if (!open) nextTick(() => allBtn.value?.focus())
}

const chartData = computed(() => ({
  labels: props.rows.map((r) => r.label),
  datasets: [{
    data: props.rows.map((r) => r.value),
    backgroundColor: props.rows.map((r) => r.color),
    borderColor: surfaceColor.value,
    borderWidth: 2,
  }],
}))

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 200 },
  cutout: '65%',
  onClick: (_e, elements) => {
    if (!elements || !elements.length) return
    const row = props.rows[elements[0].index]
    if (row) emit('toggle', row.key)
  },
  onHover: (event, elements) => {
    if (event?.native?.target) event.native.target.style.cursor = elements?.length ? 'pointer' : 'default'
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => `${ctx.label} : ${formatCurrency(ctx.parsed)} (${formatShare(ctx.parsed, props.total)})`,
      },
    },
  },
}))
</script>

<style scoped>
.fbd-card {
  height: 100%;
}
.fbd-title {
  font-size: var(--fs-base);
  font-weight: var(--fw-semibold);
}
.fbd-subtitle {
  font-size: var(--fs-sm);
  color: var(--fbd-muted);
}
.fbd-canvas {
  position: relative;
  width: 180px;
  height: 180px;
  margin: 8px auto;
}
.fbd-legend {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 160px;
  overflow-y: auto;
}
.fbd-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 40px;
  padding: 4px 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: var(--fs-sm);
  text-align: left;
}
.fbd-row:hover {
  background: var(--fbd-hover);
}
.fbd-row:focus-visible,
.fbd-all:focus-visible {
  outline: 2px solid var(--fbd-focus);
  outline-offset: 1px;
}
.fbd-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex: none;
}
.fbd-label {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.fbd-value {
  font-weight: var(--fw-semibold);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.fbd-share {
  min-width: 3.4rem;
  text-align: right;
  white-space: nowrap;
  color: var(--fbd-muted);
  font-variant-numeric: tabular-nums;
}
.fbd-all {
  display: block;
  min-height: 40px;
  margin: 2px auto 0;
  padding: 0 12px;
  background: none;
  border: 0;
  cursor: pointer;
  font-size: var(--fs-sm);
  color: var(--fbd-focus);
}
.fbd-all:hover {
  text-decoration: underline;
}
</style>
