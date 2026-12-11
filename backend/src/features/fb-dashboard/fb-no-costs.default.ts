import { Injectable } from '@nestjs/common';
import { FbCostsPort, FbMonthlyCostRow } from './fb-costs.port';

/** Implementation PAR DEFAUT du port des couts : aucun cout renseigne. Remplacee par le lot 1b-ii. */
@Injectable()
export class NoFbCosts extends FbCostsPort {
  async monthly(): Promise<FbMonthlyCostRow[]> {
    return [];
  }
}
