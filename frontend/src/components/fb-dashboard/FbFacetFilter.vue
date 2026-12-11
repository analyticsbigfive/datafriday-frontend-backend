<template>
  <!-- Liste de cases d'une facette {id,label,count} : habille CheckboxListFilter (Analyse). -->
  <CheckboxListFilter
    :label="label"
    :items="ids"
    :model-value="modelValue"
    :counts="counts"
    :label-fn="labelFn"
    @update:model-value="(v) => emit('update:modelValue', v)"
  />
</template>

<script setup>
import { computed } from 'vue'
import CheckboxListFilter from '@/components/space-workspace/analyse/filters/CheckboxListFilter.vue'

const props = defineProps({
  label: { type: String, default: '' },
  facets: { type: Array, default: () => [] },
  modelValue: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue'])

const ids = computed(() => props.facets.map((f) => f.id))
const byId = computed(() => new Map(props.facets.map((f) => [f.id, f])))
const counts = computed(() => {
  if (!props.facets.some((f) => f.count != null)) return null
  return new Map(props.facets.map((f) => [f.id, f.count]))
})
const labelFn = (id) => byId.value.get(id)?.label ?? id
</script>
