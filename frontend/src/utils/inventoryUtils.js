import { marketPricePackSize, packagingTypeOf } from '@/utils/marketPricePackSize'
import { createMenuItemIndex } from '@/utils/inventoryLookupIndex'
// Utility functions for calculating inventory from menu items

// NOTE: les types TS sont supprimés, les imports de type ne sont plus nécessaires
// import { MenuItem } from '../App';
// import { MenuItemData, MenuItemComponent } from '../components/types/menu-types';

const normName = (v) => String(v ?? '').trim().toLowerCase();

// ── Décomposition ComponentDefinition → ingrédients feuilles (F6) ────────────
// Décision 2026-07-18 : côté SPACE INVENTORY, un composant n'est PLUS éclaté en
// sous-ingrédients — il reste une ligne comptable telle quelle. Le restock
// (stockPlanning.expandMenuItemStock) conserve l'éclatement F6 (« on ne commande
// pas un composant »). ⚠️ Identités désormais asymétriques : l'inventaire compte
// le composant, le restock réarme ses feuilles — le netting comptage↔réarmement
// ne joint plus sur ces lignes (question posée dans QUESTIONS_A_BERTRAND).
// Les 3 helpers ci-dessous restent utilisés par le restock.

/**
 * Identité de jointure d'un sous-élément — DOIT être identique inventaire ⇄ restock.
 * marketPriceId (matière achetée = vraie identité) → sourceId → id → null.
 */
export function componentIngredientId(sub) {
  return sub?.marketPriceId || sub?.sourceId || sub?.id || null;
}

/**
 * Résout le ComponentDefinition catalogue référencé par `component`.
 * Un sous-`Component` ne porte PAS d'id de réf vers le parent (cf. modèle de données)
 * → match par sourceId/id puis par NOM normalisé (chemin fiable pour les sous-composants).
 */
export function resolveComponentDef(component, components) {
  if (!component || !Array.isArray(components) || !components.length) return null;
  const cid = component.sourceId ?? component.id ?? null;
  const cname = normName(component.name);
  return (
    (cid != null && components.find((c) => c.id === cid || c.sourceId === cid)) ||
    (cname ? components.find((c) => normName(c.name) === cname) : null) ||
    null
  );
}

/**
 * Aplatit un ComponentDefinition en ses ingrédients feuilles (récursif, anti-cycle).
 * Retourne [{ id, sourceId, name, unit, qtyFactor }] où `qtyFactor` = produit des
 * (numberOfUnits / numberOfUnitsRecipe) le long de l'arbre — facteur BOM à multiplier
 * par la quantité de composant côté restock ; ignoré côté inventaire (présence seule).
 */
export function flattenComponentDef(def, components, depth = 0, visited = null, factor = 1) {
  const MAX_DEPTH = 10;
  if (!def || depth > MAX_DEPTH) return [];
  const seen = visited || new Set();
  const key = def.id || normName(def.name);
  if (key && seen.has(key)) return []; // anti-cycle (A→B→A par nom)
  if (key) seen.add(key);
  const recipe = Number(def.numberOfUnitsRecipe) > 0 ? Number(def.numberOfUnitsRecipe) : 1;
  const out = [];
  for (const sub of def.subComponents || []) {
    const units = Number(sub?.numberOfUnits) > 0 ? Number(sub.numberOfUnits) : 1;
    const subFactor = (factor * units) / recipe;
    if (sub?.itemType === 'Component') {
      const childDef = resolveComponentDef(sub, components);
      if (childDef && Array.isArray(childDef.subComponents) && childDef.subComponents.length) {
        out.push(...flattenComponentDef(childDef, components, depth + 1, seen, subFactor));
        continue;
      }
      // Sous-composant sans def catalogue → traité en feuille ci-dessous (fallback).
    }
    const name = String(sub?.name ?? '').trim();
    if (!name) continue;
    out.push({
      id: componentIngredientId(sub),
      sourceId: sub?.sourceId ?? null,
      name,
      unit: sub?.unit || 'unit',
      qtyFactor: subFactor,
      // BUG-292-01 — champs AJOUTÉS (aucun consommateur existant ne les lit) :
      // la feuille de course groupe par fournisseur, et une feuille qui perd son
      // `marketPriceId` en chemin atterrit dans « fournisseur inconnu ».
      marketPriceId: sub?.marketPriceId ?? null,
      supplierId: sub?.supplierId ?? null,
      supplierName: sub?.supplierName ?? null,
    });
  }
  return out;
}

/**
 * Recursively expands menu items into their component ingredients
 * For Combo items with "Ready for Sale" = "No", it will expand to show their components/ingredients
 * instead of showing the combo item itself
 */
