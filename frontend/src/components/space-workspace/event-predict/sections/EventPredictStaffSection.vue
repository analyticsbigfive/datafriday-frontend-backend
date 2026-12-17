<template>
  <div class="eps-root">
    <!-- État vide : pas encore de lignes → CTA générer -->
    <div v-if="!fetching && !elements.length" class="eps-empty">
      <p class="eps-empty-text">{{ t('epsEmptyHint') }}</p>
      <button class="eps-generate-btn" :disabled="saving" @click="onGenerate">
        <v-icon size="16" class="mr-1">mdi-account-multiple-plus-outline</v-icon>
        {{ t('epsGenerate') }}
      </button>
      <p v-if="generateError" class="eps-error">{{ generateError }}</p>
      <!-- BUG-316-01 : un goal TPE absent bloque la génération (400 backend)
           alors que la pill réglages RH n'était rendue que lorsqu'il existait
           déjà des lignes — l'état vide n'offrait aucun accès aux Settings RH.
           Même pill + même drawer que la toolbar (le drawer est déjà rendu à
           la racine, hors du v-else). -->
      <div v-if="settings" class="eps-empty-settings">
        <span class="ep-revenue-pill eps-settings-pill">
          <span class="ep-revenue-label">{{ t('epsGoalTpe') }}</span>
          <strong>{{ settings.goalTpe != null ? eur(settings.goalTpe) : '—' }}</strong>
          <span class="ep-revenue-label eps-settings-sep">{{ t('epsStaffPerZone') }}</span>
          <strong>{{ settings.staffPerZoneManager ?? '—' }}</strong>
        </span>
        <button
          type="button" class="eps-settings-link" :title="t('epsEditSettings')"
          :disabled="!settings?.spaceId" @click="openSettingsDrawer"
        >
          <v-icon size="15">mdi-cog-outline</v-icon>
        </button>
      </div>
      <p v-if="settingsError" class="eps-error">{{ settingsError }}</p>
      <!-- Génération résolue mais 0 ligne créée : sans ce bandeau, le clic est
           indiscernable d'un no-op (BUG-258-01). Les warnings backend expliquent la cause. -->
      <v-alert
        v-if="!generateError && hasGeneratedOnce"
        type="warning"
        variant="tonal"
        density="comfortable"
        class="eps-empty-alert"
      >
        <strong>{{ t('epsGenerateEmptyTitle') }}</strong>
        <template v-if="warnings.length">
          <div v-for="w in warnings" :key="w.code">{{ w.message || w.code }}</div>
        </template>
        <template v-else>{{ t('epsGenerateEmptyText') }}</template>
        <div v-if="needsRole" class="mt-2"><StaffCreateRoleCta @saved="loadRoles" /></div>
      </v-alert>
    </div>

    <div v-else-if="fetching && !elements.length" class="eps-empty">
      <p class="eps-empty-text">{{ t('epsLoading') }}</p>
    </div>

    <template v-else>
      <div class="eps-toolbar">
        <button class="eps-generate-btn eps-generate-btn--ghost" :disabled="saving" @click="onGenerate">
          <v-icon size="15" class="mr-1">mdi-refresh</v-icon>
          {{ t('epsRegenerate') }}
        </button>
        <StaffCreateRoleCta v-if="needsRole" @saved="loadRoles" />
        <span v-if="warnings.length" class="eps-warning-chip" :title="warningTitle">
          <v-icon size="13">mdi-alert</v-icon> {{ warnings.length }}
        </span>
      </div>
      <!-- Miroir de l'état vide : une erreur de (re)génération doit aussi être
           visible quand des lignes existent déjà (BUG-258-01). -->
      <p v-if="generateError" class="eps-error">{{ generateError }}</p>
      <!-- Lignes sans rôle : taux et coût à 0. Sans ce bandeau, le seul signal était un badge
           orange et un avertissement de génération facilement manqués. -->
      <v-alert
        v-if="rolelessCount"
        type="warning"
        variant="tonal"
        density="comfortable"
        class="eps-empty-alert"
      >
        <strong>{{ rolelessCount }}</strong>
        {{ canRegenerateRoles ? t('epsNoRoleBannerStale') : t('epsNoRoleBanner') }}
        <div v-if="canRegenerateRoles" class="mt-2">
          <button class="eps-generate-btn eps-generate-btn--ghost" :disabled="saving" @click="onGenerate">
            <v-icon size="15" class="mr-1">mdi-refresh</v-icon>
            {{ t('epsRegenerate') }}
          </button>
        </div>
        <div v-else-if="needsRole" class="mt-2"><StaffCreateRoleCta @saved="loadRoles" /></div>
      </v-alert>

      <!-- Une carte par PDV, calquée sur ep-shop-card (EventPredictMenusSection) -->
      <div v-for="el in elements" :key="el.elementId" class="ep-shop-card">
        <div class="ep-shop-card-header">
          <div class="ep-shop-card-grid">
            <div class="ep-shop-card-main">
              <div class="ep-shop-card-image">{{ initials(el.elementName) }}</div>
              <div class="ep-shop-card-content">
                <div class="ep-shop-card-title-row">
                  <div class="min-w-0">
                    <span class="ep-shop-card-title">{{ el.elementName }}</span>
                    <div class="ep-shop-card-subtitle">
                      {{ t('epsPeakTx') }} : <strong>{{ el.peakTxParMin ?? 0 }}</strong>
                    </div>
                  </div>
                  <div class="ep-shop-card-revenue">
                    <span class="ep-revenue-pill">
                      <span class="ep-revenue-label">{{ t('epsPredicted') }}</span>
                      <strong>{{ eur(el.predictedCost) }}</strong>
                    </span>
                    <span class="ep-revenue-pill ep-revenue-pill-adjusted">
                      <span class="ep-revenue-label">{{ t('epsAdjusted') }}</span>
                      <strong>{{ eur(el.adjustedCost) }}</strong>
                    </span>
                  </div>
                </div>
                <div class="ep-shop-adjustment">
                  <div class="ep-shop-adjustment-row">
                    <span class="ep-shop-slider-label">
                      {{ t('epsShopWindow') }} : {{ fmtTime(bounds.min) }} – {{ fmtTime(bounds.max) }}
                    </span>
                    <button class="eps-add-btn" :disabled="saving" @click="onAddLine(el.elementId)">
                      <v-icon size="15" class="mr-1">mdi-plus</v-icon>
                      {{ t('epsAddStaff') }}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Lignes staff (§3.3) : checkbox / rôle / fournisseur / nom / taux / slider / total -->
        <div class="ep-staff-lines">
          <div
            v-for="line in el.lines"
            :key="line.id"
            class="ep-menu-item-row"
            :class="{ 'is-disabled': !draft(line.id).enabled }"
          >
            <input
              type="checkbox"
              class="ep-line-check"
              :checked="draft(line.id).enabled"
              :aria-label="t('epsToggleLine')"
              @change="setField(line, 'enabled', $event.target.checked)"
            />

            <StaffRoleSelect
              v-if="line.source === 'MANUAL'"
              :model-value="line.roleId"
              :roles="roles"
              :disabled="saving"
              @update:model-value="onRoleChange(line, $event)"
            />
            <span
              v-else class="ep-role-badge" :class="{ 'role-warn': !line.roleId }"
              :title="line.roleId ? undefined : t('epsNoRoleLineHint')"
            >
              {{ line.roleName || line.algoKey || t('epsRoleMissing') }}
            </span>
            <span v-if="line.source === 'MANUAL'" class="eps-manual-tag">{{ t('epsManual') }}</span>

            <div class="ep-line-field">
              <label>{{ t('epsSupplier') }}</label>
              <select
                class="ep-line-select"
                :value="draft(line.id).supplierType || 'AGENCY'"
                @change="onSupplierTypeChange(line, $event.target.value)"
              >
                <option value="CDI">{{ t('epsInternalCdi') }}</option>
                <option value="CDD">{{ t('epsInternalCdd') }}</option>
                <option value="AGENCY">{{ t('epsAgency') }}</option>
                <option value="FREELANCE">{{ t('epsFreelance') }}</option>
                <option value="OTHER">{{ t('epsOtherContract') }}</option>
              </select>
            </div>

            <div class="ep-line-field">
              <label>{{ t('epsName') }}</label>
              <select
                v-if="isInternal(line) && personsFor(line).length"
                class="ep-line-select ep-line-name"
                :value="draft(line.id).personId || ''"
                @change="onPersonChange(line, $event.target.value)"
              >
                <option value="" disabled>—</option>
                <option v-for="p in personsFor(line)" :key="p.id" :value="p.id">
                  {{ p.firstName }} {{ p.lastName }}
                </option>
              </select>
              <input
                v-else
                type="text"
                class="ep-line-input ep-line-name"
                :value="draft(line.id).personLabel || ''"
                @input="setField(line, 'personLabel', $event.target.value)"
              />
            </div>

            <div class="ep-line-field">
              <label>{{ t('epsRate') }}</label>
              <NumberField
                :decimals="2" :min="0" pad grouping :empty-value="0"
                class="ep-line-input ep-line-rate"
                :model-value="draft(line.id).hourlyRate"
                @change="setField(line, 'hourlyRate', $event)"
              />
            </div>

            <div class="ep-line-field ep-line-slider">
              <label>{{ t('epsSchedule') }}</label>
              <div class="dr">
                <div class="dr-track"></div>
                <div
                  class="dr-range"
                  :style="rangeStyle(draft(line.id).startMin, draft(line.id).endMin)"
                ></div>
                <input
                  type="range" :min="bounds.min" :max="bounds.max" :step="STEP"
                  :value="draft(line.id).startMin"
                  :aria-label="t('epsStart')"
                  @input="onSlider(line, 'startMin', Number($event.target.value))"
                />
                <input
                  type="range" :min="bounds.min" :max="bounds.max" :step="STEP"
                  :value="draft(line.id).endMin"
                  :aria-label="t('epsEnd')"
                  @input="onSlider(line, 'endMin', Number($event.target.value))"
                />
              </div>
              <div class="ep-line-times">
                <span>{{ fmtTime(draft(line.id).startMin) }}</span>
                <span>{{ durationLabel(line) }}</span>
                <span>{{ fmtTime(draft(line.id).endMin) }}</span>
              </div>
            </div>

            <span class="ep-line-total">{{ eur(lineTotal(line)) }}</span>

            <button
              v-if="line.source === 'MANUAL'"
              class="eps-del-btn"
              :aria-label="t('epsDeleteLine')"
              :disabled="saving"
              @click="onRemoveLine(line)"
            >
              <v-icon size="14">mdi-trash-can-outline</v-icon>
            </button>
          </div>
        </div>
      </div>

      <!-- Totaux event + RZ (§5 : coûtEvent = Σ pdv + coût RZ) -->
      <div v-if="totals" class="eps-totals">
        <span class="ep-revenue-pill">
          <span class="ep-revenue-label">{{ t('epsEventPredicted') }}</span>
          <strong>{{ eur(totals.predictedCost) }}</strong>
        </span>
        <span class="ep-revenue-pill ep-revenue-pill-adjusted">
          <span class="ep-revenue-label">{{ t('epsEventAdjusted') }}</span>
          <strong>{{ eur(totals.adjustedCost) }}</strong>
        </span>
        <span class="ep-revenue-pill">
          <span class="ep-revenue-label">RZ</span>
          <strong>{{ totals.zoneManagers }} × {{ eur(totals.zoneManagerRate) }}/h</strong>
        </span>
        <!-- RH-2 : réglages RH résolus pour cet espace (renvoyés par GET
             /events/:id/staffing). Édition inline via HrSpaceEditDrawer (même
             composant que la page RH Settings) plutôt qu'une navigation. -->
        <span v-if="settings" class="ep-revenue-pill eps-settings-pill">
          <span class="ep-revenue-label">{{ t('epsGoalTpe') }}</span>
          <strong>{{ settings.goalTpe != null ? eur(settings.goalTpe) : '—' }}</strong>
          <span class="ep-revenue-label eps-settings-sep">{{ t('epsStaffPerZone') }}</span>
          <strong>{{ settings.staffPerZoneManager ?? '—' }}</strong>
        </span>
        <button
          type="button" class="eps-settings-link" :title="t('epsEditSettings')"
          :disabled="!settings?.spaceId" @click="openSettingsDrawer"
        >
          <v-icon size="15">mdi-cog-outline</v-icon>
        </button>
      </div>
      <p v-if="settingsError" class="eps-error">{{ settingsError }}</p>
    </template>

    <HrSpaceEditDrawer
      v-model="settingsDrawerOpen"
      :space="settingsSpace"
      :initial="{ goalPerTpe: settings?.goalTpe ?? null, staffPerZoneManager: settings?.staffPerZoneManager ?? null }"
      @submit="onSettingsSubmit"
    />
  </div>
