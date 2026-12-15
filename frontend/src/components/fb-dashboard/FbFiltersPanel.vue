<template>
  <aside class="fbp fbd-surface">
    <FbFilterSection :title="t('fbdDates')" default-open class="fbp-first">
      <v-select
        :model-value="filters.preset"
        :items="presetItems"
        item-title="title"
        item-value="value"
        density="compact"
        variant="outlined"
        hide-details
        @update:model-value="(v) => emit('set-period', v)"
      />
    </FbFilterSection>

    <FbFilterSection
      :title="t('fbdSectionEvent')"
      :count="eventCount"
      default-open
    >
      <div v-if="pending" class="fbp-skel" aria-hidden="true"><span v-for="n in 9" :key="n" /></div>
      <template v-else>
        <FbFacetFilter
          :label="t('fbdEventCategory')"
          :facets="facets.eventCategories || []"
          :model-value="filters.eventCategoryIds"
          @update:model-value="(v) => emit('set-list', 'eventCategoryIds', v)"
        />
        <FbFacetFilter
          :label="t('fbdEventType')"
          :facets="facets.eventTypes || []"
          :model-value="filters.eventTypeIds"
          @update:model-value="(v) => emit('set-list', 'eventTypeIds', v)"
        />
        <FbFacetFilter
          :label="t('fbdEventSubcategory')"
          :facets="facets.eventSubcategories || []"
          :model-value="filters.eventSubcategoryIds"
          @update:model-value="(v) => emit('set-list', 'eventSubcategoryIds', v)"
        />
      </template>
    </FbFilterSection>

    <FbFilterSection
      v-for="sec in sections"
      :key="sec.title"
      :title="sec.title"
      :count="sec.count"
    >
      <FbFacetFilter
        v-for="g in sec.groups"
        :key="g.key"
        :label="g.label"
        :facets="g.facets"
        :model-value="filters[g.key]"
        @update:model-value="(v) => emit('set-list', g.key, v)"
      />
    </FbFilterSection>
  </aside>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from '@/i18n/useI18n'
import { DATE_RANGE_PRESETS, PRESET_I18N_KEYS } from '@/constants/dateRangePresets'
import FbFacetFilter from './FbFacetFilter.vue'
import FbFilterSection from './FbFilterSection.vue'

const props = defineProps({
  filters: { type: Object, required: true },
  facets: { type: Object, default: () => ({}) },
  distributions: { type: Object, default: () => ({}) },
  // Premier chargement : les facettes ne sont pas encore connues (pas de « Aucun résultat » trompeur).
  pending: { type: Boolean, default: false },
})
const emit = defineEmits(['set-period', 'set-list'])
const { t } = useI18n()

const presetItems = computed(() =>
  DATE_RANGE_PRESETS.map((p) => ({ value: p.value, title: t(PRESET_I18N_KEYS[p.value]) })),
)

// Les listes Type, Catégorie, Marque... viennent des distributions (clé, libellé).
const asFacets = (list) => (list || []).map((d) => ({ id: d.key, label: d.label }))

const eventCount = computed(
  () =>
    (props.filters.eventCategoryIds?.length || 0)
    + (props.filters.eventTypeIds?.length || 0)
    + (props.filters.eventSubcategoryIds?.length || 0),
)

const sections = computed(() => {
  const f = props.filters
  const d = props.distributions
  return [
    {
      title: t('fbdSectionTypeCategory'),
      count: f.articleTypes.length + f.articleCategories.length,
      groups: [
        { key: 'articleTypes', label: t('fbdArticleType'), facets: asFacets(d.articleType) },
        { key: 'articleCategories', label: t('fbdArticleCategory'), facets: asFacets(d.articleCategory) },
      ],
    },
    {
      title: t('fbdSectionBrandIndustrial'),
      count: f.brandIds.length + f.industrialIds.length + f.supplierIds.length,
      groups: [
        { key: 'brandIds', label: t('fbdBrand'), facets: asFacets(d.brand) },
        { key: 'industrialIds', label: t('fbdIndustrial'), facets: asFacets(d.industrial) },
        { key: 'supplierIds', label: t('fbdSupplier'), facets: asFacets(d.supplierCost) },
      ],
    },
  ]
})
</script>

<style scoped>
.fbp { padding: 12px 16px 16px; }
/* 1re section : pas de filet ni de marge au-dessus. */
.fbp :deep(.fbp-first) { border-top: 0; margin-top: 0; }
.fbp-skel { display: flex; flex-direction: column; gap: 14px; margin: 16px 0; }
.fbp-skel span { display: block; height: 14px; border-radius: 6px; background: var(--fbd-hover); }
.fbp-skel span:nth-child(3n + 1) { width: 55%; }
</style>
