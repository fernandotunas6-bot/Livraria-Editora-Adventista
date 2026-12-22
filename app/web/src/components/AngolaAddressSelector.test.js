// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it, vi } from 'vitest';

vi.mock('@/api/PlatformApi', () => ({ getGeoMunicipalities: vi.fn(), getGeoProvinces: vi.fn(), getGeoLocalities: vi.fn() }));
const { angolaAddressToPayload, errosDaMorada, errosQueFicam, validateAngolaAddress } = await import('@/components/AngolaAddressSelector');

const MORADA = {
  provinceId: 'luanda', provinceName: 'Luanda', municipalityId: 'belas', municipalityName: 'Belas', localityCustom: 'Bairro Operário',
  street: 'Rua Amílcar Cabral, 45', reference: 'Junto à farmácia', phone: '+244 923 456 789', relativeName: '', relativePhone: '',
};

describe('errosDaMorada', () => {
  it('uma morada completa não tem erros', () => {
    expect(errosDaMorada(MORADA)).toEqual({});
    expect(validateAngolaAddress(MORADA)).toBeNull();
  });
  it('diz tudo o que falta de uma vez, e a província antes do município', () => {
    expect(Object.keys(errosDaMorada({}))).toEqual(['provincia', 'rua', 'referencia', 'telefone']);
    expect(errosDaMorada({ ...MORADA, municipalityName: '', localityCustom: '' })).toEqual({ municipio: 'Seleccione o município de entrega.' });
    expect(validateAngolaAddress({})).toBe('Seleccione a província de entrega.');
  });
  it('o «+244» que o campo põe sozinho não é um telefone', () => {
    expect(errosDaMorada({ ...MORADA, relativePhone: '+244 ' })).toEqual({});
    expect(angolaAddressToPayload({ ...MORADA, relativePhone: '+244 ' }).deliveryRelativePhone).toBe('');
    expect(errosDaMorada({ ...MORADA, phone: '+244 ' }).telefone).toMatch(/Indique o telefone/);
    expect(errosDaMorada({ ...MORADA, phone: '+244 923' }).telefone).toMatch(/inválido/);
    expect(errosDaMorada({ ...MORADA, relativeName: 'Tia Rosa' })['telefone-parente']).toMatch(/Indique o telefone do parente/);
  });
});

describe('errosQueFicam', () => {
  it('sai o aviso do campo em que se mexeu; os outros ficam', () => {
    const erros = errosDaMorada({});
    const depois = errosQueFicam(erros, {}, { street: 'Rua 1' });
    expect(Object.keys(depois)).toEqual(['provincia', 'referencia', 'telefone']);
    expect(errosQueFicam({ rua: 'x' }, {}, { street: 'Rua 1' })).toBeUndefined();
  });
});
