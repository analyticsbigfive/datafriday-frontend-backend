import { parseCsvBoolean } from '@/utils/csvBoolean'

describe('parseCsvBoolean', () => {
  it.each(['oui', 'OUI', ' Yes ', 'true', 'TRUE', 'vrai', '1'])('%s -> true', (v) => {
    expect(parseCsvBoolean(v)).toBe(true)
  })
  it.each(['non', 'No', 'false', 'FALSE', 'faux', '0', '', '  ', null, undefined, 'peut-etre'])('%s -> false', (v) => {
    expect(parseCsvBoolean(v)).toBe(false)
  })
})