</template>

<script setup>
/**
 * Onglet « Staff » d'EventPredict (spec RH §3) — une carte par PDV calquée sur
 * `ep-shop-card`, une ligne par personne planifiée. Toute modification PATCH la
 * ligne (debounce 500 ms) puis rafraîchit pills + totaux via le store staffing.
 * Le coût PRÉDIT ne bouge jamais (figé à la génération) ; seul l'AJUSTÉ vit.
 */
import { computed, onMounted, reactive, ref, watch, onBeforeUnmount } from 'vue'
import { useStore } from 'vuex'
import { t } from '@/i18n'
import { getHrPersons, getHrRoles } from '@/api/endpoints/hr.api'
import NumberField from '@/components/common/NumberField.vue'
import StaffRoleSelect from './StaffRoleSelect.vue'
import StaffCreateRoleCta from './StaffCreateRoleCta.vue'
import HrSpaceEditDrawer from '@/components/hr/HrSpaceEditDrawer.vue'
import { useHrSpaceGoalRatio } from '@/composables/useHrSpaceGoalRatio'
import { formatCurrencyDetailed } from '@/composables/useFormatters'
import { staffSliderBounds } from '@/utils/staffScheduleBounds'

const PATCH_DEBOUNCE_MS = 500
const STEP = 15 // minutes

