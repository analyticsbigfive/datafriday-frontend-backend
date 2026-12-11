import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { FbDashboardQueryDto, toCsvList } from './fb-dashboard.query.dto';

const parse = (raw: Record<string, unknown>) => {
  const dto = plainToInstance(FbDashboardQueryDto, raw);
  return { dto, errors: validateSync(dto) };
};

describe('FbDashboardQueryDto', () => {
  it('tout est optionnel', () => {
    expect(parse({}).errors).toEqual([]);
  });

  it('parse les listes CSV (trim, doublons, vides)', () => {
    const { dto, errors } = parse({ spaceIds: 'a, b,,a', brandIds: 'x' });
    expect(errors).toEqual([]);
    expect(dto.spaceIds).toEqual(['a', 'b']);
    expect(dto.brandIds).toEqual(['x']);
  });

  it('accepte un paramètre répété', () => {
    expect(parse({ supplierIds: ['a', 'b'] }).dto.supplierIds).toEqual(['a', 'b']);
  });

  it('chaîne vide : undefined', () => {
    expect(toCsvList('')).toBeUndefined();
    expect(parse({ spaceTypes: ' , ' }).dto.spaceTypes).toBeUndefined();
  });

  it('valide les dates ISO', () => {
    expect(parse({ dateFrom: '2026-01-01', dateTo: '2026-12-31' }).errors).toEqual([]);
    expect(parse({ dateFrom: 'pas-une-date' }).errors.length).toBe(1);
  });
});
