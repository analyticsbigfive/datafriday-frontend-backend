import { parseCSV } from '@/utils/csv'
import { getSupplierPhone, getSupplierSiteNames } from '@/utils/supplierHelpers'

// Export / import CSV des fournisseurs (page Menu F&B > Fournisseurs).
// Colonnes : celles de la fiche fournisseur. Les sites sont écrits par NOM (jamais par id)
// et séparés par « | » ; l'import les relie aux espaces du tenant par nom.
// Le « Supplier ID » désigne le fournisseur à écraser (le nom peut alors changer) ; sans ID connu,
// il est retrouvé par son nom.

export const SUPPLIER_CSV_HEADERS = [
  'Supplier ID', 'Nom', 'Contact', 'Email', 'Téléphone', 'Adresse', 'Ville', 'Code postal', 'Sites', 'Secteurs', 'Notes',
]
export const SUPPLIER_CSV_LIST_SEPARATOR = '|'

// Champs obligatoires côté API (CreateSupplierDto) pour créer un fournisseur.
const REQUIRED_ON_CREATE = ['name', 'contactName', 'email', 'phone', 'address', 'city', 'postcode']

const COLUMN_ALIASES = {
  id: ['supplier id', 'supplierid', 'id fournisseur', 'id'],
  name: ['nom', 'name', 'fournisseur', 'supplier'],
  contactName: ['contact', 'nom du contact', 'contact name', 'contactname'],
  email: ['email', 'e-mail', 'mail'],
  phone: ['telephone', 'tel', 'phone'],
  address: ['adresse', 'address'],
  city: ['ville', 'city'],
  postcode: ['code postal', 'postcode', 'cp', 'postal code'],
  sites: ['sites', 'site', 'espaces', 'spaces'],
  sectors: ['secteurs', 'secteur', 'sectors'],
  notes: ['notes', 'note'],
}

const FIELD_LABELS = {
  name: 'Nom', contactName: 'Contact', email: 'Email', phone: 'Téléphone',
  address: 'Adresse', city: 'Ville', postcode: 'Code postal',
}

const normalize = (v) =>
  String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()

/** Lignes CSV (en-tête inclus) pour la liste de fournisseurs donnée. */
export function buildSupplierCsvRows(suppliers, spaces) {
  const rows = (suppliers || []).map((s) => [
    s.id,
    s.name,
    s.contactName,
    s.email,
    getSupplierPhone(s),
    s.address,
    s.city,
    s.postcode,
    getSupplierSiteNames(s, spaces).join(` ${SUPPLIER_CSV_LIST_SEPARATOR} `),
    (s.sectors || []).join(` ${SUPPLIER_CSV_LIST_SEPARATOR} `),
    s.notes,
  ])
  return [SUPPLIER_CSV_HEADERS, ...rows]
}

/** Détecte « ; » (Excel FR) ou « , » d'après la première ligne. */
export function detectCsvDelimiter(text) {
  const first = String(text ?? '').replace(/^﻿/, '').split(/\r?\n/, 1)[0] || ''
  return (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ','
}

const splitList = (v) =>
  String(v ?? '').split(SUPPLIER_CSV_LIST_SEPARATOR).map((x) => x.trim()).filter(Boolean)

/**
 * Transforme le texte d'un CSV en opérations create / update.
 * Un fournisseur est reconnu par son ID, à défaut par son nom (insensible à la casse et aux accents) : trouvé = mise à jour
 * des seules colonnes renseignées, sinon création (tous les champs obligatoires requis).
 * @returns {{ items: Array<{action:'create'|'update', id?:string, line:number, name:string, payload:Object}>,
 *             errors: Array<{line:number, message:string}> }}
 */
export function parseSupplierCsv(text, { spaces = [], suppliers = [] } = {}) {
  const clean = String(text ?? '').replace(/^﻿/, '')
  const rows = parseCSV(clean, detectCsvDelimiter(clean))
  if (rows.length < 2) return { items: [], errors: [{ line: 1, message: 'Fichier vide ou sans ligne de données.' }] }

  const header = rows[0].map(normalize)
  const col = {}
  for (const [key, aliases] of Object.entries(COLUMN_ALIASES)) {
    const idx = header.findIndex((h) => aliases.includes(h))
    if (idx >= 0) col[key] = idx
  }
  if (col.name === undefined) return { items: [], errors: [{ line: 1, message: 'Colonne « Nom » introuvable.' }] }

  const spaceByName = new Map((spaces || []).map((sp) => [normalize(sp.name), sp.id]))
  const supplierByName = new Map((suppliers || []).map((s) => [normalize(s.name), s]))
  const supplierById = new Map((suppliers || []).map((s) => [String(s.id), s]))
  const seen = new Set()
  const items = []
  const errors = []

  rows.slice(1).forEach((row, i) => {
    const line = i + 2
    const cell = (key) => (col[key] === undefined ? '' : String(row[col[key]] ?? '').trim())
    const name = cell('name')
    if (!name) return errors.push({ line, message: 'Nom manquant.' })
    const key = normalize(name)
    if (seen.has(key)) return errors.push({ line, message: `« ${name} » apparaît plusieurs fois dans le fichier.` })
    seen.add(key)

    const payload = { name }
    for (const f of ['contactName', 'email', 'phone', 'address', 'city', 'postcode', 'notes']) {
      if (col[f] !== undefined && cell(f) !== '') payload[f] = cell(f)
    }
    if (col.sectors !== undefined && cell('sectors') !== '') payload.sectors = splitList(cell('sectors'))
    if (col.sites !== undefined && cell('sites') !== '') {
      const names = splitList(cell('sites'))
      const unknown = names.filter((n) => !spaceByName.has(normalize(n)))
      if (unknown.length) return errors.push({ line, message: `${name} : site(s) inconnu(s) ${unknown.join(', ')}.` })
      payload.spaceIds = names.map((n) => spaceByName.get(normalize(n)))
    }
    if (payload.email && !/^\S+@\S+\.\S+$/.test(payload.email)) {
      return errors.push({ line, message: `${name} : email invalide.` })
    }

    const existing = supplierById.get(cell('id')) || supplierByName.get(key)
    if (existing) return items.push({ action: 'update', id: existing.id, line, name, payload })
    const missing = REQUIRED_ON_CREATE.filter((f) => !payload[f])
    if (missing.length) return errors.push({ line, message: `${name} : champ(s) obligatoire(s) manquant(s) pour la création (${missing.map((f) => FIELD_LABELS[f]).join(', ')}).` })
    items.push({ action: 'create', line, name, payload })
  })

  return { items, errors }
}
