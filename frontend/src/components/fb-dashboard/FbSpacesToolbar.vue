<template>
  <div class="fbt">
    <div class="fbt-title">
      <span class="fbt-name">{{ t('fbdMySpaces') }}</span>
      <span v-if="!(loading && !spaces.length)" class="fbt-count">{{ spaces.length }}</span>
      <v-tooltip v-if="spacesWithoutCost" location="top" :text="`${spacesWithoutCost} ${t('fbdSpacesWithoutCost')}`">
        <template #activator="{ props: tip }">
          <v-icon v-bind="tip" size="16" color="warning">mdi-alert-circle-outline</v-icon>
        </template>
      </v-tooltip>
    </div>

    <v-text-field
      v-model="search"
      :placeholder="t('fbdSearchSpaces')"
      prepend-inner-icon="mdi-magnify"
      density="compact"
      variant="outlined"
      rounded="pill"
      hide-details
      clearable
      class="fbt-search"
    />

    <v-select
      :model-value="filters.spaceTypes"
      :items="knownTypes"
      item-title="label"
      item-value="id"
      :label="t('fbdSpaceType')"
      multiple
      chips
      closable-chips
      density="compact"
      variant="outlined"
      rounded="pill"
      hide-details
      class="fbt-select"
      @update:model-value="(v) => emit('set-list', 'spaceTypes', v)"
    />

    <v-select
      :model-value="filters.spaceIds"
      :items="spaceItems"
      item-title="name"
      item-value="id"
      :label="t('fbdSpaceNames')"
      multiple
      chips
      closable-chips
      density="compact"
      variant="outlined"
      rounded="pill"
      hide-details
      class="fbt-select"
      @update:model-value="(v) => emit('set-list', 'spaceIds', v)"
    />

    <v-btn icon variant="text" size="default" :loading="loading" :title="t('fbdRefresh')" @click="emit('refresh')">
      <v-icon>mdi-refresh</v-icon>
    </v-btn>
  </div>
</template>

<script setup>
import { computed, ref, toRef } from 'vue'
import { useFbKnownItems } from '@/composables/fb-dashboard/useFbKnownItems'
import { useI18n } from '@/i18n/useI18n'

const props = defineProps({
  spaces: { type: Array, default: () => [] },
  spaceTypeFacets: { type: Array, default: () => [] },
  filters: { type: Object, required: true },
  spacesWithoutCost: { type: Number, default: 0 },
  loading: { type: Boolean, default: false },
})
const emit = defineEmits(['set-list', 'refresh'])
const { t } = useI18n()
const search = ref('')
// Les menus gardent les espaces et types déjà vus : la réponse filtrée n'en liste qu'une partie.
const knownSpaces = useFbKnownItems(toRef(props, 'spaces'), (s) => s.id)
const knownTypes = useFbKnownItems(toRef(props, 'spaceTypeFacets'), (f) => f.id)

// La recherche restreint les espaces proposés (et le compteur reste celui de la réponse).
const spaceItems = computed(() => {
  const q = (search.value || '').trim().toLowerCase()
  return q ? knownSpaces.value.filter((s) => s.name.toLowerCase().includes(q)) : knownSpaces.value
})
</script>

<style scoped>
.fbt { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 12px 16px; }
.fbt-title { display: flex; align-items: center; gap: 8px; }
.fbt-name { font-size: var(--fs-lg); font-weight: var(--fw-bold); }
.fbt-name::before { content: ''; display: inline-block; width: 4px; height: 18px; margin-right: 10px; vertical-align: -3px; border-radius: 2px; background: var(--fbd-accent); }
.fbt-count {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: var(--fbd-accent-text);
  background: var(--fbd-accent-soft);
  border-radius: 999px;
  padding: 1px 10px;
}
.fbt-search { flex: 1 1 200px; min-width: 180px; max-width: 320px; }
.fbt-select { flex: 1 1 200px; min-width: 180px; max-width: 320px; }
</style>
