import { buildSupplierCsvRows, parseSupplierCsv, detectCsvDelimiter } from '@/utils/supplierCsv'

const spaces = [{ id: 'sp1', name: 'Jean Bouin' }, { id: 'sp2', name: 'Adidas arena' }]
const suppliers = [{
  id: 's1', name: 'Alazard', contactName: 'X', email: 'a@x.fr', tel: '0102', address: 'rue', city: 'Paris',
  postcode: '75000', sites: ['sp1', 'sp2'], sectors: [], notes: 'a, "b"',
}]

describe('supplierCsv', () => {
  it('exporte en-tête + lignes avec les sites par nom', () => {
    const rows = buildSupplierCsvRows(suppliers, spaces)
    expect(rows[0][0]).toBe('Nom')
    expect(rows[1][3]).toBe('0102')
    expect(rows[1][7]).toBe('Jean Bouin | Adidas arena')
  })

  it('détecte le point-virgule', () => {
    expect(detectCsvDelimiter('Nom;Email;Ville\n')).toBe(';')
    expect(detectCsvDelimiter('Nom,Email,Ville\n')).toBe(',')
  })

  it('round-trip : un export réimporté met à jour sans erreur', () => {
    const rows = buildSupplierCsvRows(suppliers, spaces)
    const text = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const { items, errors } = parseSupplierCsv(text, { spaces, suppliers })
    expect(errors).toEqual([])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ action: 'update', id: 's1' })
    expect(items[0].payload.spaceIds).toEqual(['sp1', 'sp2'])
    expect(items[0].payload.notes).toBe('a, "b"')
  })

  it('crée un nouveau fournisseur (séparateur ;) et refuse les champs manquants / sites inconnus', () => {
    const text = [
      'Nom;Contact;Email;Téléphone;Adresse;Ville;Code postal;Sites',
      'Nouveau;Jo;n@x.fr;01;rue;Lyon;69000;Jean Bouin',
      'Incomplet;;i@x.fr;;;;;',
      'SiteKO;Jo;k@x.fr;01;rue;Lyon;69000;Inconnu',
      'Nouveau;Jo;n@x.fr;01;rue;Lyon;69000;',
    ].join('\n')
    const { items, errors } = parseSupplierCsv(text, { spaces, suppliers })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ action: 'create', name: 'Nouveau' })
    expect(items[0].payload.spaceIds).toEqual(['sp1'])
    expect(errors.map((e) => e.line)).toEqual([3, 4, 5])
    expect(errors[0].message).toMatch(/Contact/)
  })

  it('met à jour seulement les colonnes renseignées', () => {
    const { items } = parseSupplierCsv('Nom,Ville\nalazard,Lille', { spaces, suppliers })
    expect(items[0]).toMatchObject({ action: 'update', id: 's1', payload: { name: 'alazard', city: 'Lille' } })
    expect(items[0].payload.email).toBeUndefined()
  })

  it('rejette un fichier sans colonne Nom', () => {
    expect(parseSupplierCsv('Ville\nParis', {}).errors[0].message).toMatch(/Nom/)
  })
})
