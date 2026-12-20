// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { test as base, expect } from '@playwright/test';
import { CONTA_DA_EQUIPA, CONTA_DE_CLIENTE, LojaFalsa } from './lojaFalsa.js';

// A página /app («Descarregar a app», docs/APPS.md), no build de produção. A app Android é só para os colportores e
// para a equipa: o APK está num balde privado e cada toque em «Descarregar» pede à Edge Function uma ligação assinada,
// que só a equipa e os colportores activos recebem. O iPhone vai para onde as Configurações do painel dizem. Dentro
// dos apps não há nada para descarregar.

const TESTFLIGHT = 'https://testflight.apple.com/join/AbCd1234';
const VERSAO = { version: '1.0.0', build: 12 };

const test = base.extend({
  loja: async ({ context }, entregar) => {
    const loja = new LojaFalsa();
    await loja.ligar(context);
    await entregar(loja);
    expect(loja.telemetria.filter((e) => e.kind === 'error'), 'erros de JavaScript durante o teste').toEqual([]);
  },
});

const cartaoAndroid = (page) => page.locator('[data-app="android"]');

test('sem sessão, o Android pede a conta e o iPhone vai para o TestFlight', async ({ page, loja }) => {
  Object.assign(loja.definicoes, { app_ios_url: TESTFLIGHT });
  loja.appAndroid = { ...VERSAO };
  await page.goto('/app');
  await expect(page.getByRole('heading', { level: 1, name: 'Descarregar a app' })).toBeVisible();
  const android = cartaoAndroid(page);
  await expect(android).toHaveAttribute('data-estado', 'sem-sessao');
  await expect(android.locator('[data-entrar-para-descarregar]')).toHaveAttribute('href', '/login?redirect=%2Fapp');
  await expect(page.getByRole('link', { name: 'Experimentar no TestFlight' })).toHaveAttribute('href', TESTFLIGHT);
  await expect(page.locator('[data-descarregar="android"]')).toHaveCount(0);
  expect(loja.ligacoesDoApk, 'sem conta, nenhuma ligação ao APK').toBe(0);
});

test('com a conta da equipa, cada toque pede uma ligação nova e o APK descarrega', async ({ page, loja }) => {
  loja.appAndroid = { ...VERSAO };
  await loja.entrarComo(page, CONTA_DA_EQUIPA);
  await page.goto('/app');
  const android = cartaoAndroid(page);
  await expect(android).toHaveAttribute('data-estado', 'pronta');
  await expect(android.locator('[data-versao]')).toContainText('Versão 1.0.0 (build 12)');
  await expect(android.getByText('autorizar a instalação')).toBeVisible();
  const antes = loja.ligacoesDoApk;

  const [descarga] = await Promise.all([
    page.waitForEvent('download'),
    android.locator('[data-descarregar="android"]').click(),
  ]);
  expect(descarga.suggestedFilename()).toBe('livraria-adventista.apk');
  // A ligação da página já podia ter passado dos 15 minutos: o toque pediu outra.
  expect(loja.ligacoesDoApk).toBe(antes + 1);
  expect(descarga.url()).toBe(`https://projeto-e2e.supabase.co/storage/v1/object/sign/apps/android/livraria-adventista.apk?token=e2e-${loja.ligacoesDoApk}`);
});

test('um cliente com conta não descarrega: vê a razão e a app web', async ({ page, loja }) => {
  loja.appAndroid = { ...VERSAO };
  await loja.entrarComo(page, CONTA_DE_CLIENTE);
  await page.goto('/app');
  const android = cartaoAndroid(page);
  await expect(android).toHaveAttribute('data-estado', 'recusada');
  await expect(android.locator('[data-recusada="nao_e_colportor"]')).toContainText('só para os colportores');
  await expect(page.locator('[data-descarregar="android"]')).toHaveCount(0);
  expect(loja.ligacoesDoApk).toBe(0);
});

test('sem ligação do iPhone: /descarregar leva a /app e ninguém é mandado para fora', async ({ page, loja }) => {
  void loja;
  await page.goto('/descarregar');
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText('A app para iPhone e iPad está a chegar à App Store.')).toBeVisible();
  await expect(cartaoAndroid(page)).toHaveAttribute('data-estado', 'sem-sessao');
  await expect(page.locator('a[data-descarregar]')).toHaveCount(0);
});

test('dentro do app só diz que já a tem', async ({ page, loja }) => {
  Object.assign(loja.definicoes, { app_ios_url: TESTFLIGHT });
  loja.appAndroid = { ...VERSAO };
  await page.addInitScript(() => {
    window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
  });
  // Dentro da app só se passa com a conta (PortaDaApp).
  await loja.entrarComo(page, CONTA_DA_EQUIPA);
  await page.goto('/app');
  await expect(page.getByRole('heading', { name: 'Já está a usar a app' })).toBeVisible();
  await expect(page.locator('[data-porta-da-app]')).toHaveCount(0);
  await expect(page.locator('[data-descarregar]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Descarregar a app' })).toHaveCount(0);
});
