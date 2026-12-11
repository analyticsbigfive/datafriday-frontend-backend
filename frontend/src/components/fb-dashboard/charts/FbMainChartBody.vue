<template>
  <div class="fbc-body">
    <Bar :data="chartData" :options="chartOptions" role="img" :aria-label="ariaLabel" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { Bar } from 'vue-chartjs'
import { useTheme } from 'vuetify'
import { registerChartJs } from '@/lib/chartjs'
import { formatMonthLabel } from '@/composables/fb-dashboard/charts/useFbChartFormat'

registerChartJs()

const props = defineProps({
  series: { type: Object, required: true },
  // Libellé et couleur résolus par le parent (i18n RH/Matière, couleur stable d'espace).
  labelOf: { type: Function, required: true },
  colorOf: { type: Function, required: true },
  format: { type: Function, required: true },
  ariaLabel: { type: String, default: '' },
})
const emit = defineEmits(['toggle-space'])

const theme = useTheme()
const isDark = computed(() => !!theme.global.current.value.dark)
const surfaceColor = computed(() => theme.current.value.colors.surface)

const chartData = computed(() => ({
  labels: props.series.months.map(formatMonthLabel),
  datasets: props.series.datasets.map((d) => ({
    label: props.labelOf(d),
    data: d.data,
    backgroundColor: props.colorOf(d),
    borderColor: surfaceColor.value,
    borderWidth: 1,
  })),
}))

function datasetUnderPointer(chart, event) {
  const hit = chart?.getElementsAtEventForMode(event, 'nearest', { intersect: true }, false)
  return hit && hit.length ? props.series.datasets[hit[0].datasetIndex] : null
}

const chartOptions = computed(() => {
  const text = theme.current.value.colors['on-surface']
  const grid = isDark.value ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)'
  const stacked = props.series.stacked
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 200 },
    interaction: { mode: 'index', intersect: false },
    // Le mode du tooltip est « index » (tous les segments du mois) : on cherche donc le segment
    // réellement sous le pointeur, sinon le clic retomberait toujours sur le premier espace.
    onClick: (e, _elements, chart) => {
      const ds = datasetUnderPointer(chart, e)
      if (ds && ds.spaceId != null) emit('toggle-space', ds.spaceId)
    },
    onHover: (event, _elements, chart) => {
      if (!event?.native?.target) return
      const ds = datasetUnderPointer(chart, event)
      event.native.target.style.cursor = ds && ds.spaceId != null ? 'pointer' : 'default'
    },
    scales: {
      x: { stacked, grid: { display: false }, ticks: { color: text } },
      y: {
        stacked,
        grid: { color: grid },
        ticks: { color: text, callback: (v) => props.format(v) },
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx) => `${ctx.dataset.label} : ${props.format(ctx.parsed.y)}`,
        },
      },
    },
  }
})
</script>

<style scoped>
.fbc-body {
  position: relative;
  width: 100%;
  height: 320px;
}
@media (max-width: 600px) {
  .fbc-body {
    height: 260px;
  }
}
</style>
