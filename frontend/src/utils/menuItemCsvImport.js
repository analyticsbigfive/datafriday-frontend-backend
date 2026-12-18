// Résolution des lignes de recette d'un CSV Menu Item (format « une ligne par ligne de recette »).
// Règle : l'ID de la ligne (Line Item ID) l'emporte s'il existe dans ce compte, sinon le NOM.

const norm = (v) => String(v ?? '').trim().toLowerCase()

/**
 * @param {Array<{type:string, id?:string, name?:string, qty?:any}>} lines
 * @param {{ ingredient, component, packaging, menuItem }} lookups chacun { ids:Set<string>, nameToId:Map<string,string> }
 * @param {{ selfId?: string }} [opts] selfId : ID de l'article lui-même (un combo ne se contient pas)
 * @returns {{ ingredients:Array, components:Array, packagings:Array, comboItems:Array,
 *             pendingCombos:Array<{refId:string,name:string,quantity:number}>, unresolved:Array<{type:string,name:string}> }}
 */
export function resolveMenuItemRecipeLines(lines, lookups, { selfId = '' } = {}) {
  const out = { ingredients: [], components: [], packagings: [], comboItems: [], pendingCombos: [], unresolved: [] }
  const pick = (kind, line) => {
    const lk = lookups[kind]
    const id = String(line.id ?? '').trim()
    if (id && lk.ids.has(id)) return id
    return lk.nameToId.get(norm(line.name)) || ''
  }
  for (const line of lines || []) {
    const qty = Number(line.qty) || 0
    if (!qty) continue
    const type = norm(line.type)
    const label = String(line.name || line.id || '')
    if (type === 'ingredient') {
      const id = pick('ingredient', line)
      if (id) out.ingredients.push({ ingredientId: id, numberOfUnits: qty })
      else out.unresolved.push({ type: 'Ingredient', name: label })
    } else if (type === 'component') {
      const id = pick('component', line)
      if (id) out.components.push({ componentId: id, numberOfUnits: qty })
      else out.unresolved.push({ type: 'Component', name: label })
    } else if (type === 'packaging') {
      const id = pick('packaging', line)
      if (id) out.packagings.push({ packagingId: id, numberOfUnits: qty })
      else out.unresolved.push({ type: 'Packaging', name: label })
    } else if (type === 'menu item' || type === 'combo item') {
      const id = pick('menuItem', line)
      if (id) {
        if (id !== selfId) out.comboItems.push({ childId: id, quantity: qty })
      } else if (String(line.name || '').trim()) {
        // Peut désigner un article créé PENDANT cet import : résolu en passe 2 par son nom.
        out.pendingCombos.push({ refId: String(line.id ?? '').trim(), name: String(line.name).trim(), quantity: qty })
      } else {
        out.unresolved.push({ type: 'Menu Item', name: label })
      }
    }
  }
  return out
}

/** Noms de saisons (séparés par « ; ») -> IDs ; les noms inconnus sont ignorés. */
export function resolveSeasonIds(cell, seasonNameToId) {
  return String(cell ?? '').split(';').map((s) => s.trim()).filter(Boolean)
    .map((n) => seasonNameToId.get(norm(n))).filter(Boolean)
}

/** Texte « a; b » -> ['a', 'b'] */
export function splitSemicolonList(cell) {
  return String(cell ?? '').split(';').map((s) => s.trim()).filter(Boolean)
}
