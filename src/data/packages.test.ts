import { describe, expect, it } from 'vitest';
import { bundledFiles } from './bundled';
import {
  applyPackage,
  editorDataFrom,
  exportPackage,
  PACKAGE_FORMAT,
  PackageError,
  packageFileName,
  parsePackage,
  updateClub,
  updateSquad,
  worldFromEditor,
  type EditorData,
} from './packages';

let cached: EditorData | undefined;
const data = () => (cached ??= editorDataFrom(bundledFiles()));

describe('pacotes da comunidade', () => {
  it('exporta uma divisão com os clubes e plantéis e volta a importar igual', () => {
    const pkg = exportPackage(data(), { scope: 'division', id: 'af-setubal-1div' });
    expect(pkg.format).toBe(PACKAGE_FORMAT);
    expect(pkg.divisions.map((d) => d.id)).toEqual(['af-setubal-1div']);
    expect(pkg.clubs).toHaveLength(16);
    expect(Object.keys(pkg.squads)).toContain('grandolense');
    const text = JSON.stringify(pkg);
    const back = applyPackage(data(), parsePackage(text));
    expect(back.data.clubs.filter((c) => c.divisionId === 'af-setubal-1div')).toEqual(pkg.clubs);
    expect(worldFromEditor(back.data).clubs).toHaveLength(worldFromEditor(data()).clubs.length);
    expect(packageFileName(pkg)).toBe('pacote-af-setubal-i-divisao.json');
  });

  it('exporta uma associação e o mundo inteiro', () => {
    const assoc = exportPackage(data(), { scope: 'association', id: 'AF Setúbal' });
    expect(assoc.divisions.map((d) => d.id).sort()).toEqual(['af-setubal-1div', 'af-setubal-2div']);
    expect(assoc.clubs).toHaveLength(32);
    const world = exportPackage(data(), { scope: 'world' });
    expect(world.divisions).toHaveLength(data().pyramid.divisions.length);
    const back = applyPackage(data(), parsePackage(JSON.stringify(world)));
    expect(back.data.clubs).toEqual(data().clubs);
  });

  it('um pacote de uma divisão substitui os clubes dessa divisão', () => {
    const pkg = exportPackage(data(), { scope: 'division', id: 'af-braga-1div' });
    pkg.clubs = pkg.clubs.slice(0, 3).map((c, i) => ({ ...c, id: `braga-real-${i}`, name: `Clube Real ${i}`, shortName: `Real ${i}` }));
    pkg.squads = { 'braga-real-0': [{ name: 'Zé Ninguém', number: 9, position: 'PL', age: 25, nationality: 'Portugal', anonymized: true }] };
    const { data: next, summary } = applyPackage(data(), pkg);
    expect(summary).toMatch(/1 divisão/);
    const world = worldFromEditor(next);
    const braga = world.clubs.filter((c) => c.divisionId === 'af-braga-1div');
    expect(braga).toHaveLength(16);
    expect(braga.filter((c) => c.id.startsWith('braga-real-'))).toHaveLength(3);
    expect(world.playersByClub['braga-real-0']![0]!.anonymized).toBe(true);
  });

  it('erros claros em português', () => {
    expect(() => parsePackage('não é json')).toThrow(/não é JSON válido/);
    expect(() => parsePackage('{"format":"outro"}')).toThrow(/Não é um pacote do Distrital Manager/);
    const pkg = exportPackage(data(), { scope: 'division', id: 'af-setubal-1div' });
    const bad = { ...pkg, clubs: [{ ...pkg.clubs[0]!, reputation: 500 }] };
    expect(() => parsePackage(JSON.stringify(bad))).toThrow(PackageError);
    expect(() => parsePackage(JSON.stringify(bad))).toThrow(/clubs\.0\.reputation/);
    const broken = { ...pkg, divisions: [{ ...pkg.divisions[0]!, divisionAbove: 'nao-existe' }] };
    expect(() => applyPackage(data(), parsePackage(JSON.stringify(broken)))).toThrow(/A divisão nao-existe não existe/);
    const twice = { ...pkg, squads: { grandolense: [
      { name: 'A', number: 1, position: 'GR', age: 20 },
      { name: 'B', number: 1, position: 'DC', age: 22 },
    ] } };
    expect(() => parsePackage(JSON.stringify(twice))).toThrow(/Número 1 repetido/);
  });

  it('o Editor muda clubes e plantéis com validação', () => {
    const club = data().clubs.find((c) => c.id === 'grandolense')!;
    const next = updateClub(data(), { ...club, stadium: 'Estádio Novo' });
    expect(worldFromEditor(next).clubs.find((c) => c.id === 'grandolense')!.stadium).toBe('Estádio Novo');
    expect(() => updateClub(data(), { ...club, shortName: '' })).toThrow(/Clube inválido/);
    const squad = [{ name: 'Rui', number: 1, position: 'GR' as const, age: 30, nationality: 'Portugal', anonymized: true }];
    const withSquad = updateSquad(next, 'grandolense', squad);
    const p = worldFromEditor(withSquad).playersByClub.grandolense![0]!;
    expect(p.anonymized).toBe(true);
    expect(() => updateSquad(next, 'grandolense', [...squad, { ...squad[0]!, name: 'Outro' }])).toThrow(/repetido/);
  });
});
