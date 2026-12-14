// BUG-292-01 — `resolveComponentDef` / `flattenComponentDef` / `componentIngredientId`
// ne sont plus importés ici : la décomposition a quitté ce fichier pour
// `utils/menuItemExpansion` (règle commune), et l'éclatement composant→ingrédients
// pour `utils/bomPlanning` (feuille de course). `MAX_DEPTH` est porté par le module.
import { marketPricePackSize } from '@/utils/marketPricePackSize'
import { isUnitModeReference, anyUnitModeReference } from '@/utils/restockUnitMode'
import { expandMenuItem, buildComponentLookup } from './menuItemExpansion'
import {
  shopRecordMatchesElement,
  getRecordMenuItemId,
  getRecordQuantity,
} from './stockRecordMatching'
import { createStockRecordIndex } from './stockRecordIndex'
import {
  normalizeName,
  findReferenceInPools,
  collectReferenceCandidates,
} from './stockReferenceIndex'

const FB_ELEMENT_TYPES = new Set(['shop', 'hospitality', 'kitchen'])

/**
 * BUG-291-02 — index des articles IMPOSSIBLES À PRODUIRE côté serveur (recette
 * absente, ingrédient inactif / sans fournisseur, ou fournisseur ne livrant pas
 * l'espace). Un tel article ne génère aucune ligne de réarmement : on ne réarme
 * pas ce qu'on ne peut pas fabriquer.
 *
 * Index PLAT au niveau ESPACE — pas de jointure par shop, et c'est délibéré
 * (correctif v2) : `available` est calculé PAR ESPACE côté serveur
 * (`getItemsWithAvailabilityForSpace`), donc un improduisible l'est pour tous
 * les PDV de l'écran. La première version joignait par nom de shop et ratait en
 * silence dès que la config était synthétique (`buildSyntheticConfig` peut
 * poser un ID brut comme `shop.name`) — le Cookie repassait.
 *
 * Entrée : `{ ids: string[], names: string[] }`, noms BRUTS renormalisés ici
 * avec le normaliseur local (l'appelant n'a pas à le connaître).
 */
function buildUnavailableIndex(unavailableItems) {
  return {
    ids: new Set((unavailableItems?.ids || []).map((id) => String(id))),
    names: new Set(
      (unavailableItems?.names || []).map((n) => normalizeName(n)).filter(Boolean),
    ),
  }
}

/**
 * Appariement id PUIS nom, sur les DEUX ids disponibles : celui du record
 * (timeline / Weezevent) et celui du catalogue. Ils diffèrent régulièrement —
 * c'est précisément ce que BUG-290-01 a documenté — donc tester un seul des deux
 * laisserait passer la moitié des cas.
 */
function isUnavailableItem(index, menuItemId, catalogId, itemName) {
  if (!index.ids.size && !index.names.size) return false
  if (index.ids.has(String(menuItemId))) return true
  if (catalogId && index.ids.has(String(catalogId))) return true
  const nm = normalizeName(itemName)
  return !!(nm && index.names.has(nm))
}

/**
 * Packaging detection (parité inventoryUtils.js). Le packaging est traité comme
 * un ingrédient pour le réarmement : il doit être compté et apparaître dans la
 * liste de courses (Règle 3).
 */
export function isPackagingComponent(component) {
  if (!component) return false
  const categoryLower = String(component.category || '').toLowerCase()
  const storageTypeLower = String(component.storageType || '').toLowerCase()
  const sourceId = String(component.sourceId || component.id || '').toLowerCase()
  return (
    categoryLower.includes('packaging') ||
    categoryLower.includes('emballage') ||
    storageTypeLower === 'material' ||
    sourceId.startsWith('pkg-')
  )
}

