<template>
  <v-card variant="flat" class="pa-3 fbd-surface">
    <FbMainChartHeader
      :title="reportTitle"
      :report="report"
      :reports="reportOptions"
      :cumulative="cumulative"
      @update:report="onReport"
      @update:cumulative="cumulative = $event"
      @add-widget="$emit('add-widget')"
    />

    <FbChartState v-if="loading" kind="loading" :min-height="260" />
    <FbChartState v-else-if="error" kind="error" :min-height="260" />
    <FbChartState v-else-if="!series.hasData" kind="empty" :min-height="260" />
    <template v-else>
      <FbMainChartBody
        :series="series"
        :label-of="labelOf"
        :color-of="datasetColor"
        :format="format"
        :aria-label="ariaLabel"
        @toggle-space="$emit('toggle-space', $event)"
      />
      <FbMainChartSrTable
        :caption="t('fbdChartTableCaption').replace('{title}', reportTitle)"
        :month-labels="monthLabels"
        :datasets="tableDatasets"
        :format="format"
      />
      <FbMainChartLegend
        :spaces="knownSpaces"
        :active-ids="activeSpaceIds"
        :color-of="colorOf"
        :series-key="seriesKey"
        @toggle-space="$emit('toggle-space', $event)"
      />
    </template>
  </v-card>
</template>

<script setup>
import { computed, ref, watch, toRef } from 'vue'
import { useTheme } from 'vuetify'
import { useI18n } from '@/i18n/useI18n'
import { useFbKnownItems } from '@/composables/fb-dashboard/useFbKnownItems'
import { useFbSpaceColors } from '@/composables/fb-dashboard/charts/useFbSpaceColors'
import { buildMonthlySeries, reportForKpi, kpiForReport, FB_REPORTS } from '@/composables/fb-dashboard/charts/useFbMonthlySeries'
import { formatMonthLabel, makeValueFormatter } from '@/composables/fb-dashboard/charts/useFbChartFormat'
import FbMainChartHeader from './FbMainChartHeader.vue'
import FbMainChartBody from './FbMainChartBody.vue'
import FbMainChartLegend from './FbMainChartLegend.vue'
import FbMainChartSrTable from './FbMainChartSrTable.vue'
import FbChartState from './FbChartState.vue'

const props = defineProps({
  monthly: { type: Array, default: () => [] },
  spaces: { type: Array, default: () => [] },
  kpiKey: { type: String, default: 'totalRevenue' },
  loading: { type: Boolean, default: false },
  error: { type: Boolean, default: false },
})
const emit = defineEmits(['toggle-space', 'add-widget', 'update:kpi-key'])

const { t } = useI18n()
// Légende : tous les espaces déjà vus (l'API ne renvoie que ceux du filtre), couleurs stables par id.
const knownSpaces = useFbKnownItems(toRef(props, 'spaces'), (s) => s.id)
const { colorOf } = useFbSpaceColors(knownSpaces)
const activeSpaceIds = computed(() => (props.spaces.length === knownSpaces.value.length ? null : props.spaces.map((s) => s.id)))

const theme = useTheme()
// Series RH et Matiere : couleurs du theme (secondary / error), distinctes des couleurs d'espace.
const costColors = computed(() => ({ hr: theme.current.value.colors.secondary, material: theme.current.value.colors.error }))
const REPORT_KEYS = {
  revenue: 'fbdChartReportRevenue',
  net: 'fbdChartReportNet',
  cost: 'fbdChartReportCost',
  margin: 'fbdChartReportMargin',
}

// Le rapport suit le KPI choisi, mais peut être changé localement (jusqu'au prochain changement de KPI).
const report = ref(reportForKpi(props.kpiKey))
watch(() => props.kpiKey, (k) => { report.value = reportForKpi(k) })
const cumulative = ref(false)
// Le choix dans le menu remonte au parent pour que le KPI marqué suive le rapport affiché.
function onReport(r) {
  report.value = r
  emit('update:kpi-key', kpiForReport(r))
}

const reportOptions = computed(() => FB_REPORTS.map((r) => ({ value: r, title: t(REPORT_KEYS[r]) })))
const reportTitle = computed(() => t(REPORT_KEYS[report.value]))
const ariaLabel = computed(() => t('fbdChartAria').replace('{title}', reportTitle.value))

const series = computed(() =>
  buildMonthlySeries({
    monthly: props.monthly,
    spaces: props.spaces,
    report: report.value,
    cumulative: cumulative.value,
  }),
)

const format = computed(() => makeValueFormatter(series.value.unit, t('fbdChartNoValue')))
const monthLabels = computed(() => series.value.months.map(formatMonthLabel))

function labelOf(d) {
  if (d.key === 'hr') return t('fbdChartSeriesHr')
  if (d.key === 'material') return t('fbdChartSeriesMaterial')
  return d.label
}
function datasetColor(d) {
  return d.spaceId != null ? colorOf(d.spaceId) : costColors.value[d.key]
}
const tableDatasets = computed(() => series.value.datasets.map((d) => ({ ...d, label: labelOf(d) })))
const seriesKey = computed(() =>
  report.value === 'cost'
    ? series.value.datasets.map((d) => ({ key: d.key, label: labelOf(d), color: costColors.value[d.key] }))
    : [],
)
</script>