const props = defineProps({
  eventId: { type: String, required: true },
  // BUG-391-02 : CA prédit par PDV affiché dans Event Predict ({ [elementId]: CA }).
  // Vide tant que la timeline n'est pas calculée : la génération garde alors son repli backend.
  predictedRevenueByElement: { type: Object, default: () => ({}) },
  // Courbe tx/min prédite par PDV (tranches de 30 min) : horaires optimisés des staffs.
  predictedTxPerMinByElement: { type: Object, default: () => ({}) },
})

const store = useStore()
const fetching = computed(() => store.getters['staffing/fetching'])
const saving = computed(() => store.getters['staffing/saving'])
const elements = computed(() => store.getters['staffing/elements'])
const totals = computed(() => store.getters['staffing/totals'])
const settings = computed(() => store.getters['staffing/settings'])
const warnings = computed(() => store.getters['staffing/warnings'])
const schedule = computed(() => store.getters['staffing/schedule'])
const warningTitle = computed(() => warnings.value.map((w) => w.code).join(' · '))
const generateError = ref('')
// Vrai après un generate résolu : distingue « jamais généré » d'une génération vide.
const hasGeneratedOnce = ref(false)

// ── Popup réglages RH (Goal/TPE, Staff/zone) — HrSpaceEditDrawer réutilisé inline ────
const { saveSpaceGoalRatio } = useHrSpaceGoalRatio()
const settingsDrawerOpen = ref(false)
const settingsError = ref('')
const spaceName = computed(
  () => store.getters['spaces/spaces']?.find((s) => s.id === settings.value?.spaceId)?.name || '',
)
const settingsSpace = computed(() => ({ id: settings.value?.spaceId ?? null, name: spaceName.value }))
function openSettingsDrawer() {
  if (!settings.value?.spaceId) return
  settingsError.value = ''
  settingsDrawerOpen.value = true
}
async function onSettingsSubmit(payload) {
  try {
    await saveSpaceGoalRatio(settings.value.spaceId, payload)
    settingsDrawerOpen.value = false
    await store.dispatch('staffing/fetchStaffing', { eventId: props.eventId, force: true })
  } catch (e) {
    settingsError.value = e?.response?.data?.message || t('epsSettingsSaveError')
  }
}