function toNumber(value, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function collectFbElements(configuration) {
  if (!configuration) return []
  const data = configuration.data || configuration
  const out = []

  const pushElement = (el) => {
    if (el && FB_ELEMENT_TYPES.has(el.type)) out.push(el)
  }

  if (Array.isArray(data.floors)) {
    data.floors.forEach((floor) => {
      ;(floor?.elements || []).forEach(pushElement)
    })
  }

  ;(data.forecourt?.elements || []).forEach(pushElement)
  ;(data.externalMerch?.elements || []).forEach(pushElement)

  return out
}

/**
 * Éléments de type Storage (réserve centrale) d'une configuration — miroir de
 * `collectFbElements` mais pour `type === 'storage'`. Sert à retrouver les ids
 * Storage dont on lit les comptages d'inventaire pour la feuille de course
 * centrale (le Storage ne réduit JAMAIS le restock d'un shop précis).
 */
export function collectStorageElements(configuration) {
  if (!configuration) return []
  const data = configuration.data || configuration
  const out = []

  const pushStorage = (el) => {
    if (el && el.type === 'storage') out.push(el)
  }

  if (Array.isArray(data.floors)) {
    data.floors.forEach((floor) => {
      ;(floor?.elements || []).forEach(pushStorage)
    })
  }

  ;(data.forecourt?.elements || []).forEach(pushStorage)
  ;(data.externalMerch?.elements || []).forEach(pushStorage)

  return out
}

export function normalizeSelectedIds(value) {
  if (!value) return []
  if (Array.isArray(value)) return value
  if (value instanceof Set) return Array.from(value)
  if (typeof value === 'object') return Object.keys(value).filter((k) => value[k])
  return []
}

function isPieceUnit(unit) {
  const u = String(unit || '').toLowerCase()
  return u === 'pcs' || u === 'pc' || u === 'piece' || u === 'pieces'
}

/**
 * Arrondi d'affichage/réarmement : les pièces sont indivisibles (toujours au
 * supérieur), les unités continues (kg, L) tombent au dixième le plus proche.
 */
export function roundForUnit(value, unit) {
  const q = toNumber(value)
  if (isPieceUnit(unit)) return Math.ceil(q)
  return Math.round(q * 10) / 10
}

/**
 * Lot 4 (JLH) — arrondi TOUJOURS au supérieur, pour les grandeurs qu'on va
 * physiquement manipuler : ce qu'on dépose au PdV et le vrac qui restera.
 * `roundForUnit` arrondit au plus proche hors pièces (0,64 kg → 0,6 kg), ce qui
 * laissait un manque non couvert sur les articles au poids.
 */
export function ceilForUnit(value, unit) {
  const q = toNumber(value)
  if (isPieceUnit(unit)) return Math.ceil(q)
  return Math.ceil(q * 10) / 10
}

export function stockItemKey(item) {
  return `${item?.id || item?.name || 'item'}|||${item?.unit || 'unit'}`
}

// Ces trois helpers vivent dans `stockRecordMatching` (import sans cycle pour
// `stockRecordIndex`) ; ré-exportés ici pour les importeurs existants.
export { shopRecordMatchesElement, getRecordMenuItemId, getRecordQuantity }

export function getPredictedQuantityForElement(records, element, menuItemId) {
  return (records || []).reduce((sum, record) => {
    if (getRecordMenuItemId(record) !== menuItemId) return sum
    if (!shopRecordMatchesElement(record, element)) return sum
    return sum + getRecordQuantity(record)
  }, 0)
}

/**
 * Vrai quand la quantité de ce couple (PDV, item) provient EXCLUSIVEMENT de
 * lignes manuelles (`isManual: true` — Estimation 0, fiche 311_02). Ces lignes
 * sortent de `manualQuantityRecords` / `withManualRecords` DÉJÀ mises à
 * l'échelle par le slider % : ré-appliquer `quantityAdjustments` dessus les
 * compterait DEUX fois (150 % → 225 %). Un couple mixte manuel + prédit
 * n'existe pas (`manualQuantityRecords` saute les clés couvertes par la
 * prédiction) ; s'il apparaissait, on retombe sur le comportement historique
 * (% appliqué) — le prédit fait foi.
 */
export function isManualOnlyForElement(records, element, menuItemId) {
  let seen = false
  for (const record of records || []) {
    if (getRecordMenuItemId(record) !== menuItemId) continue
    if (!shopRecordMatchesElement(record, element)) continue
    if (record.isManual !== true) return false
    seen = true
  }
  return seen
}

export function deriveSelectedMenuItemsByShop(configuration, records) {
  const out = {}
  collectFbElements(configuration).forEach((element) => {
    const ids = []
    ;(records || []).forEach((record) => {
      if (!shopRecordMatchesElement(record, element)) return
      if (getRecordQuantity(record) <= 0) return
      const menuItemId = getRecordMenuItemId(record)
      if (menuItemId && !ids.includes(menuItemId)) ids.push(menuItemId)
    })
    if (ids.length) out[element.id] = ids
  })
  return out
}

export function expandMenuItemStock(
  menuItemId,
  menuItemQuantity,
  rootMenuItemName,
  menuItems,
  // eslint-disable-next-line no-unused-vars
  components = [],
  depth = 0,
) {
  // BUG-292-01 — la règle de décomposition vit dans `utils/menuItemExpansion`, une
  // seule fois pour les quatre écrans. Cette fonction n'est plus qu'un adaptateur
  // de signature : elle existe parce que trois appelants la consomment
  // (`buildStockRequirements`, `useShoppingList`, `usePredictedNeed`).
  //
  // Trois comportements ont changé ici, tous voulus :
  //  1. la récursion suit désormais le PARENT (combo), plus le `readyForSale` de
  //     l'enfant — un composant préparé en cuisine centrale (sauce pickle) reste
  //     UNE LIGNE au lieu d'être dissous en son ail (symptôme S2) ;
  //  2. un ComponentDefinition n'est PLUS éclaté en ingrédients feuilles. Cet
  //     éclatement n'a pas disparu : il a été DÉPLACÉ dans la feuille de course
  //     (`bomPlanning`), seul écran où l'on achète — on ne commande pas un
  //     composant. ⚠️ Ce n'était pas un no-op : `useSpaceData` hydrate les
  //     `subComponents` et les réinjecte dans `analyse.components`, donc la
  //     branche s'exécutait bel et bien (cf. fiche BUG-292-01, cause B) ;
  //  3. un combo est ouvert, comme sur le Stock-up (Question #18, Bertrand).
  //
  // `components` devient inutile ici — paramètre CONSERVÉ pour ne pas casser les
  // appelants, dont la signature positionnelle place `depth` juste après.
  const menuItemsById = new Map((menuItems || []).map((mi) => [mi.id, mi]))
  return expandMenuItemStockWithLookup(
    menuItemId,
    menuItemQuantity,
    rootMenuItemName,
    menuItemsById,
    buildComponentLookup(menuItems),
    depth,
  )
}

/**
 * Même expansion que `expandMenuItemStock`, mais avec l'index du catalogue DÉJÀ
 * construit (`menuItemsById` + `buildComponentLookup(menuItems)`). Les calculs qui
 * développent des centaines de couples (PdV, article) sur le même catalogue
 * (`buildStockRequirements`) le construisent une fois et le réutilisent, au lieu
 * de le reconstruire à chaque couple. Sûr à partager : `expandMenuItem` ne fait que
 * LIRE ces deux structures et renvoie des lignes neuves.
 */
export function expandMenuItemStockWithLookup(
  menuItemId,
  menuItemQuantity,
  rootMenuItemName,
  menuItemsById,
  lookup,
  depth = 0,
) {
  return expandMenuItem({
    menuItemId,
    quantity: menuItemQuantity,
    rootMenuItemName,
    menuItemsById,
    lookup,
    depth,
    // Le réarmement n'a pas de signal d'hydratation : `true` préserve son
    // comportement historique (le filet de sécurité reste disponible).
    recipeCatalogLoaded: true,
    fallbackWhenEmpty: true,
  })
}

/**
 * Ids des menu items d'un PdV : sélection EXPLICITE si elle existe, sinon ceux
 * dérivés des records. La dérivation parcourt tous les PdV × tous les records :
 * elle est calculée au plus UNE fois par appel (et seulement si un PdV n'a pas de
 * sélection explicite), pas une fois par PdV.
 */
function createSelectedIdsResolver(configuration, predictedRecords, selectedMenuItems) {
  let derived = null
  return (shop) => {
    const explicitIds = normalizeSelectedIds(selectedMenuItems[shop.id])
    if (explicitIds.length) return explicitIds
    if (derived === null) derived = deriveSelectedMenuItemsByShop(configuration, predictedRecords)
    return normalizeSelectedIds(derived[shop.id])
  }
}

export function buildStockRequirements({
  configuration,
  menuItems = [],
  // Plus lu depuis que l'expansion passe par `expandMenuItemStockWithLookup` (le
  // paramètre `components` d'`expandMenuItemStock` était déjà ignoré) ; conservé
  // pour ne pas casser les appelants qui le passent.
  // eslint-disable-next-line no-unused-vars
  components = [],
  predictedRecords = [],
  selectedMenuItems = {},
  quantityAdjustments = {},
  closedShopNames = [],
  // BUG-291-02 — cf. buildUnavailableIndex. Défaut vide → sortie strictement
  // identique pour tout appelant qui ne le passe pas.
  unavailableItems = null,
  // Module Live (docs/modules/11_LIVE.md) — quantités absolues forcées à la
  // main pour un item à prédiction 0, même clé/sémantique que
  // `EventPredictStockUpSection.getAdjustedQuantity()` (`${shopId}-${menuItemId}`
  // → unités, mises à l'échelle par le même slider % que la prédiction). Défaut
  // `{}` → sortie strictement identique pour Restock, qui ne le passe pas.
  manualQuantities = {},
} = {}) {
  const rowsByKey = new Map()
  const menuItemsById = new Map(menuItems.map((mi) => [mi.id, mi]))
  // Index par NOM normalisé : les records EventPredict portent un menuItemId issu
  // de la timeline (UUID/weezevent) qui peut différer de l'id catalogue (cuid DB)
  // → on rattrape par mappedMenuItemId puis par nom avant d'abandonner.
  const menuItemsByName = new Map(
    menuItems.filter((mi) => mi?.name).map((mi) => [normalizeName(mi.name), mi]),
  )
  // PdV fermés pour cet event → EXCLUS du réarmement (« on ne vend pas sur des
  // points fermés »). Noms bruts normalisés ici pour matcher `shop.name` avec le
  // MÊME normaliseur, quel que soit le normaliseur de l'appelant.
  const closedSet = new Set((closedShopNames || []).map((n) => normalizeName(n)).filter(Boolean))
  const unavailableIndex = buildUnavailableIndex(unavailableItems)
  // Index des records (par menu item) et du catalogue d'expansion : construits UNE
  // fois pour l'appel, au lieu d'un balayage complet des records et d'une
  // reconstruction du catalogue par couple (PdV, article). Jamais conservés
  // entre deux appels.
  const recordIndex = createStockRecordIndex(predictedRecords)
  const resolveSelectedIds = createSelectedIdsResolver(
    configuration,
    predictedRecords,
    selectedMenuItems,
  )
  let componentLookup = null

  collectFbElements(configuration).forEach((shop) => {
    if (closedSet.size && shop?.name && closedSet.has(normalizeName(shop.name))) return
    const selectedIds = resolveSelectedIds(shop)

    selectedIds.forEach((menuItemId) => {
      // Record représentatif (shop + item) → nom + mappedMenuItemId pour
      // rattraper le catalogue quand l'id timeline ≠ id catalogue. La quantité
      // prédite et le test « manuel pur » sortent du même parcours.
      const { sample, quantity: predictedQuantity, manualOnly } = recordIndex.summarize(
        shop,
        menuItemId,
      )
      const recordName = sample?.itemName || sample?.mappedMenuItemName || ''
      const menuItem =
        menuItemsById.get(menuItemId) ||
        (sample?.mappedMenuItemId ? menuItemsById.get(sample.mappedMenuItemId) : null) ||
        (recordName ? menuItemsByName.get(normalizeName(recordName)) : null) ||
        null

      // BUG-291-02 : placé APRÈS la résolution catalogue (on dispose alors des
      // deux ids et du nom) et AVANT le calcul de quantité — un article qu'on ne
      // peut pas fabriquer ne produit ni sa ligne ni celles de ses ingrédients.
      if (
        isUnavailableItem(unavailableIndex, menuItemId, menuItem?.id, recordName || menuItem?.name)
      ) {
        return
      }

      // Lignes manuelles (records isManual) = DÉJÀ ajustées à la construction →
      // % neutralisé ici, sinon double application (fiche 311_02).
      const adjustment = manualOnly
        ? 100
        : toNumber(quantityAdjustments[`${shop.id}-${menuItemId}`], 100)
      // Parité EventPredictStockUpSection.getAdjustedQuantity() : sans prédiction,
      // la quantité MANUELLE (unités absolues) sert de base, mise à l'échelle par
      // le même slider % shop — pas un simple override du résultat final.
      const base = predictedQuantity || Math.max(0, toNumber(manualQuantities[`${shop.id}-${menuItemId}`], 0))
      const adjustedQuantity = Math.round((base * adjustment) / 100)
      if (!adjustedQuantity) return

      // Catalogue trouvé → expansion recette/packaging (id catalogue, PAS l'id
      // timeline). Sinon (catalogue incomplet ou id orphelin) → ligne feuille
      // directe depuis le record (nom + quantité prédite) pour que la prévision
      // s'affiche au lieu d'un « No forecast ».
      if (menuItem && componentLookup === null) componentLookup = buildComponentLookup(menuItems)
      const expansion = menuItem
        ? expandMenuItemStockWithLookup(
            menuItem.id,
            adjustedQuantity,
            menuItem.name,
            menuItemsById,
            componentLookup,
          )
        : []
      const itemLabel = recordName || menuItem?.name || menuItemId
      const expanded = expansion.length
        ? expansion
        : [
            {
              id: menuItem?.id || menuItemId,
              name: itemLabel,
              totalQuantity: adjustedQuantity,
              unit: 'pcs',
              isExpanded: false,
              sources: [
                {
                  menuItemId,
                  menuItemName: itemLabel,
                  menuItemQuantity: adjustedQuantity,
                  componentQuantity: adjustedQuantity,
                  unit: 'pcs',
                },
              ],
            },
          ]

      expanded.forEach((item) => {
        const itemKey = stockItemKey(item)
        const key = `${shop.id}|||${itemKey}`
        const existing = rowsByKey.get(key)
        if (existing) {
          existing.totalQuantity += item.totalQuantity
          item.sources.forEach((source) => {
            const sourceKey = `${source.menuItemId}|||${source.unit}`
            const previous = existing.sources.find(
              (s) => `${s.menuItemId}|||${s.unit}` === sourceKey,
            )
            if (previous) {
              previous.menuItemQuantity += source.menuItemQuantity
              previous.componentQuantity += source.componentQuantity
            } else {
              existing.sources.push({ ...source })
            }
          })
        } else {
          rowsByKey.set(key, {
            shopId: shop.id,
            shopName: shop.name,
            shopType: shop.shopType,
            itemKey,
            itemId: item.id,
            sourceId: item.sourceId || null,
            itemName: item.name,
            unit: item.unit,
            totalQuantity: item.totalQuantity,
            isExpanded: !!item.isExpanded,
            sources: item.sources.map((source) => ({ ...source })),
          })
        }
      })
    })
  })

  return Array.from(rowsByKey.values()).sort((a, b) => {
    const shopCmp = String(a.shopName || '').localeCompare(String(b.shopName || ''))
    if (shopCmp) return shopCmp
    return String(a.itemName || '').localeCompare(String(b.itemName || ''))
  })
}

/**
 * Demande au niveau MENU ITEM (avant explosion), pour l'achat/production (BOM).
 *
 * Identique à buildStockRequirements mais SANS expansion : on s'arrête au plat
 * vendu/prédit. Renvoie la quantité de chaque menu item par PDV — c'est l'entrée
 * de bomPlanning.buildIngredientRequirements, qui éclate ensuite jusqu'aux
 * ingrédients (cuisine centrale), indépendamment de readyForSale.
 *
 * @returns {Array<{shopId, shopName, menuItemId, menuItemName, quantity}>}
 */
export function buildMenuItemDemand({
  configuration,
  menuItems = [],
  predictedRecords = [],
  selectedMenuItems = {},
  quantityAdjustments = {},
  closedShopNames = [],
  // BUG-291-02 — parité buildStockRequirements : on n'achète pas non plus les
  // ingrédients d'un plat qu'on ne peut pas produire.
  unavailableItems = null,
} = {}) {
  const out = new Map()
  const menuItemsById = new Map(menuItems.map((mi) => [mi.id, mi]))
  // PdV fermés exclus (parité buildStockRequirements) : pas d'achat pour un point fermé.
  const closedSet = new Set((closedShopNames || []).map((n) => normalizeName(n)).filter(Boolean))
  const unavailableIndex = buildUnavailableIndex(unavailableItems)
  // Parité buildStockRequirements : index des records construit une fois par appel.
  const recordIndex = createStockRecordIndex(predictedRecords)
  const resolveSelectedIds = createSelectedIdsResolver(
    configuration,
    predictedRecords,
    selectedMenuItems,
  )

  collectFbElements(configuration).forEach((shop) => {
    if (closedSet.size && shop?.name && closedSet.has(normalizeName(shop.name))) return
    const selectedIds = resolveSelectedIds(shop)

    selectedIds.forEach((menuItemId) => {
      const menuItem = menuItemsById.get(menuItemId)
      if (!menuItem) return
      if (isUnavailableItem(unavailableIndex, menuItemId, menuItem.id, menuItem.name)) {
        return
      }
      const { quantity: predictedQuantity, manualOnly } = recordIndex.summarize(
        shop,
        menuItemId,
      )
      // Parité buildStockRequirements : lignes manuelles déjà ajustées → % neutralisé.
      const adjustment = manualOnly
        ? 100
        : toNumber(quantityAdjustments[`${shop.id}-${menuItemId}`], 100)
      const adjustedQuantity = Math.round((predictedQuantity * adjustment) / 100)
      if (!adjustedQuantity) return

      const key = `${shop.id}|||${menuItemId}`
      const prev = out.get(key)
      if (prev) {
        prev.quantity += adjustedQuantity
      } else {
        out.set(key, {
          shopId: shop.id,
          shopName: shop.name,
          menuItemId,
          menuItemName: menuItem.name,
          quantity: adjustedQuantity,
        })
      }
    })
  })

  return Array.from(out.values())
}

export function findStockReference(
  item,
  ingredients = [],
  components = [],
  menuItems = [],
  marketPrices = [],
) {
  // Les Market Prices ferment la marche : c'est un catalogue d'ACHAT, pas de
  // recette. Une ligne qui résout déjà en ingrédient / composant / menu item
  // garde sa référence — le pool ne sert qu'aux lignes libres (réserves saisies
  // dans le Builder), sans quoi rien ne porterait leur conditionnement.
  const pools = [ingredients || [], components || [], menuItems || [], marketPrices || []]

  // BUG-299-01 — deux passes STRICTES : l'ID sur TOUT le catalogue d'abord, le nom
  // seulement si aucun id ne résout nulle part. L'ancien prédicat mixte (id OU nom,
  // testés candidat par candidat dans un seul .find) laissait un homonyme placé
  // plus tôt dans la liste (« Beurre ») gagner PAR NOM contre l'ingrédient
  // réellement référencé plus loin (« Beurre doux motte ») — et remonter le
  // conditionnement du mauvais article. Les deux passes vivent dans
  // `stockReferenceIndex` (recherche indexée, mêmes résultats que le parcours linéaire).
  return findReferenceInPools(item, pools)
}

/**
 * Champs de conditionnement exploitables d'une référence, ou null s'il en
 * manque un (type, taille ou unité). Extraction inchangée (repli MarketPrice
 * niché pour les ingrédients) — seulement sortie de computePackagingForQuantity
 * pour pouvoir être rejouée sur un AUTRE porteur (cf. candidats ci-dessous).
 */
function packagingFieldsFrom(src, item) {
  // Un ingrédient (/ingredients) ne porte AUCUN champ conditionnement à plat :
  // tout vit dans son MarketPrice niché (inventoryPackaging, packedUnits…).
  // Sans ce repli, le réarmement ne résolvait jamais de colis pour un ingrédient
  // — seuls les menu items (carte « Inventory Information ») fonctionnaient.
  const mp = src.marketPrice || null
  const packagingType =
    src.packagingType ||
    src.inventoryPackagingName ||
    src.inventoryPackagingType ||
    // Libellé de stockage à plat (MenuComponent.inventoryPackaging, ex. « Bag »).
    src.inventoryPackaging ||
    src.inventoryPackagingId ||
    mp?.inventoryPackaging ||
    mp?.purchasePackaging ||
    null
  const packagingUnitNumber = toNumber(
    // Carte « Inventory Information » du menu item (inventoryNumberOfUnits),
    // puis qté/paquet du drawer Market Price — persistée dans `packedUnits`,
    // jamais dans `inventoryQuantityPackaged` (même repli qu'inventoryUtils
    // resolveQtyPackaged, qui pilote déjà le comptage d'inventaire).
    src.packagingUnitNumber ??
      src.inventoryQuantityPackaged ??
      src.inventoryNumberOfUnits ??
      // Porteur à plat qui est lui-même un Market Price (phrase d'achat présente) : règle unique.
      (src.purchasePackaging != null || src.unitsPerPurchase != null
        ? marketPricePackSize(src)
        : src.packedUnits) ??
      marketPricePackSize(mp),
  )
  const packagingUnit = src.packagingUnit || src.unit || mp?.unit || item?.unit
  const purchaseUnitConversion =
    toNumber(src.purchaseUnitConversion, 0) || toNumber(mp?.purchaseUnitConversion, 1) || 1

  if (!packagingType || !packagingUnitNumber || !packagingUnit) return null
  return { packagingType, packagingUnitNumber, packagingUnit, purchaseUnitConversion }
}

/**
 * Candidats de résolution ORDONNÉS : toutes les correspondances par ID (ordre
 * des pools), puis toutes celles par NOM. Ne sert qu'à trouver un PORTEUR de
 * conditionnement quand la référence principale n'en a pas — la référence
 * elle-même reste `findStockReference` (règles BUG-299-01 inchangées : un
 * homonyme par nom ne peut jamais passer devant une correspondance par id).
 */
function findStockReferenceCandidates(
  item,
  ingredients = [],
  components = [],
  menuItems = [],
  marketPrices = [],
) {
  const pools = [ingredients || [], components || [], menuItems || [], marketPrices || []]
  return collectReferenceCandidates(item, pools)
}

export function computePackagingForQuantity(
  item,
  quantity,
  ingredients = [],
  components = [],
  menuItems = [],
  marketPrices = [],
) {
  const src = findStockReference(item, ingredients, components, menuItems, marketPrices)
  if (!src) return null

  // Mode « compter en unité réelle » : le stock se lit en unité réelle (« 300 L »), jamais en
  // colis ni en fûts. Pas de packaging : l'appelant retombe sur l'affichage en unités de recette.
  // La ligne cochée prime sur ses homonymes (même règle que pickMarketPriceForName).
  if (
    isUnitModeReference(item) ||
    anyUnitModeReference([
      src,
      ...findStockReferenceCandidates(item, ingredients, components, menuItems, marketPrices),
    ])
  ) {
    return null
  }

  // Référence principale d'abord ; si elle ne porte AUCUN conditionnement
  // exploitable, on continue sur les autres candidats (id puis nom) — cas Coca
  // 33cl (réunion Bertrand 2026-08-19) : la ligne résout l'INGRÉDIENT homonyme
  // sans conditionnement alors que la carte « Inventory Information » du menu
  // item porte « pack de 24 ». On ne change PAS la référence (`source` reste
  // `src`, identité/fournisseur intacts) : on emprunte seulement les champs de
  // colisage au premier porteur qui en a.
  let fields = packagingFieldsFrom(src, item)
  if (!fields) {
    for (const candidate of findStockReferenceCandidates(
      item,
      ingredients,
      components,
      menuItems,
      marketPrices,
    )) {
      if (candidate === src) continue
      fields = packagingFieldsFrom(candidate, item)
      if (fields) break
    }
  }
  if (!fields) return null

  const { packagingType, packagingUnitNumber, packagingUnit, purchaseUnitConversion } = fields
  const packedCount = Math.ceil((toNumber(quantity) / packagingUnitNumber) * purchaseUnitConversion)
  return {
    source: src,
    packedCount,
    packagingType,
    packagingUnitNumber,
    packagingUnit,
    // Conversion EFFECTIVE du calcul, à plat : quand le colisage vient d'un
    // autre porteur que `source`, coveredQuantityForPackaging doit inverser
    // avec la même conversion — la relire sur `source` rendrait l'inverse faux.
    purchaseUnitConversion,
    looseQty: packedCount * packagingUnitNumber,
  }
}

/**
 * Quantité réellement couverte par les colis entiers d'un packaging, exprimée
 * dans l'unité de la ligne de stock (l'inverse exact de la formule packedCount :
 * covered = packedCount × packagingUnitNumber ÷ purchaseUnitConversion).
 * Accepte un packaging vivant (computePackagingForQuantity, conversion portée
 * par `source`) ou figé (restockPlanSnapshot.freezePackaging, conversion à plat).
 * Renvoie null si le packaging est absent ou sans taille de colis exploitable.
 */
export function coveredQuantityForPackaging(packaging) {
  if (!packaging) return null
  const packagingUnitNumber = toNumber(packaging.packagingUnitNumber)
  if (!packagingUnitNumber) return null
  const purchaseUnitConversion =
    toNumber(packaging.purchaseUnitConversion, 0) ||
    toNumber(packaging.source?.purchaseUnitConversion, 1) ||
    1
  return (toNumber(packaging.packedCount) * packagingUnitNumber) / purchaseUnitConversion
}

/**
 * Taille d'UN colis, dans l'unité de la ligne de stock. Dérivée de
 * coveredQuantityForPackaging pour hériter de la conversion d'unité d'achat
 * (purchaseUnitConversion) : lire packagingUnitNumber directement la perdrait.
 * Renvoie null si le conditionnement ne se résout pas — l'appelant retombe
 * alors sur un affichage en unités de recette.
 */
export function packSizeForPackaging(packaging) {
  if (!packaging) return null
  const perPack = coveredQuantityForPackaging({ ...packaging, packedCount: 1 })
  return perPack > 0 ? perPack : null
}

/**
 * Nombre de PAQUETS couvrant une quantité exprimée en unités de recette.
 * « À déposer » est une action physique : on dépose des colis entiers, jamais
 * 1,2 sac. L'epsilon absorbe le bruit flottant (1,5 / 0,5 = 2,9999…) qui ferait
 * sinon monter d'un colis de trop.
 * Renvoie null si le conditionnement ne se résout pas.
 */
export function packCountForQuantity(quantity, packaging) {
  const packSize = packSizeForPackaging(packaging)
  if (!packSize) return null
  // Plancher 0 : sur une quantité nulle, Math.ceil(0 − epsilon) renvoie -0,
  // qui s'afficherait « -0 paquet » dans la cellule.
  return Math.max(0, Math.ceil((toNumber(quantity) / packSize) - 1e-9))
}

/**
 * Symboles de mesure, invariables au pluriel (« 6 kg », jamais « 6 kgs »). Le
 * catalogue mélange dans `packagingUnit` des symboles et des contenants nommés
 * (« bouteille »), qui eux s'accordent.
 */
const MEASURE_SYMBOLS = /^(kg|g|mg|t|l|dl|cl|ml|cc|m|cm|mm|oz|lb|pcs?|u)$/i

export function isMeasureSymbol(unit) {
  const text = String(unit || '').trim()
  if (!text) return true
  return MEASURE_SYMBOLS.test(text)
}

/**
 * Accord en nombre d'un libellé de conditionnement saisi au singulier dans le
 * catalogue (« Carton » → « Cartons »). Le -s couvre le cas courant ; les
 * libellés déjà au pluriel ou invariables (-s/-x/-z), les pluriels irréguliers
 * du français (-al/-ail) et les symboles de mesure sont laissés tels quels
 * plutôt que fabriquer un faux pluriel sur un mot venu de la fiche produit.
 */
export function pluralizePackLabel(label, count) {
  const text = String(label || '').trim()
  if (!text || Math.abs(toNumber(count)) < 2) return text
  if (/[sxz]$/i.test(text)) return text
  if (/(al|ail)$/i.test(text)) return text
  if (isMeasureSymbol(text)) return text
  return `${text}s`
}

/**
 * Libellé de colis au milieu d'une phrase : minuscules, et « fut » (saisi sans
 * accent au catalogue) affiché « fût ». N'altère pas la donnée, seulement l'affichage.
 */
export function inlinePackLabel(label) {
  const text = String(label || '').trim().toLowerCase()
  return text.replace(/^fut(s?)$/, 'fût$1')
}

/**
 * BUG-296-01 — décomposition d'une ligne de réarmement (grain shop × article).
 * `restockQuantity` est la quantité DÉJÀ arrondie en colis entiers (sortie de
 * coveredQuantityForPackaging) : aucun arrondi n'est refait ici.
 * - gap : manque réel (besoin − restant, plancher 0) ;
 * - surplusLoose : reste en vrac créé par l'arrondi en colis (déposé − manque) ;
 * - finalStock : stock final prévu après dépôt (restant + déposé − besoin).
 */
export function computeRestockOutcome({ targetQuantity, remainingQuantity, restockQuantity } = {}) {
  const target = toNumber(targetQuantity)
  const remaining = toNumber(remainingQuantity)
  const deposited = toNumber(restockQuantity)
  const gap = Math.max(0, target - remaining)
  return {
    gap,
    surplusLoose: Math.max(0, deposited - gap),
    finalStock: remaining + deposited - target,
  }
}

/**
 * BUG-296-01 — agrégat grain ARTICLE pour l'étape 1, à partir des lignes
 * shop × article NON filtrées (shape liveRestockRows). L'arrondi en colis se
 * fait PAR PDV avant la somme — comportement métier acté fiche 295-01
 * (3 PDV × 0,7 kg en paquets de 0,5 kg → 2 paquets chacun, 6 au total).
 * `packedCount` reste null si aucune ligne ne porte de packaging ; les
 * métadonnées de colis (type, taille) viennent du premier packaging non nul
 * (la taille est définie au catalogue, identique entre PDV).
 * Lot 2 — `predictedQuantity` : besoin prédit BRUT (Σ `totalQuantity`, AVANT le
 * slider % d'ajustement), distinct de `targetQuantity` (cible ajustée).
 */
export function aggregateRestockOutcomesByItem(rows = []) {
  const byItem = {}
  rows.forEach((row) => {
    if (!row || !row.itemKey) return
    const outcome = computeRestockOutcome(row)
    const entry = byItem[row.itemKey] || (byItem[row.itemKey] = {
      itemKey: row.itemKey,
      unit: row.unit ?? null,
      predictedQuantity: 0,
      targetQuantity: 0,
      remainingQuantity: 0,
      gap: 0,
      coveredQuantity: 0,
      surplusLoose: 0,
      finalStock: 0,
      packedCount: null,
      packagingType: null,
      packagingUnitNumber: null,
      packagingUnit: null,
      shopCount: 0,
    })
    entry.predictedQuantity += toNumber(row.totalQuantity)
    entry.targetQuantity += toNumber(row.targetQuantity)
    entry.remainingQuantity += toNumber(row.remainingQuantity)
    entry.gap += outcome.gap
    entry.coveredQuantity += toNumber(row.restockQuantity)
    entry.surplusLoose += outcome.surplusLoose
    entry.finalStock += outcome.finalStock
    entry.shopCount += 1
    if (row.packaging) {
      entry.packedCount = (entry.packedCount ?? 0) + toNumber(row.packaging.packedCount)
      if (!entry.packagingType) {
        entry.packagingType = row.packaging.packagingType ?? null
        entry.packagingUnitNumber = toNumber(row.packaging.packagingUnitNumber) || null
        entry.packagingUnit = row.packaging.packagingUnit ?? null
      }
    }
  })
  return byItem
}
