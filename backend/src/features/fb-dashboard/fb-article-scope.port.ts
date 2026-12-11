import { Injectable } from '@nestjs/common';
import type { FbQueryContext } from './fb-dashboard.ports';

/**
 * Port du perimetre d'articles pour les filtres marque, industriel et fournisseur, qui
 * necessitent la carte de dimensions (lot 1b-ii). `null` = aucun filtre d'article de ce type.
 * Un tableau vide signifie « aucun article ne correspond » (CA nul), jamais « tous ».
 */
export abstract class FbArticleScopePort {
  abstract menuItemIdsFor(ctx: FbQueryContext): Promise<string[] | null>;
}

/** Implementation par defaut : pas de filtre. Remplacee par 1b-ii. */
@Injectable()
export class NullFbArticleScope extends FbArticleScopePort {
  async menuItemIdsFor(): Promise<string[] | null> {
    return null;
  }
}
