import { loadPersistedFilters, savePersistedFilters, pickString, pickStringList } from '@/utils/persistedFilters'

describe('persistedFilters', () => {
  beforeEach(() => localStorage.clear())

  it('relit ce qui a été sauvegardé', () => {
    savePersistedFilters('k', { searchQuery: 'x', selectedSeasons: ['s1'], selectedType: null })
    const saved = loadPersistedFilters('k')
    expect(pickString(saved, 'searchQuery', '')).toBe('x')
    expect(pickString(saved, 'selectedType', null)).toBeNull()
    expect(pickStringList(saved, 'selectedSeasons')).toEqual(['s1'])
  })

  it('ignore un JSON corrompu ou absent', () => {
    expect(loadPersistedFilters('absent')).toEqual({})
    localStorage.setItem('k', '{pas du json')
    expect(loadPersistedFilters('k')).toEqual({})
    localStorage.setItem('k', '[1,2]')
    expect(loadPersistedFilters('k')).toEqual({})
  })
})