export function expandInventoryItems(menuItems, allMenuItemsData, depth = 0) {
  const MAX_DEPTH = 10; // Prevent infinite recursion
  if (depth > MAX_DEPTH) {
    console.warn('Maximum recursion depth reached in expandInventoryItems');
    return [];
  }

  const inventoryMap = new Map();

  menuItems.forEach(menuItem => {
    // Find the full menu item data
    const menuItemData = allMenuItemsData.find(
      mi => mi.name === menuItem.name || mi.id === menuItem.id,
    );

    if (!menuItemData) {
      // If no data found, just add the item as-is
      if (!inventoryMap.has(menuItem.name)) {
        inventoryMap.set(menuItem.name, {
          name: menuItem.name,
          id: menuItem.id,
          isExpanded: false,
        });
      }
      return;
    }

    // Check if this is a combo item with "Ready for Sale" = "No"
    const shouldExpand =
      menuItemData.comboItem === 'Yes' && menuItemData.readyForSale === 'No';

    if (shouldExpand && menuItemData.components && menuItemData.components.length > 0) {
      // Expand this item - recursively process its components
      console.log(
        `Expanding menu item "${menuItemData.name}" (Ready for Sale: No)`,
      );

      menuItemData.components.forEach(component => {
        // Check if this component is itself a menu item that should be expanded
        const componentMenuItem = allMenuItemsData.find(
          mi => mi.name === component.name || mi.id === component.sourceId,
        );

        if (
          componentMenuItem &&
          componentMenuItem.comboItem === 'Yes' &&
          componentMenuItem.readyForSale === 'No'
        ) {
          // Recursively expand this component
          const expandedComponents = expandInventoryItems(
            [{ name: component.name, id: component.id }],
            allMenuItemsData,
            depth + 1,
          );
          expandedComponents.forEach(item => {
            if (!inventoryMap.has(item.name)) {
              inventoryMap.set(item.name, item);
            }
          });
        } else {
          // Add the component as-is (it's either an ingredient or a ready-for-sale item)
          if (!inventoryMap.has(component.name)) {
            inventoryMap.set(component.name, {
              name: component.name,
              id: component.id,
              isExpanded: true,
            });
          }
        }
      });
    } else {
      // Don't expand - add the item as-is
      if (!inventoryMap.has(menuItemData.name)) {
        inventoryMap.set(menuItemData.name, {
          name: menuItemData.name,
          id: menuItemData.id,
          isExpanded: false,
        });
      }
    }
  });

  return Array.from(inventoryMap.values());
}

/**
 * Checks if a menu item should be expanded in inventory
 */
export function shouldExpandMenuItem(menuItemData) {
  if (!menuItemData) return false;
  return menuItemData.comboItem === 'Yes' && menuItemData.readyForSale === 'No';
}

/**
 * Gets inventory items for display, with expansion logic
 * This replaces the simple menuItems list with an expanded version
 */
export function getExpandedInventoryForElement(element, allMenuItemsData) {
  const menuItems = element.menuItems || [];

  // Get expanded inventory
  const expandedItems = expandInventoryItems(menuItems, allMenuItemsData);

  // Preserve quantity information if available
  return expandedItems.map(item => {
    const originalItem = menuItems.find(mi => mi.name === item.name);
    return {
      ...item,
      quantity: originalItem?.quantity,
      initialQuantity: originalItem?.initialQuantity,
    };
  });
}

/**
 * Builds a consolidated inventory view showing base components/ingredients
 * and which menu items (sold at this F&B element) use each item.
 *
 * @param {Array} availableMenuItems   Menu items sold at this F&B element
 * @param {Array} allMenuItemsData     Full menu items catalog
 * @param {Array} [marketPrices]       Market price catalog (for image lookup)
 * @param {boolean} [skipImages=false] Skip eager image enrichment
 * @param {Array} [components]         Component definitions (for packaging/unit lookup)
 */