// ── Temps : minutes depuis minuit, HEURE DU LIEU (schedule.timezone, ex. Europe/Paris) ──
// Le fuseau de l'appareil qui consulte l'écran peut différer de celui de l'espace (même
// classe de bug que BUG-270 sur transactionDate) : `new Date().setHours()` calerait les
// horaires sur le fuseau du navigateur au lieu de celui du lieu de l'événement.
function venueOffsetMinutes(instant, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'longOffset',
    hour: '2-digit',
  }).formatToParts(instant)
  const raw = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+00:00'
  const match = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(raw)
  if (!match) return 0
  const sign = match[1] === '-' ? -1 : 1
  return sign * (parseInt(match[2], 10) * 60 + parseInt(match[3] ?? '0', 10))
}
function venueMidnightUtc(instant, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant)
  const get = (type) => Number(parts.find((p) => p.type === type)?.value)
  const naiveUtc = Date.UTC(get('year'), get('month') - 1, get('day'))
  return new Date(naiveUtc - venueOffsetMinutes(new Date(naiveUtc), timeZone) * 60_000)
}
const dayStart = computed(() => {
  const s = schedule.value?.startTime ? new Date(schedule.value.startTime) : new Date()
  return venueMidnightUtc(s, schedule.value?.timezone || 'Europe/Paris')
})
const toMin = (iso) => Math.round((new Date(iso).getTime() - dayStart.value.getTime()) / 60_000)
const toIso = (min) => new Date(dayStart.value.getTime() + min * 60_000).toISOString()
// Bornes du curseur = fenêtre suggérée (portes − 2 h → fin + 1 h), ÉLARGIE aux
// horaires des lignes qui en sortent (ligne modifiée à la main avant un
// changement d'heures de l'event) : un curseur borné plus étroit que sa valeur
// affichait un thumb collé au bord et une plage fausse.
const bounds = computed(() =>
  staffSliderBounds(
    {
      min: schedule.value ? toMin(schedule.value.startTime) : 0,
      max: schedule.value ? toMin(schedule.value.endTime) : 24 * 60,
    },
    elements.value,
    toMin,
  ),
)
function fmtTime(min) {
  const h = Math.floor(min / 60) % 24
  const m = ((min % 60) + 60) % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
function eur(v) {
  return formatCurrencyDetailed(Number(v) || 0)
}
function initials(name) {
  return String(name || '?').split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
}

// ── Brouillons locaux (une entrée par ligne) + PATCH debouncé 500 ms ─────────
const drafts = reactive({})
const timers = {}

function syncDrafts() {
  for (const el of elements.value) {
    for (const line of el.lines) {
      // Ne pas écraser un brouillon avec un PATCH encore en vol.
      if (timers[line.id]) continue
      drafts[line.id] = {
        enabled: line.enabled,
        supplierType: line.supplierType,
        supplierId: line.supplierId,
        personId: line.personId,
        personLabel: line.personLabel,
        hourlyRate: line.hourlyRate,
        startMin: toMin(line.startTime),
        endMin: toMin(line.endTime),
      }
    }
  }
}
watch(elements, syncDrafts, { immediate: true })

function draft(lineId) {
  return drafts[lineId] || { enabled: true, hourlyRate: 0, startMin: bounds.value.min, endMin: bounds.value.max }
}

// N'envoie QUE les champs réellement modifiés (`changes`) — jamais tout le
// brouillon : PATCHer le taux horaire ne doit pas ré-écraser startTime/endTime
// avec des valeurs recalculées à côté, sous peine de figer la ligne
// (userModified=true) sur des heures fausses qu'aucune régénération future ne
// pourra plus corriger. Le backend accepte déjà des updates partiels.
const pendingChanges = {}

function schedulePatch(line, changes) {
  pendingChanges[line.id] = { ...(pendingChanges[line.id] || {}), ...changes }
  clearTimeout(timers[line.id])
  timers[line.id] = setTimeout(async () => {
    const payload = pendingChanges[line.id]
    delete pendingChanges[line.id]
    try {
      await store.dispatch('staffing/patchLine', { lineId: line.id, ...payload })
    } finally {
      delete timers[line.id]
    }
  }, PATCH_DEBOUNCE_MS)
}
onBeforeUnmount(() => Object.values(timers).forEach(clearTimeout))

function setField(line, field, value) {
  const d = drafts[line.id]
  if (!d) return
  d[field] = value
  schedulePatch(line, { [field]: value })
}
function onSlider(line, field, value) {
  const d = drafts[line.id]
  if (!d) return
  if (field === 'startMin') d.startMin = Math.min(value, d.endMin - STEP)
  else d.endMin = Math.max(value, d.startMin + STEP)
  schedulePatch(line, { startTime: toIso(d.startMin), endTime: toIso(d.endMin) })
}
function rangeStyle(startMin, endMin) {
  const { min, max } = bounds.value
  const span = Math.max(max - min, 1)
  const lo = ((startMin - min) / span) * 100
  const hi = ((endMin - min) / span) * 100
  return { left: `${lo}%`, width: `${hi - lo}%` }
}
function lineTotal(line) {
  const d = draft(line.id)
  if (!d.enabled) return 0
  return (d.hourlyRate || 0) * Math.max(d.endMin - d.startMin, 0) / 60
}
function durationLabel(line) {
  const d = draft(line.id)
  return `${((d.endMin - d.startMin) / 60).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} h`
}

// ── Personnes internes (dropdown « Nom » si CDI/CDD) ─────────────────────────
const persons = ref([])
const roles = ref([])
function isInternal(line) {
  const type = draft(line.id).supplierType
  return type === 'CDI' || type === 'CDD'
}
function personsFor(line) {
  const d = draft(line.id)
  return persons.value.filter(
    (p) => p.active && p.contractType === d.supplierType && (!line.roleId || p.roleId === line.roleId),
  )
}
function onSupplierTypeChange(line, value) {
  const d = drafts[line.id]
  d.supplierType = value
  const changes = { supplierType: value }
  if (value === 'AGENCY') {
    d.personId = null
    changes.personId = null
  } else {
    const first = personsFor(line)[0]
    d.personId = first?.id ?? null
    d.personLabel = first ? `${first.firstName} ${first.lastName}` : d.personLabel
    changes.personId = d.personId
    changes.personLabel = d.personLabel
  }
  schedulePatch(line, changes)
}
function onPersonChange(line, personId) {
  const d = drafts[line.id]
  const p = persons.value.find((x) => x.id === personId)
  d.personId = personId || null
  const changes = { personId: d.personId }
  if (p) {
    d.personLabel = `${p.firstName} ${p.lastName}`
    changes.personLabel = d.personLabel
    if (p.hourlyRate != null) {
      d.hourlyRate = p.hourlyRate
      changes.hourlyRate = d.hourlyRate
    }
  }
  schedulePatch(line, changes)
}

// ── Actions carte / section ──────────────────────────────────────────────────
async function onGenerate() {
  generateError.value = ''
  try {
    await store.dispatch('staffing/generate', {
      eventId: props.eventId,
      predictedRevenueByElement: props.predictedRevenueByElement,
      predictedTxPerMinByElement: props.predictedTxPerMinByElement,
    })
    // Succès mais potentiellement 0 ligne créée → arme le bandeau explicatif
    // de l'état vide (BUG-258-01) ; sans effet si des cartes s'affichent.
    hasGeneratedOnce.value = true
  } catch (e) {
    generateError.value = e?.response?.data?.message || t('epsGenerateError')
  }
}
async function onAddLine(elementId) {
  await store.dispatch('staffing/addLine', { eventId: props.eventId, elementId })
}
// Rôle d'une ligne manuelle : envoi immédiat (sans debounce) pour que le backend recalcule le
// taux horaire du rôle et que les brouillons se resynchronisent avec le taux rafraîchi.
async function onRoleChange(line, roleId) {
  if (!roleId) return
  await store.dispatch('staffing/patchLine', { lineId: line.id, roleId })
}
async function onRemoveLine(line) {
  await store.dispatch('staffing/removeLine', line.id)
}

onMounted(async () => {
  store.dispatch('staffing/fetchStaffing', { eventId: props.eventId }).catch(() => {})
  store.dispatch('spaces/fetchSpaces').catch(() => {})
  try {
    persons.value = await getHrPersons()
  } catch (_) {
    persons.value = []
  }
})

// Rôles proposés à l'ajout d'un staff : seulement ceux qui servent l'espace de l'event.
const rolesLoaded = ref(false)
async function loadRoles() {
  try {
    roles.value = await getHrRoles(settings.value?.spaceId)
  } catch (_) {
    roles.value = []
  }
  rolesLoaded.value = true
}
// Attend l'espace : sans lui l'API renvoie TOUS les rôles, liste complète affichée un instant
// puis vidée quand le filtre par espace arrive.
watch(() => settings.value?.spaceId, (id) => { if (id) loadRoles() }, { immediate: true })

// Lignes actives sans rôle (taux et coût à 0).
const rolelessCount = computed(
  () => elements.value.reduce((n, el) => n + el.lines.filter((l) => l.enabled && !l.roleId).length, 0),
)

// Des rôles servent l'espace mais des lignes générées avant leur création restent sans rôle :
// une régénération les leur affecte (les lignes retouchées à la main sont conservées).
const canRegenerateRoles = computed(
  () => rolesLoaded.value && roles.value.length > 0 && rolelessCount.value > 0,
)

// Aucun rôle ne sert l'espace (liste vide ou avertissement de la génération) : proposer d'en créer un.
const needsRole = computed(
  () => rolesLoaded.value && (!roles.value.length || warnings.value.some((w) => w.code === 'ROLE_A_CONFIGURER')),
)
</script>

<style scoped>
/* Chrome fidèle aux cartes ep-shop-card d'EventPredictMenusSection (styles
   scoped là-bas → répliqués ici avec les mêmes valeurs / tokens --fb-*). */
.eps-root { min-width: 0; }

.eps-empty {
  padding: 40px 16px;
  text-align: center;
  border: 1px dashed var(--fb-border-strong, #d1d5db);
  border-radius: var(--fb-radius-card, 16px);
  background: var(--fb-subtle, #fafafa);
}
.eps-empty-text { margin: 0 0 14px; color: var(--fb-muted, #6b7280); font-size: 0.875rem; }
/* BUG-316-01 : accès Settings RH depuis l'état vide (goal TPE bloquant). */
.eps-empty-settings {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 14px;
}
.eps-empty-settings .eps-settings-pill { margin-left: 0; }
.eps-error { margin: 10px 0 0; color: var(--fb-danger, #dc2626); font-size: 0.75rem; }
.eps-empty-alert { margin-top: 14px; max-width: 560px; text-align: left; font-size: 0.8125rem; }

.eps-generate-btn {
  display: inline-flex;
  align-items: center;
  min-height: 34px;
  padding: 0 16px;
  border: 1.5px solid rgba(255, 49, 49, 0.32);
  border-radius: var(--fb-radius-control, 8px);
  background: var(--fb-primary-soft, #fff5f5);
  color: #ff3131;
  font-size: 0.8125rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}
.eps-generate-btn:hover:not(:disabled) { border-color: #ff3131; background: #ff3131; color: #fff; }
.eps-generate-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.eps-generate-btn--ghost { min-height: 30px; }

.eps-toolbar { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.eps-warning-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--fb-warning-soft, #fffbeb);
  border: 1px solid rgba(217, 119, 6, 0.35);
  color: var(--fb-warning, #d97706);
  font-size: 0.6875rem;
  font-weight: 700;
}

/* ── Carte PDV (valeurs ep-shop-card) ── */
.ep-shop-card {
  border: 1px solid var(--fb-border, #e5e7eb);
  border-radius: var(--fb-radius-card, 16px);
  background: var(--fb-surface, #ffffff);
  box-shadow: var(--fb-shadow-card, 0 1px 3px rgba(15, 23, 42, 0.05));
  margin-bottom: 12px;
  overflow: hidden;
}
.ep-shop-card-header { padding: 18px 20px; background: var(--fb-surface, #ffffff); }
.ep-shop-card-grid { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.ep-shop-card-main { display: flex; align-items: flex-start; gap: 14px; flex: 1 1 auto; min-width: 0; }
.ep-shop-card-image {
  width: 56px; height: 56px; border-radius: 10px; flex-shrink: 0;
  border: 1px solid var(--fb-border, #e5e7eb);
  background: linear-gradient(135deg, #ff3131, #e84444);
  color: #fff; font-weight: 800; font-size: 1rem;
  display: flex; align-items: center; justify-content: center;
}
.ep-shop-card-content { flex: 1 1 auto; min-width: 0; }
.ep-shop-card-title-row { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.ep-shop-card-title {
  min-width: 0; font-size: 16px; font-weight: 700; line-height: 1.25;
  letter-spacing: -0.01em; color: var(--fb-text, #212121);
}
.ep-shop-card-subtitle { font-size: 0.75rem; color: var(--fb-muted, #6b7280); margin-top: 2px; }
.ep-shop-card-revenue { flex-shrink: 0; display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; flex-wrap: wrap; }

.ep-revenue-pill {
  display: inline-flex; align-items: baseline; gap: 5px; min-height: 28px;
  padding: 5px 11px; border: 1.5px solid var(--fb-border, #e5e7eb);
  border-radius: 999px; background: var(--fb-subtle, #fafafa);
  color: var(--fb-muted, #6b7280); font-size: 0.75rem; line-height: 1.4;
  font-variant-numeric: tabular-nums;
}
.ep-revenue-pill strong { font-size: 0.875rem; font-weight: 800; color: var(--fb-text, #212121); }
.ep-revenue-label { color: var(--fb-muted, #64748b); font-weight: 650; }
.ep-revenue-pill-adjusted { border-color: rgba(255, 49, 49, 0.35); background: var(--fb-primary-soft, #fff5f5); }
.ep-revenue-pill-adjusted strong { color: #ff3131; }

.ep-shop-adjustment { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--fb-border, #e5e7eb); }
.ep-shop-adjustment-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.ep-shop-slider-label { font-size: 0.8125rem; font-weight: 500; color: var(--fb-muted, #475569); font-variant-numeric: tabular-nums; }

.eps-add-btn {
  display: inline-flex; align-items: center; min-height: 30px; padding: 0 12px;
  border: 1.5px solid rgba(255, 49, 49, 0.32);
  border-radius: var(--fb-radius-control, 8px);
  background: var(--fb-primary-soft, #fff5f5);
  color: #ff3131; font-size: 0.75rem; font-weight: 700; cursor: pointer; transition: all 0.15s;
}
.eps-add-btn:hover:not(:disabled) { border-color: #ff3131; background: #ff3131; color: #fff; }
.eps-add-btn:disabled { opacity: 0.5; cursor: not-allowed; }

/* ── Lignes staff (valeurs ep-menu-item-row : padding 12, radius 8) ── */
.ep-staff-lines { border-top: 1px solid var(--fb-border, #e5e7eb); padding: 12px; }
.ep-menu-item-row {
  display: flex; align-items: center; gap: 12px; padding: 12px;
  border: 1px solid var(--fb-border, #e5e7eb);
  border-radius: var(--fb-radius-control, 8px);
  background: var(--fb-surface, #ffffff);
  margin-bottom: 12px; min-width: 0; flex-wrap: wrap;
}
.ep-menu-item-row:last-child { margin-bottom: 0; }
.ep-menu-item-row.is-disabled { opacity: 0.5; background: var(--fb-subtle, #fafafa); }
.ep-line-check { width: 16px; height: 16px; accent-color: #ff3131; cursor: pointer; flex-shrink: 0; }
.ep-role-badge {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 96px; padding: 3px 10px; border-radius: 999px;
  background: var(--fb-subtle, #fafafa); border: 1px solid var(--fb-border, #e5e7eb);
  font-size: 0.75rem; font-weight: 700; color: var(--fb-text, #212121); white-space: nowrap;
}
.ep-role-badge.role-warn {
  border-color: rgba(217, 119, 6, 0.5);
  background: var(--fb-warning-soft, #fffbeb);
  color: var(--fb-warning, #d97706);
}
.eps-manual-tag { font-size: 0.6875rem; color: #ff3131; font-weight: 700; }

.ep-line-field { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.ep-line-field label {
  font-size: 0.6875rem; font-weight: 700; text-transform: uppercase;
  letter-spacing: 0.04em; color: var(--fb-faint, #9ca3af);
}
.ep-line-select, .ep-line-input {
  height: 30px; border: 1.5px solid var(--fb-border, #e5e7eb);
  border-radius: 8px; background: var(--fb-subtle, #fafafa);
  color: var(--fb-text, #212121); font-size: 0.8125rem; padding: 0 8px; min-width: 0;
}
.ep-line-select:focus, .ep-line-input:focus {
  border-color: #ff3131; outline: none; box-shadow: 0 0 0 3px rgba(255, 49, 49, 0.1);
}
.ep-line-rate { width: 76px; text-align: center; font-variant-numeric: tabular-nums; }
.ep-line-name { width: 150px; }
.ep-line-slider { flex: 1 1 190px; min-width: 170px; }
.ep-line-times {
  display: flex; justify-content: space-between; font-size: 0.6875rem;
  color: var(--fb-muted, #6b7280); font-variant-numeric: tabular-nums; margin-top: 3px;
}
.ep-line-total {
  margin-left: auto; font-size: 0.875rem; font-weight: 800;
  font-variant-numeric: tabular-nums; color: var(--fb-text, #212121);
  white-space: nowrap; min-width: 84px; text-align: right;
}
.ep-menu-item-row.is-disabled .ep-line-total { text-decoration: line-through; color: var(--fb-faint, #9ca3af); }

.eps-del-btn {
  width: 28px; height: 28px; border: 0; border-radius: 8px;
  background: var(--fb-subtle, #f3f4f6); color: var(--fb-muted, #6b7280);
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.eps-del-btn:hover:not(:disabled) { background: var(--fb-danger-soft, #fef2f2); color: #ff3131; }

/* ── Dual-range slider (look du Slider EP : track 14px, range #ff3131, thumb 18px) ── */
.dr { position: relative; height: 22px; min-width: 0; }
.dr-track {
  position: absolute; top: 50%; transform: translateY(-50%); left: 0; right: 0;
  height: 14px; border-radius: 9999px; background: #e7e7eb;
}
.dr-range {
  position: absolute; top: 50%; transform: translateY(-50%);
  height: 14px; border-radius: 9999px; background: #ff3131;
}
.dr input[type='range'] {
  position: absolute; inset: 0; width: 100%; height: 22px; margin: 0;
  -webkit-appearance: none; appearance: none; background: none; pointer-events: none;
}
.dr input[type='range']::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none; pointer-events: auto;
  width: 18px; height: 18px; border-radius: 50%;
  background: var(--fb-surface, #ffffff); border: 2px solid #ff3131;
  box-shadow: 0 1px 6px rgba(15, 23, 42, 0.2); cursor: pointer;
}
.dr input[type='range']::-moz-range-thumb {
  pointer-events: auto; width: 14px; height: 14px; border-radius: 50%;
  background: var(--fb-surface, #ffffff); border: 2px solid #ff3131;
  box-shadow: 0 1px 6px rgba(15, 23, 42, 0.2); cursor: pointer;
}

.eps-totals {
  display: flex; gap: 8px; flex-wrap: wrap; align-items: center;
  margin-top: 4px; padding: 12px 14px;
  border: 1px solid var(--fb-border, #e5e7eb);
  border-radius: var(--fb-radius-panel, 12px);
  background: var(--fb-surface, #ffffff);
}
.eps-settings-pill { margin-left: auto; }
.eps-settings-sep { margin-left: 10px; }
.eps-settings-link {
  display: inline-flex; align-items: center; justify-content: center;
  width: 30px; height: 30px; border-radius: 8px;
  border: 1.5px solid var(--fb-border, #e5e7eb);
  background: transparent; color: var(--fb-muted, #6b7280); flex-shrink: 0;
  cursor: pointer; font: inherit; transition: border-color 0.15s, color 0.15s;
}
.eps-settings-link:hover:not(:disabled) { border-color: #ff3131; color: #ff3131; }
.eps-settings-link:disabled { opacity: 0.5; cursor: not-allowed; }

@media (max-width: 900px) {
  .ep-menu-item-row { gap: 8px; }
  .ep-line-total { width: 100%; text-align: left; margin-left: 0; }
}
</style>
