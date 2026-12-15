<template>
  <div class="fbd">
    <FbKpiStrip
      :kpis="data?.kpis || {}"
      :active-key="kpiKey"
      :loading="loading"
      @select-kpi="(k) => (kpiKey = k)"
    />

    <div class="fbd-bar">
      <FbSpacesToolbar
        class="fbd-surface"
        :spaces="data?.spaces || []"
        :space-type-facets="data?.facets?.spaceTypes || []"
        :filters="filters"
        :spaces-without-cost="data?.meta?.spacesWithoutCost || 0"
        :loading="loading"
        @set-list="setList"
        @refresh="refresh"
      />
      <div class="fbd-bar-row">
        <v-btn
          size="small"
          variant="text"
          class="fbd-filters-toggle"
          :prepend-icon="filtersOpen ? 'mdi-chevron-double-left' : 'mdi-filter-variant'"
          :aria-expanded="filtersOpen"
          @click="toggleFilters"
        >
          {{ filtersOpen ? t('fbdFiltersHide') : t('fbdFiltersShow') }}
        </v-btn>
        <FbActiveFilterChips :filters="filters" :label-of="labelOf" @remove="toggle" @reset="reset" />
      </div>
    </div>

    <div v-if="error" class="fbd-error" role="alert">
      <span>{{ t('fbdLoadError') }}</span>
      <v-btn size="small" variant="text" @click="refresh">{{ t('fbdRetry') }}</v-btn>
    </div>

    <div class="fbd-cols" :class="{ 'fbd-cols--no-filters': !filtersOpen }">
      <div v-show="filtersOpen" class="fbd-col fbd-col--left">
        <FbFiltersPanel
          :filters="filters"
          :facets="data?.facets || {}"
          :distributions="data?.distributions || {}"
          :pending="(loading || !!error) && !data"
          @set-period="(p) => setPeriod(p)"
          @set-list="setList"
        />
      </div>
      <div class="fbd-col fbd-col--center">
        <FbMainChartArea
          :monthly="data?.monthly || []"
          :spaces="data?.spaces || []"
          :kpi-key="kpiKey"
          @update:kpi-key="(k) => (kpiKey = k)"
          :loading="loading"
          :error="!!error"
          @toggle-space="toggleSpace"
          @add-widget="onAddWidget"
        />
        <FbDimensionsRow
          class="fbd-dims"
          :distributions="data?.distributions || {}"
          :loading="loading"
          :error="!!error"
          @toggle-dimension="toggleDonut"
        />
      </div>
      <div class="fbd-col fbd-col--right">
        <FbDonutColumn
          :distributions="data?.distributions || {}"
          :loading="loading"
          :error="!!error"
          @toggle-dimension="toggleDonut"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import './fbDashboardTokens.css'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from '@/i18n/useI18n'
import { useFbDashboardFilters } from '@/composables/fb-dashboard/useFbDashboardFilters'
import { useFbDashboard } from '@/composables/fb-dashboard/useFbDashboard'
import { useFbFilterLabels } from '@/composables/fb-dashboard/useFbFilterLabels'
import { useFbFiltersPanel } from '@/composables/fb-dashboard/useFbFiltersPanel'
import FbKpiStrip from './FbKpiStrip.vue'
import FbSpacesToolbar from './FbSpacesToolbar.vue'
import FbFiltersPanel from './FbFiltersPanel.vue'
import FbActiveFilterChips from './FbActiveFilterChips.vue'
import FbMainChartArea from '@/components/fb-dashboard/charts/FbMainChartArea.vue'
import FbDonutColumn from '@/components/fb-dashboard/charts/FbDonutColumn.vue'
import FbDimensionsRow from '@/components/fb-dashboard/charts/FbDimensionsRow.vue'

const { t } = useI18n()
const { filters, apiParams, toggle, setList, toggleDonut, toggleSpace, setPeriod, reset } =
  useFbDashboardFilters({ route: useRoute(), router: useRouter() })
const { data, loading, error, load, refresh } = useFbDashboard(apiParams)
const labelOf = useFbFilterLabels(data)
const kpiKey = ref('totalRevenue')
const { filtersOpen, toggleFilters } = useFbFiltersPanel()


// TODO: comportement du bouton « + » (ajout de widget) à définir avec Bertrand. Ignoré pour l'instant.
function onAddWidget() {}

onMounted(load)
</script>

<style scoped>
.fbd {
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: calc(100vh - 64px);
  padding: 12px 16px;
  box-sizing: border-box;
}
.fbd-bar { display: flex; flex-direction: column; gap: 8px; }
.fbd-bar-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
.fbd-bar-row :deep(.fbc) { flex: 1; min-width: 0; }
.fbd-filters-toggle { flex-shrink: 0; }
.fbd-error {
  position: fixed;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 20;
  max-width: calc(100vw - 32px);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  background: var(--fbd-surface);
  border: 1px solid var(--fbd-danger);
  border-radius: var(--fbd-radius);
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.18);
  color: var(--fbd-danger);
  font-size: var(--fs-base);
}
.fbd-cols {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr) 320px;
  gap: 12px;
  flex: 1;
  min-height: 0;
}
.fbd-cols--no-filters { grid-template-columns: minmax(0, 1fr) 320px; }
.fbd-col { min-height: 0; overflow-y: auto; }
.fbd-col--center { display: flex; flex-direction: column; gap: 12px; }
.fbd-col--center > * { flex-shrink: 0; }
@media (max-width: 1100px) {
  .fbd { height: auto; }
  .fbd-cols { grid-template-columns: minmax(0, 1fr); }
  .fbd-col { overflow-y: visible; }
}
</style>
