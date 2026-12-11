import { FRONT_ALGO_KEYS } from '../staffing/staffing.service';

/**
 * QUESTION OUVERTE BERTRAND (Q3) : le coût RH du Dashboard est le coût AJUSTÉ (lignes
 * `EventStaffLine` activées, taux x durée), pas le prévu figé `ElementPerformance.staffCost`.
 * Choix provisoire : ajusté, seul disponible par event. Les lignes ne sont lues qu'ici.
 */
export const FB_HR_COST_BASIS: 'adjusted' = 'adjusted';

/**
 * QUESTION OUVERTE BERTRAND (Q4) : inclure le coût du responsable de zone (rz x taux x amplitude),
 * présent dans les totaux de l'écran RH et absent de `costsBySpace`. Choix provisoire : inclus.
 */
export const FB_HR_INCLUDE_ZONE_MANAGER = true;

/**
 * QUESTION OUVERTE BERTRAND (Q5) : un event sans aucune ligne de staff n'apporte rien et un
 * espace-mois sans aucune ligne vaut null (non renseigné), jamais 0. Un event dont toutes les
 * lignes sont désactivées compte comme « a des lignes » (coût 0 voulu par l'utilisateur).
 */
export function hasStaffingData(lineCount: number): boolean {
  return lineCount > 0;
}

/** Clés d'algo « front » (base du calcul du responsable de zone), même liste que l'écran RH. */
export const FB_HR_FRONT_ALGO_KEYS: readonly string[] = FRONT_ALGO_KEYS;
