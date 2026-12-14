import { buildPreEventExpected, expectedKey, flattenExpectedUnits } from '@/utils/preEventExpected'

const K = expectedKey

describe('buildPreEventExpected', () => {
  it('returns null without the server `expected` blob (backend antérieur → « serveur non à jour »)', () => {
    expect(buildPreEventExpected(null)).toBeNull()
    expect(buildPreEventExpected({ baseline: {}, movements: [] })).toBeNull()
    expect(buildPreEventExpected({})).toBeNull()
  })

  // ── Chemin nominal : blob `expected` normalisé côté serveur (BUG-232) ───────

  it('uses the server-normalized `expected` blob when present (passthrough, flattened)', () => {
    const out = buildPreEventExpected({
      baseline: { el1: { beer: { packedUnits: 9, looseUnits: 9 } } },
      expected: { el1: { beer: { packed: 2, loose: 8.505 } }, el2: { coke: { packed: 5, loose: 0 } } },
      movements: [],
    })
    // `units` reste null tant que le serveur n'envoie ni `units` ni `unitsPerPack`
    // (réponse d'un backend antérieur à BUG-239) — aucun total fabriqué.
    expect(out[K('el1', 'beer')]).toEqual({ packed: 2, loose: 8.51, units: null })
    expect(out[K('el2', 'coke')]).toEqual({ packed: 5, loose: 0, units: null })
    expect(Object.keys(out)).toHaveLength(2)
  })

  it('ignores `movements` entirely when `expected` is present (even contradictory ones)', () => {
    const out = buildPreEventExpected({
      baseline: { el1: { beer: { packedUnits: 1, looseUnits: 0 } } },
      expected: { el1: { beer: { packed: 3, loose: 2 } } },
      movements: [{ elementId: 'el1', menuItemId: 'beer', packedDelta: -99, looseDelta: -99 }],
    })
    expect(out[K('el1', 'beer')]).toEqual({ packed: 3, loose: 2, units: null })
  })

  // ── BUG-239 : le serveur peut avoir calculé avec une AUTRE taille de paquet ──

  it('re-splits the expected units into the packed size of the displayed referential', () => {
    // Serveur : 3 packs de 12 = 36 unités. Écran : packs de 24 → 1 pack + 12 en vrac.
    const out = buildPreEventExpected(
      {
        baseline: { el1: { coke: { packedUnits: 3, looseUnits: 0 } } },
        expected: { el1: { coke: { packed: 3, loose: 0, units: 36, unitsPerPack: 12 } } },
      },
      { unitsPerItemId: { coke: 24 } },
    )
    expect(out[K('el1', 'coke')]).toEqual({ packed: 1, loose: 12, units: 36 })
  })

  it('q = 1 (unite reelle) : pas de re-decoupage, tout le total en unites', () => {
    const out = buildPreEventExpected(
      { expected: { el1: { biere: { packed: 3, loose: 0, units: 90, unitsPerPack: 30 } } } },
      { unitsPerItemId: { biere: 1 } },
    )
    expect(out[K('el1', 'biere')]).toEqual({ packed: 90, loose: 0, units: 90 })
  })

  it('leaves the server split untouched when both sides agree on the packed size', () => {
    const out = buildPreEventExpected(
      {
        baseline: { el1: { coke: { packedUnits: 3, looseUnits: 0 } } },
        expected: { el1: { coke: { packed: 3, loose: 0, units: 72, unitsPerPack: 24 } } },
      },
      { unitsPerItemId: { coke: 24 } },
    )
    expect(out[K('el1', 'coke')]).toEqual({ packed: 3, loose: 0, units: 72 })
  })

  it('keeps the server split when the displayed referential has no packed size', () => {
    const out = buildPreEventExpected({
      baseline: { el1: { coke: { packedUnits: 3, looseUnits: 0 } } },
      expected: { el1: { coke: { packed: 3, loose: 0, units: 36, unitsPerPack: 12 } } },
    })
    expect(out[K('el1', 'coke')]).toEqual({ packed: 3, loose: 0, units: 36 })
  })

  it('derives the total from packed × unitsPerPack when the server omits `units`', () => {
    const out = buildPreEventExpected(
      {
        baseline: { el1: { coke: { packedUnits: 2, looseUnits: 6 } } },
        expected: { el1: { coke: { packed: 2, loose: 6, unitsPerPack: 12 } } },
      },
      { unitsPerItemId: { coke: 24 } },
    )
    // 2 × 12 + 6 = 30 unités → 1 pack de 24 + 6.
    expect(out[K('el1', 'coke')]).toEqual({ packed: 1, loose: 6, units: 30 })
  })

  it('never returns negatives from the server blob (normalized upstream, BUG-232 repro)', () => {
    // Barre chocolatée 1A : la Logistique casse un pack au lieu de laisser le
    // vrac passer négatif — le blob serveur reflète déjà cette normalisation.
    const out = buildPreEventExpected({
      baseline: { el1: { choco: { packedUnits: 3, looseUnits: 0 } } },
      expected: { el1: { choco: { packed: 2, loose: 5 } } },
    })
    expect(out[K('el1', 'choco')].packed).toBeGreaterThanOrEqual(0)
    expect(out[K('el1', 'choco')].loose).toBeGreaterThanOrEqual(0)
    expect(out[K('el1', 'choco')]).toEqual({ packed: 2, loose: 5, units: null })
  })

})


// ── flattenExpectedUnits — badge « Attendu » de section pre-event ─────────────
// (réunion Bertrand 2026-08-19 : post-event précédent + Logistique, plus le
// plan Stockup sauvegardé).

describe('flattenExpectedUnits', () => {
  it('null sans index (pas de baseline / permission absente)', () => {
    expect(flattenExpectedUnits(null)).toBeNull()
    expect(flattenExpectedUnits(undefined)).toBeNull()
  })

  it('passe le total serveur tel quel quand `units` est présent', () => {
    const out = flattenExpectedUnits({ [K('el1', 'beer')]: { packed: 2, loose: 3, units: 51 } })
    expect(out[K('el1', 'beer')]).toBe(51)
  })

  it('conserve un total serveur négatif (signal, jamais clampé)', () => {
    const out = flattenExpectedUnits({ [K('el1', 'beer')]: { packed: 0, loose: 0, units: -3 } })
    expect(out[K('el1', 'beer')]).toBe(-3)
  })

  it('sans `units` ni taille écran : packed + loose (facteur 1)', () => {
    const out = flattenExpectedUnits({ [K('el1', 'beer')]: { packed: 2, loose: 3, units: null } })
    expect(out[K('el1', 'beer')]).toBe(5)
  })

  it('sans `units` mais taille de paquet ÉCRAN connue : packed × taille + loose', () => {
    // Champ légendé « Nombre de Cartons de 24 » → le badge somme ce que
    // l'écran montre (2 × 24 + 3 = 51), pas un packed+loose contradictoire.
    const out = flattenExpectedUnits(
      { [K('el1', 'beer')]: { packed: 2, loose: 3, units: null } },
      { unitsPerItemId: { beer: 24 } },
    )
    expect(out[K('el1', 'beer')]).toBe(51)
  })
})