export function buildConsolidatedInventory(
  availableMenuItems,
  allMenuItemsData,
  marketPrices,
  skipImages = false,
  components,
) {
  // Map to track: component/ingredient name -> Set of menu item names that use it
  const inventoryMap = new Map();

  // Recherches dans le catalogue par clé (mêmes résultats que les anciens `.find`, voir
  // utils/inventoryLookupIndex) : sans cela chaque ligne parcourait tout le catalogue.
  const menuIndex = createMenuItemIndex(allMenuItemsData);

  // Helper function to recursively get all components/ingredients from a menu item
  const getAllComponentsAndIngredients = (menuItem, depth = 0) => {
    const MAX_DEPTH = 10;
    if (depth > MAX_DEPTH) return [];

    const result = [];

    if (!menuItem.components || menuItem.components.length === 0) {
      return result;
    }

    // BUG-292-01 — nature du PARENT : un combo est un panier qu'on ouvre.
    const isCombo = menuItem.comboItem === 'Yes';

    menuItem.components.forEach(component => {
      // Check if this is a packaging item - packaging should NOT be inherited from combo items
      // Packaging must be explicitly added to each menu item
      const categoryLower = String(component.category ?? '').toLowerCase();
      const storageTypeLower = String(component.storageType ?? '').toLowerCase();
      const sourceId = String(component.sourceId ?? component.id ?? '').toLowerCase();

      const isPackaging =
        categoryLower.includes('packaging') ||
        categoryLower.includes('emballage') ||
        storageTypeLower === 'material' ||
        sourceId.startsWith('pkg-');

      // Skip packaging items during recursive expansion
      if (isPackaging) {
        console.log(
          `[Inventory] Skipping packaging "${component.name}" during recursive expansion of "${menuItem.name}"`,
        );
        return;
      }

      // Find if this component is itself a menu item that should be expanded
      const componentMenuItem = menuIndex.firstByIdOrName(component.sourceId, component.name);

      if (componentMenuItem && (isCombo || componentMenuItem.comboItem === 'Yes')) {
        // BUG-002/Q18 (Bertrand, 2026-07-24) : comboItem='Yes' explose TOUJOURS en
        // ses constituants, indépendamment de son propre readyForSale.
        // BUG-292-01 : la récursion suit le PARENT autant que l'enfant. Un combo est
        // un panier qu'on ouvre, et chaque constituant redevient un menu item
        // ordinaire — y compris quand c'est le parent qui est le combo. Sans le
        // `isCombo`, un constituant readyForSale='No' d'un combo restait UNE ligne
        // ici alors que le stock-up et le réarmement émettaient ses composants :
        // deux listes différentes pour le même stand.
        const subComponents = getAllComponentsAndIngredients(
          componentMenuItem,
          depth + 1,
        );
        result.push(...subComponents);
      } else if (String(component.name ?? '').trim()) {
        // Composant ou ingrédient = ligne comptable telle quelle : PAS d'éclatement
        // en sous-ingrédients (décision 2026-07-18, généralisée au réarmement par
        // BUG-292-01 — c'est désormais la règle partout sauf feuille de course).
        // Nom requis : une entrée sans nom deviendrait une clé Map undefined →
        // crash au sort.
        result.push({
          name: component.name,
          // BUG-292-01 : identité CATALOGUE (marketPriceId → sourceId → id), la même
          // que `stockPlanning`/`menuItemExpansion`. `component.id` était la PK de la
          // LIGNE DE RECETTE : le comptage et le réarmement désignaient le même objet
          // physique par deux clés différentes, donc le netting ne joignait pas.
          id: componentIngredientId(component) ?? component.id,
        });
      }
    });

    return result;
  };

  // Process each menu item that's available for this F&B element
  availableMenuItems.forEach(menuItem => {
    // readyForSale=Yes always wins on its own name (BUG-048) — no exception for the
    // mono-ingredient case anymore: it no longer collapses into its ingredient's
    // Market Price, even when the recipe has exactly one Ingredient.

    // For menu items that are ready for sale, they appear as inventory items themselves
    // Exception : comboItem='Yes' (BUG-002/Q18, décision Bertrand 2026-07-24) explose
    // TOUJOURS en ses constituants, indépendamment de son propre readyForSale.
    if (menuItem.readyForSale === 'Yes' && menuItem.comboItem !== 'Yes') {
      // This item is sold directly - add the item itself to inventory
      if (!inventoryMap.has(menuItem.name)) {
        inventoryMap.set(menuItem.name, {
          id: menuItem.id,
          usedIn: new Set(),
          usedInDetails: [],
        });
      }

      // Add the menu item to its own "used in" list since it's sold as itself
      const entry = inventoryMap.get(menuItem.name);
      if (!entry.usedIn.has(menuItem.name)) {
        entry.usedIn.add(menuItem.name);
        entry.usedInDetails.push({
          name: menuItem.name,
          id: menuItem.id,
          picture: menuItem.picture,
        });
      }

      // For ready-for-sale items, ONLY add packaging components to inventory, not ingredients
      if (menuItem.components && menuItem.components.length > 0) {
        menuItem.components.forEach(component => {
          const categoryLower = String(component.category ?? '').toLowerCase();
          const storageTypeLower = String(component.storageType ?? '').toLowerCase();
          const sourceId = String(component.sourceId ?? component.id ?? '').toLowerCase();

          const isPackaging =
            categoryLower.includes('packaging') ||
            categoryLower.includes('emballage') ||
            storageTypeLower === 'material' ||
            sourceId.startsWith('pkg-');

          console.log(
            `[Inventory] Checking component "${component.name}" for ready-for-sale item "${menuItem.name}":`,
            {
              category: component.category,
              storageType: component.storageType,
              sourceId: component.sourceId || component.id,
              isPackaging,
            },
          );

          if (isPackaging) {
            if (!inventoryMap.has(component.name)) {
              inventoryMap.set(component.name, {
                // BUG-292-01 — identité catalogue, cf. getAllComponentsAndIngredients.
                id: componentIngredientId(component) ?? component.id,
                usedIn: new Set(),
                usedInDetails: [],
              });
            }

            const entry2 = inventoryMap.get(component.name);
            if (!entry2.usedIn.has(menuItem.name)) {
              entry2.usedIn.add(menuItem.name);
              entry2.usedInDetails.push({
                name: menuItem.name,
                id: menuItem.id,
                picture: menuItem.picture,
              });
            }
          }
        });
      }

      // Skip processing ingredients/components for ready-for-sale items
      return;
    }

    // For items not ready for sale, add them to inventory if they have no components
    if (!menuItem.components || menuItem.components.length === 0) {
      if (!inventoryMap.has(menuItem.name)) {
        inventoryMap.set(menuItem.name, {
          id: menuItem.id,
          usedIn: new Set(),
          usedInDetails: [],
        });
      }
      // L'article est sa propre ligne de stock : il se couvre lui-même (sinon le
      // rapport « stocks ↔ menus » le compte à tort comme menu non couvert).
      const selfEntry = inventoryMap.get(menuItem.name);
      if (!selfEntry.usedIn.has(menuItem.name)) {
        selfEntry.usedIn.add(menuItem.name);
        selfEntry.usedInDetails.push({
          name: menuItem.name,
          id: menuItem.id,
          picture: menuItem.picture,
        });
      }
      return;
    }

    // Get all components/ingredients from this menu item (recursively)
    // This will exclude packaging items as they should not be inherited
    const allComponents = getAllComponentsAndIngredients(menuItem);

    // Track each component and which menu item uses it
    allComponents.forEach(component => {
      if (!inventoryMap.has(component.name)) {
        inventoryMap.set(component.name, {
          id: component.id,
          usedIn: new Set(),
          usedInDetails: [],
        });
      }

      const entry = inventoryMap.get(component.name);

      // Only add this menu item if it hasn't been added already
      if (!entry.usedIn.has(menuItem.name)) {
        entry.usedIn.add(menuItem.name);
        entry.usedInDetails.push({
          name: menuItem.name,
          id: menuItem.id,
          picture: menuItem.picture,
        });
      }
    });

    // Now process packaging items that are directly added to this menu item
    // Packaging is NOT inherited from combo items - must be explicitly added
    let addedDirectPackaging = false;
    if (menuItem.components && menuItem.components.length > 0) {
      menuItem.components.forEach(component => {
        const categoryLower = String(component.category ?? '').toLowerCase();
        const storageTypeLower = String(component.storageType ?? '').toLowerCase();
        const sourceId = String(component.sourceId ?? component.id ?? '').toLowerCase();

        const isPackaging =
          categoryLower.includes('packaging') ||
          categoryLower.includes('emballage') ||
          storageTypeLower === 'material' ||
          sourceId.startsWith('pkg-');

        if (isPackaging) {
          console.log(
            `[Inventory] Adding packaging "${component.name}" directly from "${menuItem.name}"`,
          );

          if (!inventoryMap.has(component.name)) {
            inventoryMap.set(component.name, {
              // BUG-292-01 — identité catalogue, cf. getAllComponentsAndIngredients.
              id: componentIngredientId(component) ?? component.id,
              usedIn: new Set(),
              usedInDetails: [],
            });
          }

          const entry = inventoryMap.get(component.name);
          if (!entry.usedIn.has(menuItem.name)) {
            entry.usedIn.add(menuItem.name);
            entry.usedInDetails.push({
              name: menuItem.name,
              id: menuItem.id,
              picture: menuItem.picture,
            });
          }
          addedDirectPackaging = true;
        }
      });
    }

    // Filet de sécurité : un article vendu ne peut jamais produire 0 ligne à
    // compter. Si l'expansion recette n'a donné aucune feuille exploitable
    // (components sans nom, tous packaging hérités, sous-combos vides…), on
    // retombe sur « l'article est sa propre ligne de stock ».
    if (allComponents.length === 0 && !addedDirectPackaging) {
      console.log(
        `[Inventory] Expansion vide pour "${menuItem.name}" (components présents mais aucune feuille nommée) — fallback sur l'article lui-même`,
      );
      if (!inventoryMap.has(menuItem.name)) {
        inventoryMap.set(menuItem.name, {
          id: menuItem.id,
          usedIn: new Set(),
          usedInDetails: [],
        });
      }
      const fallbackEntry = inventoryMap.get(menuItem.name);
      if (!fallbackEntry.usedIn.has(menuItem.name)) {
        fallbackEntry.usedIn.add(menuItem.name);
        fallbackEntry.usedInDetails.push({
          name: menuItem.name,
          id: menuItem.id,
          picture: menuItem.picture,
        });
      }
    }
  });

  // Convert map to array, resolving market-price / component packaging metadata.
  // 5-step enrichment (port of versionReact inventoryUtils.ts) — these fields
  // (marketPriceId / inventoryPackagingId / inventoryQuantityPackaged / unit) drive
  // the inventory-counting UI and the restock packed-quantity math.
  // Le drawer Market Price « Inventory Information » persiste la qté/paquet dans
  // `packedUnits` (jamais dans `inventoryQuantityPackaged`, réservé au backend) :
  // on replie donc sur `packedUnits` quand `inventoryQuantityPackaged` est vide/0.
  // Repli `unitsPerPurchase` (qté par achat de CETTE variante) : une variante de Market Price
  // à `packedUnits` 0/vide (ex. « Barquette Hot dog / 0000000 », 100 par pack) ne doit pas
  // retomber sur un autre fournisseur du même nom.
  // Market Price : règle unique de marketPricePackSize (achat / stockage). Composant : lecture
  // historique inchangée (le composant n'a pas de phrase d'achat).
  const resolveQtyPackaged = (src) => marketPricePackSize(src) ?? src?.inventoryQuantityPackaged;
  const resolveComponentQty = (src) =>
    Number(src?.inventoryQuantityPackaged) > 0
      ? src.inventoryQuantityPackaged
      : Number(src?.packedUnits) > 0
        ? src.packedUnits
        : Number(src?.unitsPerPurchase) > 0
          ? src.unitsPerPurchase
          : src?.inventoryQuantityPackaged;
  // Index marketPrices UNE fois (id + itemName) : les Step 0/2a résolvaient par
  // `marketPrices.find(...)` PAR article → O(articles × catalogue). Première
  // occurrence conservée (parité avec le premier match de `.find`).
  const mpNameKey = (v) => String(v ?? '').trim().toLowerCase();
  const mpById = new Map();
  const mpByName = new Map();
  if (Array.isArray(marketPrices)) {
    for (const mp of marketPrices) {
      if (mp?.id != null && !mpById.has(mp.id)) mpById.set(mp.id, mp);
      if (mp?.itemName != null) {
        // Ligne cochée « compter en unité » prioritaire sur les autres lignes du même nom.
        const key = mpNameKey(mp.itemName);
        const prev = mpByName.get(key);
        if (!prev || (prev.countInStockUnit !== true && mp.countInStockUnit === true)) mpByName.set(key, mp);
      }
    }
  }
  const mpLookupByName = (n) => (n == null ? undefined : mpByName.get(mpNameKey(n)));
  const result = Array.from(inventoryMap.entries())
    // Écarte toute clé falsy/vide (un component/menuItem sans nom produirait une
    // clé `undefined` → plus bas `undefined.localeCompare` au sort).
    .filter(([name]) => String(name ?? '').trim())
    .map(([name, data]) => {
    let picture;
    let marketPriceId;
    let inventoryPackagingId;
    let inventoryQuantityPackaged;
    let inventoryPackaging;
    let unit;
    let isComponent;
    let countInStockUnit = false;

    // Menu Item « Inventory Information » (inventoryNumberOfUnits / inventoryPackagingType,
    // saisie sur le form menu item). Décision dir 2026-07-13 : PRIORITAIRE sur
    // MarketPrice / ComponentDefinition. Fournit le facteur paquet (qté) + le libellé
    // packaging ; le form n'a PAS de champ unité → `unit` reste résolu via MP/Component.
    // Résolu ici une seule fois : appliqué en override sur les deux chemins (Step 0 et
    // chemin ingredient/component/marketPrice).
    //
    // ⚠️ GATE anti-défaut : le form persiste `inventoryNumberOfUnits` en `Number(x) || 1`
    // → quasi TOUS les menu items portent 1 (défaut, pas une valeur voulue). Overrider
    // sur 1 écraserait un facteur MarketPrice réel (ex. caisse de 24 → 1). On n'override
    // donc la qté QUE sur une valeur d'intention (`!== 1 && > 0`) — 1 ≡ « pas de facteur
    // paquet », no-op indistinguable du défaut. Le libellé packaging reste null-safe
    // (défaut `null` du form → seul un choix explicite override).
    const itemData = menuIndex.firstByIdOrName(data.id, name);
    const miUnits = Number(itemData?.inventoryNumberOfUnits);
    const miQtyPackaged = miUnits > 0 && miUnits !== 1 ? miUnits : null;
    const miPackaging = itemData?.inventoryPackagingType || null;

    // Step 0: Item IS itself a Market Price item (added via single-ingredient menu
    // items). In this case data.id is the Market Price ID.
    if (marketPrices && marketPrices.length > 0) {
      const directMarketPriceItem = mpById.get(data.id) || mpLookupByName(name);
      if (directMarketPriceItem) {
        if (directMarketPriceItem.image) picture = directMarketPriceItem.image;
        marketPriceId = directMarketPriceItem.id;
        inventoryPackagingId = directMarketPriceItem.inventoryPackagingId;
        // Override Menu Item Info : la qté/paquet et le libellé packaging saisis sur
        // le menu item priment sur le MarketPrice (marketPriceId/packagingId/unit gardés).
        // Market Price coché « compter en unité » : référentiel (1, sans colis) neutralise l'override.
        const directCountUnit = directMarketPriceItem.countInStockUnit === true;
        inventoryQuantityPackaged = directCountUnit
          ? 1
          : miQtyPackaged != null ? miQtyPackaged : resolveQtyPackaged(directMarketPriceItem);
        inventoryPackaging = directCountUnit
          ? null
          : miPackaging || packagingTypeOf(directMarketPriceItem);
        unit = directMarketPriceItem.unit;

        return {
          name,
          id: data.id,
          picture,
          usedIn: data.usedInDetails,
          marketPriceId,
          inventoryPackagingId,
          inventoryQuantityPackaged,
          inventoryPackaging,
          unit,
          isComponent,
          countInStockUnit: directCountUnit,
        };
      }
    }

    // Step 1: Is this an ingredient? Look in any menu item's components.
    let ingredientComponent;
    // Seuls les menu items qui portent un composant de cette identité peuvent répondre.
    const menuItemsWithMatch = menuIndex.withComponentIdOrName(data.id, name);
    for (const menuItem of menuItemsWithMatch) {
      if (menuItem.components) {
        const component = menuItem.components.find(
          c => c.id === data.id || c.name === name,
        );
        if (component && component.itemType === 'Ingredient') {
          ingredientComponent = component;
          break;
        }
      }
    }

    // Step 2a: Ingredient -> resolve Market Price data (id/packaging/qty/unit + image).
    if (ingredientComponent && marketPrices && marketPrices.length > 0) {
      const applyMp = mp => {
        if (mp.image) picture = mp.image;
        marketPriceId = mp.id;
        inventoryPackagingId = mp.inventoryPackagingId;
        inventoryQuantityPackaged = resolveQtyPackaged(mp);
        inventoryPackaging = packagingTypeOf(mp);
        unit = mp.unit;
        countInStockUnit = mp.countInStockUnit === true;
      };
      // by marketPriceId
      if (ingredientComponent.marketPriceId) {
        const mp = mpById.get(ingredientComponent.marketPriceId);
        if (mp) applyMp(mp);
      }
      // by item name
      if (!marketPriceId && ingredientComponent.marketPriceItemName) {
        const mp = mpLookupByName(ingredientComponent.marketPriceItemName);
        if (mp) applyMp(mp);
      }
      // by component name
      if (!marketPriceId) {
        const mp = mpLookupByName(name);
        if (mp) applyMp(mp);
      }
    }

    // Step 2b: Component (not ingredient) -> resolve ComponentDefinition packaging fields.
    if (!ingredientComponent && components && components.length > 0) {
      let componentDef = components.find(c => c.id === data.id || c.name === name);

      // Fallback: search menu items to find this component, then resolve by sourceId or name.
      if (!componentDef) {
        for (const menuItem of menuItemsWithMatch) {
          if (!menuItem.components) continue;
          const comp = menuItem.components.find(c => c.id === data.id || c.name === name);
          if (comp && comp.itemType === 'Component') {
            if (comp.sourceId) {
              componentDef = components.find(c => c.id === comp.sourceId);
              if (componentDef) break;
            }
            if (!componentDef) {
              componentDef = components.find(c => c.name === comp.name);
              if (componentDef) break;
            }
          }
        }
      }

      if (componentDef) {
        inventoryPackagingId = componentDef.inventoryPackagingId;
        inventoryQuantityPackaged = resolveComponentQty(componentDef);
        inventoryPackaging = componentDef.inventoryPackaging;
        unit = componentDef.unit;
        isComponent = true;
      }
    }

    // Step 2c: override Menu Item « Inventory Information » (résolu en tête de map).
    // PRIORITAIRE sur ce qu'ont fourni ingredient / component / market price
    // (décision dir 2026-07-13). N'affecte NI unit NI marketPriceId/packagingId —
    // seulement le facteur paquet (qté) et le libellé packaging. Couvre aussi le repli
    // historique : un article ready-for-sale sans Market Price prend sa qté du menu item.
    // Neutralisé quand le Market Price résolu est coché « compter en unité » (unité réelle).
    if (miQtyPackaged != null && !countInStockUnit) inventoryQuantityPackaged = miQtyPackaged;
    if (miPackaging && !countInStockUnit) inventoryPackaging = miPackaging;

    // Step 3: Image from menu item / component catalog.
    if (!skipImages && !picture) {
      if (itemData?.picture) picture = itemData.picture;
    }

    // Step 4: Component (not ingredient) image via matching combo menu item.
    if (!skipImages && !picture && !ingredientComponent) {
      for (const menuItem of menuItemsWithMatch) {
        if (!menuItem.components) continue;
        const component = menuItem.components.find(c => c.id === data.id || c.name === name);
        if (component && component.itemType === 'Component') {
          const componentMenuItem = menuIndex.firstComboByName(component.name);
          if (componentMenuItem?.picture) {
            picture = componentMenuItem.picture;
            break;
          }
        }
      }
    }

    // Step 5: Fall back to the first "usedIn" item's picture.
    if (!picture && data.usedInDetails.length > 0) {
      picture = data.usedInDetails[0]?.picture;
    }

    return {
      name,
      id: data.id,
      picture,
      usedIn: data.usedInDetails,
      marketPriceId,
      inventoryPackagingId,
      inventoryQuantityPackaged,
      inventoryPackaging,
      unit,
      isComponent,
      countInStockUnit,
    };
  });

  // Sort by name (garde défensive : jamais de localeCompare sur undefined).
  result.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));

  return result;
}

