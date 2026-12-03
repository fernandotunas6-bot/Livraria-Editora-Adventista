import { describe, expect, it } from 'vitest';
import { PACOTE, lerEnsaioDoFcm, validarContaDeServico, validarGoogleServices } from './validar.mjs';

const gs = (pacote = PACOTE, extra = {}) => JSON.stringify({
  project_info: { project_id: 'livraria-app', project_number: '123' },
  client: [{ client_info: { mobilesdk_app_id: '1:123:android:abc', android_client_info: { package_name: pacote } }, api_key: [{ current_key: 'AIza-x' }] }],
  ...extra,
});
// as marcas do PEM montam-se aqui, como no fcm.test.ts: escritas por inteiro, o verificar-segredos.mjs tomava-as por
// uma chave verdadeira
const MARCA = (lado) => `-----${lado} ${'PRIVATE'} KEY-----`;
const conta = (extra = {}) => JSON.stringify({
  type: 'service_account', project_id: 'livraria-app', client_email: 'firebase-adminsdk@livraria-app.iam.gserviceaccount.com',
  private_key: `${MARCA('BEGIN')}\\nabc\\n${MARCA('END')}\\n`, ...extra,
});

describe('os ficheiros do Firebase para as notificações Android', () => {
  it('o google-services.json certo: o projecto e a app da livraria', () => {
    expect(validarGoogleServices(gs())).toEqual({ ok: true, erros: [], projectId: 'livraria-app', appId: '1:123:android:abc' });
  });

  it('de outra app, sem a chave, ou nem sequer JSON: diz o que está mal', () => {
    const outra = validarGoogleServices(gs('com.exemplo.loja'));
    expect(outra.ok).toBe(false);
    expect(outra.erros[0]).toContain(`Não traz a app ${PACOTE} (traz com.exemplo.loja)`);
    const semChave = JSON.parse(gs());
    semChave.client[0].api_key = [];
    expect(validarGoogleServices(JSON.stringify(semChave)).erros).toEqual(['A app não traz a chave da API (api_key).']);
    expect(validarGoogleServices('{').ok).toBe(false);
    expect(validarGoogleServices('[]').ok).toBe(false);
  });

  it('a conta de serviço: as regras do servidor, e do mesmo projecto', () => {
    expect(validarContaDeServico(conta(), 'livraria-app')).toMatchObject({ ok: true, projectId: 'livraria-app' });
    expect(validarContaDeServico(conta({ project_id: 'outro-projecto' }), 'livraria-app').erros[0]).toContain('os dois têm de ser do mesmo projecto');
    expect(validarContaDeServico(conta({ type: 'authorized_user' })).erros).toContain('Não é a chave de uma conta de serviço (type service_account).');
    expect(validarContaDeServico(conta({ private_key: '' })).erros).toContain('Falta a chave privada (private_key).');
    expect(validarContaDeServico(gs()).ok).toBe(false);
  });

  it('o envio de ensaio ao FCM: ligado, desligado ou sem permissão', () => {
    expect(lerEnsaioDoFcm(400, { error: { status: 'INVALID_ARGUMENT', message: 'The registration token is not a valid FCM registration token' } }).ok).toBe(true);
    const desligada = lerEnsaioDoFcm(403, { error: { status: 'PERMISSION_DENIED', details: [{ reason: 'SERVICE_DISABLED' }] } });
    expect(desligada.ok).toBe(false);
    expect(desligada.mensagem).toContain('Firebase Cloud Messaging API (V1)');
    expect(lerEnsaioDoFcm(403, { error: { status: 'PERMISSION_DENIED' } }).mensagem).toContain('sem permissão');
    expect(lerEnsaioDoFcm(500, 'x').ok).toBe(false);
  });
});
