// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { DataError } from '@/lib/dataClient';
import { ROTA_DA_APP, ligacaoDoApk, pedirAppAndroid } from './appAndroid';

const ASSINADA = 'https://bggqkjjqbjhbjsckzopj.supabase.co/storage/v1/object/sign/apps/android/livraria-adventista.apk?token=abc&download=livraria-adventista.apk';

describe('ligacaoDoApk', () => {
  it('só a ligação assinada do balde «apps» do Supabase serve', () => {
    expect(ligacaoDoApk(ASSINADA)).toBe(ASSINADA);
    for (const ma of [
      '', null, 'javascript:alert(1)', '/downloads/livraria-adventista.apk',
      'http://bggqkjjqbjhbjsckzopj.supabase.co/storage/v1/object/sign/apps/x.apk',
      'https://exemplo.ao/storage/v1/object/sign/apps/x.apk',
      'https://bggqkjjqbjhbjsckzopj.supabase.co/storage/v1/object/public/apps/x.apk',
      'https://bggqkjjqbjhbjsckzopj.supabase.co/storage/v1/object/sign/downloads/livro.pdf',
      'https://a:b@bggqkjjqbjhbjsckzopj.supabase.co/storage/v1/object/sign/apps/x.apk',
    ]) expect(ligacaoDoApk(ma), String(ma)).toBe('');
  });
});

describe('pedirAppAndroid', () => {
  it('pede à rota da Edge Function e devolve a ligação pronta', async () => {
    const pedidos = [];
    const r = await pedirAppAndroid(async (rota) => { pedidos.push(rota); return { version: '1.0.0', build: 57, url: ASSINADA, expires_in: 900 }; });
    expect(pedidos).toEqual([ROTA_DA_APP]);
    expect(r).toEqual({ estado: 'pronta', version: '1.0.0', build: 57, url: ASSINADA });
  });

  it('cada resposta do servidor tem o seu estado', async () => {
    const falha = (status, message, data = {}) => async () => { throw new DataError(message, status, data); };
    expect(await pedirAppAndroid(falha(401, 'Entre'))).toEqual({ estado: 'sem-sessao' });
    expect(await pedirAppAndroid(falha(403, 'Só colportores', { codigo: 'candidatura' })))
      .toEqual({ estado: 'recusada', codigo: 'candidatura', mensagem: 'Só colportores' });
    expect((await pedirAppAndroid(falha(403, 'Só colportores'))).codigo).toBe('nao_e_colportor');
    expect(await pedirAppAndroid(falha(404, 'A preparar'))).toEqual({ estado: 'sem-versao', mensagem: 'A preparar' });
    expect(await pedirAppAndroid(falha(503, 'Tente daqui a pouco'))).toEqual({ estado: 'erro', mensagem: 'Tente daqui a pouco' });
    // Sem rede, o fetch falha sem estado.
    expect((await pedirAppAndroid(async () => { throw new TypeError('Failed to fetch'); })).mensagem).toContain('Sem ligação');
  });

  it('uma resposta sem ligação boa nem build não chega a botão', async () => {
    expect((await pedirAppAndroid(async () => ({ build: 57, url: 'https://exemplo.ao/x.apk' }))).estado).toBe('erro');
    expect((await pedirAppAndroid(async () => ({ build: 0, url: ASSINADA }))).estado).toBe('erro');
  });
});