/**
 * Enriches inventory items with images on-demand (lazy loading).
 * Ingredients → image from market prices.
 * Menu items / components → image from menu items catalog.
 */
export function enrichInventoryItemsWithImages(
  inventoryItems,
  allMenuItemsData,
  marketPrices,
) {
  if (!Array.isArray(inventoryItems)) return [];
  return inventoryItems.map((item) => {
    if (item.picture) return item;

    let picture;
    // Find if it's an ingredient via menu item components
    let ingredientComponent;
    for (const mi of allMenuItemsData || []) {
      if (mi.components) {
        const comp = mi.components.find(
          (c) => c.id === item.id || c.name === item.name,
        );
        if (comp && comp.itemType === 'Ingredient') {
          ingredientComponent = comp;
          break;
        }
      }
    }

    if (ingredientComponent && Array.isArray(marketPrices) && marketPrices.length) {
      if (ingredientComponent.marketPriceId) {
        const mp = marketPrices.find((m) => m.id === ingredientComponent.marketPriceId);
        if (mp?.image) picture = mp.image;
      }
      if (!picture && ingredientComponent.marketPriceItemName) {
        const mp = marketPrices.find((m) => m.itemName === ingredientComponent.marketPriceItemName);
        if (mp?.image) picture = mp.image;
      }
      if (!picture) {
        const mp = marketPrices.find((m) => m.itemName === item.name);
        if (mp?.image) picture = mp.image;
      }
    }

    if (!picture) {
      const mi = (allMenuItemsData || []).find(
        (m) => m.id === item.id || m.name === item.name,
      );
      if (mi?.picture) picture = mi.picture;
    }

    // Step 4: component (not ingredient) image via matching combo menu item
    if (!picture && !ingredientComponent) {
      for (const mi of allMenuItemsData || []) {
        if (!mi.components) continue;
        const component = mi.components.find(
          (c) => c.id === item.id || c.name === item.name,
        );
        if (component && component.itemType === 'Component') {
          const componentMenuItem = (allMenuItemsData || []).find(
            (m) => m.name === component.name && m.comboItem === 'Yes',
          );
          if (componentMenuItem?.picture) {
            picture = componentMenuItem.picture;
            break;
          }
        }
      }
    }

    if (!picture && Array.isArray(item.usedIn) && item.usedIn.length) {
      picture = item.usedIn[0]?.picture;
    }

    return { ...item, picture };
  });
}

