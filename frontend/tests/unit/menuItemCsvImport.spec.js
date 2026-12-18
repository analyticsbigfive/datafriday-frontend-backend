import { resolveMenuItemRecipeLines, resolveSeasonIds, splitSemicolonList } from '@/utils/menuItemCsvImport'

const lk = (ids, names) => ({ ids: new Set(ids), nameToId: new Map(Object.entries(names)) })
const lookups = {
  ingredient: lk(['i1', 'i2'], { steak: 'i1' }),
  component: lk(['c1'], { sauce: 'c1' }),
  packaging: lk(['p1'], { boîte: 'p1' }),
  menuItem: lk(['mi1', 'mi2'], { frites: 'mi2' }),
}

describe('resolveMenuItemRecipeLines', () => {
  it('l ID l emporte sur le nom', () => {
    const r = resolveMenuItemRecipeLines([{ type: 'Ingredient', id: 'i2', name: 'Steak', qty: '2' }], lookups)
    expect(r.ingredients).toEqual([{ ingredientId: 'i2', numberOfUnits: 2 }])
  })

  it('repli sur le nom quand l ID est inconnu ou vide', () => {
    const r = resolveMenuItemRecipeLines([
      { type: 'Ingredient', id: 'zzz', name: 'Steak', qty: '1' },
      { type: 'Component', id: '', name: 'Sauce', qty: '1' },
      { type: 'Packaging', name: 'Boîte', qty: '1' },
    ], lookups)
    expect(r.ingredients[0].ingredientId).toBe('i1')
    expect(r.components[0].componentId).toBe('c1')
    expect(r.packagings[0].packagingId).toBe('p1')
  })

  it('signale les lignes introuvables et ignore les quantités nulles', () => {
    const r = resolveMenuItemRecipeLines([
      { type: 'Ingredient', id: 'x', name: 'Inconnu', qty: '1' },
      { type: 'Ingredient', id: 'i1', name: 'Steak', qty: '0' },
    ], lookups)
    expect(r.ingredients).toEqual([])
    expect(r.unresolved).toEqual([{ type: 'Ingredient', name: 'Inconnu' }])
  })

  it('Menu Item : résolu par ID/nom, jamais l article lui-même, nom inconnu différé', () => {
    const r = resolveMenuItemRecipeLines([
      { type: 'Menu Item', id: 'mi2', name: 'Frites', qty: '1' },
      { type: 'Menu Item', id: 'mi1', name: 'Burger', qty: '1' },
      { type: 'Menu Item', id: '', name: 'Nouveau dans le fichier', qty: '3' },
    ], lookups, { selfId: 'mi1' })
    expect(r.comboItems).toEqual([{ childId: 'mi2', quantity: 1 }])
    expect(r.pendingCombos).toEqual([{ refId: '', name: 'Nouveau dans le fichier', quantity: 3 }])
  })
})

describe('listes', () => {
  it('saisons par nom, inconnues ignorées', () => {
    const map = new Map([['hiver', 's1'], ['été', 's2']])
    expect(resolveSeasonIds('Hiver; Été; Autre', map)).toEqual(['s1', 's2'])
    expect(resolveSeasonIds('', map)).toEqual([])
  })
  it('split point-virgule', () => {
    expect(splitSemicolonList('Gluten; Lait ;')).toEqual(['Gluten', 'Lait'])
  })
})
