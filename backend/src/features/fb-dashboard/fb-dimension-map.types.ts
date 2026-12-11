/** Libellé et clé des valeurs vides (type, catégorie, marque, industriel, fournisseur). */
export const FB_UNSET_KEY = 'unset';
export const FB_UNSET_LABEL = 'Non renseigné';

export interface FbShare {
  key: string;
  name: string;
  /** Somme des parts d'une liste = 1 (liste vide = « Non renseigné »). */
  share: number;
}

/** Dimensions d'un article (feuille ou combo), pré-calculées une fois par tenant. */
export interface FbArticleDim {
  menuItemId: string;
  typeId: string | null;
  typeName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  brandId: string | null;
  brandName: string | null;
  industrial: FbShare[];
  supplier: FbShare[];
  /** Coût par pièce vendue (somme des coûts par fournisseur), sert à pondérer les enfants de combo. */
  costPerPiece: number;
  /** Vide si l'article n'est pas un combo. weight = part du CA, quantity = unités par combo. */
  comboChildren: Array<{ menuItemId: string; weight: number; quantity: number }>;
}

export type FbDimensionMap = Map<string, FbArticleDim>;