/**
 * Builds inventory for Storage elements by aggregating all inventory items from F&B elements
 * that match the Storage element's storage type(s).
 *
 * Un élément de `allFBElements` peut porter `prebuiltInventory` : le résultat de
 * `buildConsolidatedInventory(availableMenuItems, allMenuItemsData, marketPrices, false, components)`
 * déjà calculé avec les MÊMES entrées. Sans lui, chaque réserve recalculait l'inventaire de chacun
 * des PdV (réserves x PdV recalculs identiques).
 */
export function buildStorageInventory(
  storageElementTypes,
  allFBElements,
  allMenuItemsData,
  selectedShopIds,
  components,
  marketPrices,
  storageTypes = [],
) {
  // CFG-2 : StorageType est un référentiel CRUD-éditable (Configurations) — la valeur portée par
  // un menu item/composant est `name` (texte libre, renommable), le code stable 'dry'/'cold'/
  // 'belowzero' attendu par les sous-types Storage du Builder vit sur `StorageType.code`
  // (uniquement les 3 lignes historiques ; `storageTypes` = liste tenant, store `storageTypes`).
  const storageTypeByNameLower = new Map(
    storageTypes.map(st => [String(st.name ?? '').toLowerCase(), st.code ?? st.id]),
  );
  const mapStorageType = menuStorageType => {
    if (!menuStorageType) return undefined;
    if (menuStorageType === 'Freezer') return 'belowzero'; // legacy : valeur écrite avant BUG-005
    return storageTypeByNameLower.get(String(menuStorageType).toLowerCase());
  };

  // Recherches par clé dans le catalogue (mêmes résultats que les anciens `.find`).
  const menuIndex = createMenuItemIndex(allMenuItemsData);
  // Types de stockage par nom d'article : même réponse pour un nom donné dans tout cet appel.
  const itemStorageTypesByName = new Map();

  // Helper function to get storage types for an inventory item
  const getItemStorageTypes = itemName => {
    if (itemStorageTypesByName.has(itemName)) return itemStorageTypesByName.get(itemName);
    const types = computeItemStorageTypes(itemName);
    itemStorageTypesByName.set(itemName, types);
    return types;
  };
  const computeItemStorageTypes = itemName => {
    // Find the menu item that matches this inventory item
    const menuItem = menuIndex.firstByName(itemName);

    if (menuItem && menuItem.storageType && menuItem.storageType.length > 0) {
      return menuItem.storageType.map(st => mapStorageType(st));
    }

    // If it's a component/ingredient, look for it in any menu item's components
    for (const menuItem2 of menuIndex.withComponentNamed(itemName)) {
      if (menuItem2.components) {
        const component = menuItem2.components.find(c => c.name === itemName);
        if (component && component.storageType) {
          const st = String(component.storageType ?? '').toLowerCase();
          if (
            st === 'dry' ||
            st === 'cold' ||
            st === 'freezer' ||
            st === 'belowzero' ||
            // 'material' = packaging/matériel (même convention que isPackaging
            // plus haut) — sans cette branche, un Storage filtré 'material'
            // était vide en permanence (BUG-020).
            st === 'material'
          ) {
            return [st === 'freezer' ? 'belowzero' : st];
          }
        }
      }
    }

    // Default to 'dry' if no storage type found
    return ['dry'];
  };

  // Helper to check if item matches storage types
  const matchesStorageTypes = itemStorageTypes => {
    // If storage element accepts all types, return true
    if (storageElementTypes.length === 0) return true;

    // Check if any of the item's storage types match the storage element's types
    return itemStorageTypes.some(itemType =>
      storageElementTypes.includes(itemType),
    );
  };

  // Map to track: inventory item name -> item details with usage info
  const storageInventoryMap = new Map();
  // entrée -> (id du PdV -> ids des menu items déjà listés dans entry.usedIn)
  const usedInSeen = new Map();

  // Filter F&B elements by selectedShopIds if provided
  const fbElementsToProcess =
    selectedShopIds && selectedShopIds.length > 0
      ? allFBElements.filter(fb => selectedShopIds.includes(fb.id))
      : allFBElements;

  // Process each F&B element
  fbElementsToProcess.forEach(fbElement => {
    if (fbElement.availableMenuItems.length === 0) return;

    // Build consolidated inventory for this F&B element (forward components so
    // packaging / unit metadata is resolved for storage items too).
    // marketPrices DOIT être le même que côté shops : sans lui, un item RFS à
    // ingrédient unique garde son nom de menu item ici mais est renommé itemName
    // market price côté shop → deux clés pour la même denrée (le ledger Logistic
    // keyé par nom perdrait les transferts shop↔storage).
    const consolidatedInventory = fbElement.prebuiltInventory ?? buildConsolidatedInventory(
      fbElement.availableMenuItems,
      allMenuItemsData,
      marketPrices,
      false,
      components,
    );

    // Add each inventory item if it matches storage types
    consolidatedInventory.forEach(inventoryItem => {
      const itemStorageTypes = getItemStorageTypes(inventoryItem.name);

      // Check if this item should be stored in this storage element
      if (matchesStorageTypes(itemStorageTypes)) {
        // Get or create entry in storage inventory
        let entry = storageInventoryMap.get(inventoryItem.name);
        if (!entry) {
          entry = {
            id: inventoryItem.id,
            name: inventoryItem.name,
            storageType: itemStorageTypes.join(', '),
            // Métadonnées market-price du consolidated (image, conditionnement…) —
            // nécessaires au popup Logistic (présélection market price, unités/pack).
            picture: inventoryItem.picture ?? null,
            marketPriceId: inventoryItem.marketPriceId ?? null,
            unit: inventoryItem.unit ?? null,
            inventoryPackagingId: inventoryItem.inventoryPackagingId ?? null,
            inventoryQuantityPackaged: inventoryItem.inventoryQuantityPackaged ?? null,
            inventoryPackaging: inventoryItem.inventoryPackaging ?? null,
            countInStockUnit: inventoryItem.countInStockUnit === true,
            usedIn: [],
          };
          storageInventoryMap.set(inventoryItem.name, entry);
        }

        // Add usage information for each menu item that uses this ingredient
        // (doublon = même PdV ET même menu item ; index par entrée au lieu d'un `.some`).
        let seenByFb = usedInSeen.get(entry);
        if (!seenByFb) {
          seenByFb = new Map();
          usedInSeen.set(entry, seenByFb);
        }
        inventoryItem.usedIn.forEach(menuItem => {
          let seenMenuItems = seenByFb.get(fbElement.id);
          if (!seenMenuItems) {
            seenMenuItems = new Set();
            seenByFb.set(fbElement.id, seenMenuItems);
          }
          const alreadyExists = seenMenuItems.has(menuItem.id);
          seenMenuItems.add(menuItem.id);

          if (!alreadyExists) {
            entry.usedIn.push({
              fbElementName: fbElement.name,
              fbElementId: fbElement.id,
              menuItemName: menuItem.name,
              menuItemId: menuItem.id,
              menuItemPicture: menuItem.picture,
            });
          }
        });
      }
    });
  });

  // Convert map to array and sort
  const result = Array.from(storageInventoryMap.values());
  result.sort((a, b) => a.name.localeCompare(b.name));

  return result;
}

/**
 * Builds inventory for Storage elements with 'merch' type by aggregating all merchandise items
 * from Merch Shop elements.
 */
export function buildMerchStorageInventory(allMerchElements) {
  // Map to track: merch item name -> item details with usage info
  const merchInventoryMap = new Map();

  // Process each Merch Shop element
  allMerchElements.forEach(merchElement => {
    if (merchElement.merchItems.length === 0) return;

    // Add each merch item
    merchElement.merchItems.forEach(item => {
      // Get or create entry in merch inventory
      let entry = merchInventoryMap.get(item.name);
      if (!entry) {
        entry = {
          id: item.id,
          name: item.name,
          usedIn: [],
        };
        merchInventoryMap.set(item.name, entry);
      }

      // Add usage information for this merch shop
      const alreadyExists = entry.usedIn.some(
        u => u.merchShopId === merchElement.id,
      );

      if (!alreadyExists) {
        entry.usedIn.push({
          merchShopName: merchElement.name,
          merchShopId: merchElement.id,
        });
      }
    });
  });

  // Convert map to array and sort
  const result = Array.from(merchInventoryMap.values());
  result.sort((a, b) => a.name.localeCompare(b.name));

  return result;
}