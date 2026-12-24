// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState, useEffect, useCallback } from 'react';
import {
  Loader2, Mail, MessageSquare, RotateCw, Terminal, CheckCircle2, XCircle, MinusCircle,
  Trash2, RefreshCw, Search, Play, BookOpen, Bell, Facebook, FolderOpen, KeyRound, Map, MessageCircle, MonitorSmartphone, Settings2, Smartphone,
} from '@/icones';
import pb from '@/lib/dataClient';
import EmailTemplatesPanel from '@/components/admin/EmailTemplatesPanel.jsx';
import { pbErrorMessage } from '@/lib/mediaSave';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/hooks/use-toast';
import { useIntegrations } from '@/hooks/useIntegrations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { testWhatsAppApi, testEmailApi } from '@/lib/messaging';
import { sanitizeHtml } from '@/lib/sanitizeHtml';
import PhoneInput from '@/components/PhoneInput';
import FacebookConfigForm, { LigacaoDaMeta } from '@/components/admin/FacebookConfigForm';
import Pro2SmsConfigForm from '@/components/admin/Pro2SmsConfigForm';
import { AdminViewNav, useSectionView } from '@/components/admin/shell/AdminViewNav';
import { AreaCarregando, SeccaoCarregando } from '@/components/ui/carregando';

// Estado de cada envio, tal como a Edge Function "app" o grava em notification_logs.
const LOG_STATUS = {
  sent: { label: 'Enviado', icon: CheckCircle2, badge: 'bg-emerald-500/10 text-emerald-600', dot: 'bg-emerald-400', text: 'text-emerald-400' },
  failed: { label: 'Falhou', icon: XCircle, badge: 'bg-red-500/10 text-red-600', dot: 'bg-red-400', text: 'text-red-400' },
  skipped: { label: 'Não enviado', icon: MinusCircle, badge: 'bg-amber-500/10 text-amber-700', dot: 'bg-amber-400', text: 'text-amber-400' },
};

const LOG_CONTEXT = {
  order: 'Encomenda',
  order_status: 'Estado da encomenda',
  payment: 'Pagamento',
  receipt: 'Recibo',
  test: 'Teste',
  contact: 'Contacto',
  campaign: 'Campanha',
  account: 'Conta',
  otp: 'Código de confirmação',
  welcome: 'Boas-vindas',
  thanks: 'Agradecimento',
  support_reply: 'Resposta do atendimento',
  support_notice: 'Aviso do atendimento',
  staff_alert: 'Aviso à equipa',
  staff_summary: 'Resumo diário da equipa',
  staff_report: 'Relatório semanal',
  casa: 'Cliente da casa',
};

// Integrações com efeito real no site (lidas pela Edge Function ou pelo painel).
const DEFAULT_APPS = [
  {
    name: 'Google Drive (imagens)',
    code: 'google_drive',
    description: 'Escolher imagens do Drive ao adicionar livros, logotipo e capas, a partir de uma pasta do sistema.',
    icon: '📁',
    config: { api_key: '', client_id: '', folder_id: '' },
  },
  {
    name: 'WhatsApp Business API',
    code: 'whatsapp_business',
    description: 'Envio automático de confirmações e recibos pela Meta Cloud API.',
    icon: '💬',
    config: { phone_number_id: '', access_token: '', template_name: 'order_confirmation', template_language: 'pt_PT', use_template: false, auto_send: true },
  },
  {
    name: 'Página do Facebook',
    code: 'facebook_page',
    description: 'Comentários da Página, mensagens do Messenger e publicar livros a partir do painel.',
    icon: '👍',
    config: { page_id: '', page_access_token: '', app_secret: '', verify_token: '' },
  },
  {
    name: 'PRO2SMS (SMS)',
    code: 'pro2sms',
    description: 'SMS em Angola: códigos para confirmar o telefone e avisos quando o WhatsApp não chega.',
    icon: '📲',
    config: { sender: '', otp: true, orders: false, colporteurs: false, staff: false, daily_limit: 200 },
  },
];
// O desenho de cada integração. A coluna `icon` da tabela guarda um emoji antigo, que já não se mostra.
const DESENHO = { google_drive: FolderOpen, whatsapp_business: MessageCircle, facebook_page: Facebook, pro2sms: Smartphone };
const ACTIVE_CODES = DEFAULT_APPS.map((a) => a.code);

// Funcionalidades que se ligam e configuram noutros separadores (antes tinham aqui
// interruptores que não faziam nada).
const ELSEWHERE = [
  { icon: KeyRound, name: 'Login com Google', where: 'Configurações → Marca', note: 'Feito pelo Supabase Auth. O fornecedor Google também tem de estar activo no painel do Supabase.' },
  { icon: Mail, name: 'Email (SMTP ou SendGrid)', where: 'Configurações → Email, push e chat', note: 'Servidor, utilizador, palavra-passe e remetente. Teste o envio no separador "Registo de envios".' },
  { icon: Bell, name: 'Notificações push', where: 'Configurações → Email, push e chat' },
  { icon: Map, name: 'Google Maps nas lojas', where: 'Configurações → Tema visual', note: 'Chave de incorporação usada nos mapas das lojas e do rodapé.' },
  { icon: MonitorSmartphone, name: 'App instalável (PWA)', where: 'Configurações → PWA / telemóvel' },
];

function WhatsAppBusinessConfigForm({ app, onSave }) {
  const cfg = app.config || {};
  const { toast } = useToast();
  const [phoneId, setPhoneId] = useState(cfg.phone_number_id || '');
  const [token, setToken] = useState(cfg.access_token || '');
  const [template, setTemplate] = useState(cfg.template_name || 'order_confirmation');
  const [templateLang, setTemplateLang] = useState(cfg.template_language || 'pt_PT');
  const [useTemplate, setUseTemplate] = useState(!!cfg.use_template);
  const [autoSend, setAutoSend] = useState(cfg.auto_send !== false);
  const [staffTemplate, setStaffTemplate] = useState(cfg.staff_template_name || '');
  const [meta, setMeta] = useState({ app_secret: cfg.app_secret || '', verify_token: cfg.verify_token || '' });
  const [testPhone, setTestPhone] = useState('');
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    setPhoneId(cfg.phone_number_id || '');
    setToken(cfg.access_token || '');
    setTemplate(cfg.template_name || 'order_confirmation');
    setTemplateLang(cfg.template_language || 'pt_PT');
    setUseTemplate(!!cfg.use_template);
    setAutoSend(cfg.auto_send !== false);
    setStaffTemplate(cfg.staff_template_name || '');
    setMeta({ app_secret: cfg.app_secret || '', verify_token: cfg.verify_token || '' });
  }, [app.id, cfg.phone_number_id, cfg.access_token, cfg.template_name, cfg.template_language, cfg.use_template, cfg.auto_send, cfg.staff_template_name, cfg.app_secret, cfg.verify_token]);

  const buildConfig = () => ({
    phone_number_id: phoneId.trim(),
    access_token: token.trim(),
    template_name: template.trim() || 'order_confirmation',
    template_language: templateLang.trim() || 'pt_PT',
    use_template: useTemplate,
    auto_send: autoSend,
    staff_template_name: staffTemplate.trim(),
    app_secret: meta.app_secret.trim(),
    verify_token: meta.verify_token.trim(),
  });

  const handleTest = async () => {
    if (!testPhone.trim()) {
      toast({ variant: 'destructive', title: 'Indique um número de teste' });
      return;
    }
    if (!pb.authStore.token) {
      toast({ variant: 'destructive', title: 'Sessão expirada', description: 'Inicie sessão novamente.' });
      return;
    }
    setTesting(true);
    try {
      await onSave(app, buildConfig());
      await testWhatsAppApi(testPhone.trim());
      toast({ title: 'Teste enviado', description: `Mensagem enviada para ${testPhone}` });
    } catch (err) {
      toast({ variant: 'destructive', title: 'Teste falhou', description: err.message });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-3 p-3 rounded-lg bg-muted/30 border text-sm">
      <p className="text-xs text-muted-foreground">
        Configure em <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer" className="text-primary underline">Meta for Developers</a>.
        Com a API activa, checkout, CRM e recibos enviam mensagens <strong>sem abrir o browser</strong>.
      </p>
      <div className="flex items-center gap-3 p-2 rounded border bg-background">
        <Switch checked={autoSend} onCheckedChange={setAutoSend} />
        <Label className="text-xs">Envio automático (checkout + CRM)</Label>
      </div>
      <div className="space-y-2">
        <Label className="text-xs">Phone Number ID</Label>
        <Input value={phoneId} onChange={(e) => setPhoneId(e.target.value)} placeholder="1234567890" className="font-mono text-xs" />
      </div>
      <div className="space-y-2">
        <Label className="text-xs">Access Token (permanente)</Label>
        <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="EAAxxxx..." className="font-mono text-xs" />
      </div>
      <div className="flex items-center gap-3 p-2 rounded border bg-background">
        <Switch checked={useTemplate} onCheckedChange={setUseTemplate} />
        <Label className="text-xs">Usar template Meta (recomendado para produção)</Label>
      </div>
      {useTemplate && (
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label className="text-xs">Nome do template</Label>
            <Input value={template} onChange={(e) => setTemplate(e.target.value)} placeholder="order_confirmation" className="font-mono text-xs" />
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Idioma do template</Label>
            <Input value={templateLang} onChange={(e) => setTemplateLang(e.target.value)} placeholder="pt_PT" className="font-mono text-xs" />
          </div>
        </div>
      )}
      <div className="space-y-2">
        <Label className="text-xs">Template dos avisos à equipa e aos colportores (opcional)</Label>
        <Input value={staffTemplate} onChange={(e) => setStaffTemplate(e.target.value)} placeholder="alerta_equipa" className="font-mono text-xs" />
        <p className="text-[11px] text-muted-foreground">
          O WhatsApp só aceita texto livre até 24 h depois da última mensagem da pessoa. Para os avisos à equipa
          (encomendas novas, alertas) e aos colportores (entregas para aceitar) chegarem sempre, aprove na Meta um template de categoria «Utility» com duas
          variáveis no corpo — {'{{1}}'} o título e {'{{2}}'} o detalhe — e escreva aqui o nome.
        </p>
      </div>
      <LigacaoDaMeta id="wa" valor={meta} onMudar={setMeta} campos="messages" texto="Para o assistente responder a quem escreve pelo WhatsApp." />
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={() => onSave(app, buildConfig())}>
          Guardar WhatsApp Business
        </Button>
      </div>
      <div className="border-t pt-3 space-y-2">
        <Label className="text-xs font-semibold">Testar envio</Label>
        <PhoneInput value={testPhone} onChange={setTestPhone} />
        <Button type="button" size="sm" variant="outline" onClick={handleTest} disabled={testing}>
          {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Enviar mensagem de teste
        </Button>
      </div>
    </div>
  );
}

function DriveConfigForm({ app, onSave }) {
  const cfg = app.config || {};
  const [apiKey, setApiKey] = useState(cfg.api_key || '');
  const [clientId, setClientId] = useState(cfg.client_id || '');
  const [folderId, setFolderId] = useState(cfg.folder_id || '');

  useEffect(() => {
    setApiKey(cfg.api_key || '');
    setClientId(cfg.client_id || '');
    setFolderId(cfg.folder_id || '');
  }, [app.id, cfg.api_key, cfg.client_id, cfg.folder_id]);

  return (
    <div className="space-y-3 p-3 rounded-lg bg-muted/30 border text-sm">
      <p className="text-xs text-muted-foreground">
        Crie credenciais em Google Cloud Console (Drive API + Picker API). A pasta deve conter as imagens do sistema.
        ID da pasta: último segmento do URL <code className="font-mono">drive.google.com/drive/folders/XXXX</code>
      </p>
      <div className="space-y-2">
        <Label className="text-xs">API Key</Label>
        <Input value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="AIza..." className="font-mono text-xs" />
      </div>
      <div className="space-y-2">
        <Label className="text-xs">OAuth Client ID (Picker)</Label>
        <Input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="xxxx.apps.googleusercontent.com" className="font-mono text-xs" />
      </div>
      <div className="space-y-2">
        <Label className="text-xs">ID da Pasta do Sistema</Label>
        <Input value={folderId} onChange={(e) => setFolderId(e.target.value)} placeholder="1AbC..." className="font-mono text-xs" />
      </div>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={() => onSave(app, { api_key: apiKey.trim(), client_id: clientId.trim(), folder_id: folderId.trim() })}
      >
        Guardar Google Drive
      </Button>
    </div>
  );
}

export default function AppsTab() {
  const { toast } = useToast();
  const { refresh: refreshIntegrations } = useIntegrations();
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  // As vistas (Serviços, Modelos de email, Registo de envios) vêm do registo do painel e a
  // aberta do endereço (/admin?tab=apps&vista=logs).
  const sv = useSectionView('apps');
  const activeSubTab = sv.view;
  const [resendingId, setResendingId] = useState(null);
  
  // Notification logs state
  const [logs, setLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [expandedLogId, setExpandedLogId] = useState(null);
  const [testingType, setTestingType] = useState(null); // 'email', 'whatsapp'

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      let list = await pb.collection('app_integrations').getFullList();
      // Cria as integrações que ainda não existem na base de dados (desactivadas).
      const missing = DEFAULT_APPS.filter((def) => !list.some((a) => a.code === def.code));
      if (missing.length) {
        await Promise.all(missing.map((def) => pb.collection('app_integrations').create({ ...def, enabled: false, config: def.config || {} })));
        list = await pb.collection('app_integrations').getFullList();
      }
      setApps(
        list
          .filter((a) => ACTIVE_CODES.includes(a.code))
          .sort((x, y) => ACTIVE_CODES.indexOf(x.code) - ACTIVE_CODES.indexOf(y.code)),
      );
    } catch (err) {
      setApps([]);
      setLoadError(pbErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Registo de comunicações (tabela notification_logs no Supabase, escrita pela Edge Function).
  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const { data, error } = await supabase
        .from('notification_logs')
        .select('*')
        .order('created', { ascending: false })
        .limit(50);
      if (error) throw error;
      setLogs(data || []);
    } catch (e) {
      console.error('Error loading notification logs:', e);
      toast({ variant: 'destructive', title: 'Erro de Leitura', description: 'Não foi possível carregar o registo de comunicações.' });
    } finally {
      setLoadingLogs(false);
    }
  }, [toast]);

  useEffect(() => {
    if (activeSubTab === 'logs') {
      loadLogs();
    }
  }, [activeSubTab, loadLogs]);

  const toggle = async (app, enabled) => {
    try {
      await pb.collection('app_integrations').update(app.id, { enabled });
      setApps((prev) => prev.map((a) => (a.id === app.id ? { ...a, enabled } : a)));
      await refreshIntegrations({ fresh: true });
      toast({ title: enabled ? 'Integração activada' : 'Integração desactivada' });
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível alterar', description: pbErrorMessage(err) });
    }
  };

  const saveConfig = async (app, config) => {
    try {
      const payload = typeof config === 'string' ? JSON.parse(config || '{}') : config;
      await pb.collection('app_integrations').update(app.id, { config: payload });
      setApps((prev) => prev.map((a) => (a.id === app.id ? { ...a, config: payload } : a)));
      await refreshIntegrations({ fresh: true });
      toast({ title: 'Configuração guardada com sucesso!' });
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível guardar', description: pbErrorMessage(err) });
    }
  };

  /**
   * Um registo só se reenvia se guardou o conteúdo e tem destinatário. As campanhas ficam
   * de fora: repetir um envio em massa à mão passa por cima da verificação do consentimento.
   */
  const canResend = (log) =>
    log.type === 'email' && !!log.recipient && !!log.content && log.context !== 'campaign';

  const resendLog = async (log) => {
    setResendingId(log.id);
    try {
      const res = await pb.send('/admin/email/resend', { method: 'POST', body: { logId: log.id } });
      toast({ title: 'Mensagem reenviada', description: res.message });
      loadLogs();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi reenviada', description: err.message });
    } finally {
      setResendingId(null);
    }
  };

  const clearAllLogs = async () => {
    if (!window.confirm('Tem a certeza de que deseja apagar todo o histórico de logs de notificações?')) return;
    try {
      // O Supabase exige um filtro em DELETE; "id <> ''" abrange todos os registos.
      const { error } = await supabase.from('notification_logs').delete().neq('id', '');
      if (error) throw error;
      setLogs([]);
      toast({ title: 'Limpeza Concluída', description: 'O registo de comunicações foi apagado.' });
    } catch (err) {
      toast({ variant: 'destructive', title: 'Erro ao apagar', description: err.message });
    }
  };

  // Envio de teste real através da Edge Function; o resultado fica no registo.
  const runTestSend = async (type) => {
    if (!pb.authStore.token) {
      toast({ variant: 'destructive', title: 'Sessão expirada', description: 'Inicie sessão novamente para enviar um teste.' });
      return;
    }
    const isEmail = type === 'email';
    const target = window.prompt(
      isEmail ? 'Email que vai receber o teste:' : 'Número de WhatsApp que vai receber o teste (ex.: +244 923 000 000):',
      isEmail ? (pb.authStore.model?.email || '') : '',
    );
    if (!target || !target.trim()) return;

    setTestingType(type);
    try {
      const result = isEmail
        ? await testEmailApi(target.trim())
        : await testWhatsAppApi(target.trim());
      toast({ title: 'Teste enviado', description: result.message });
    } catch (err) {
      toast({ variant: 'destructive', title: 'Teste falhou', description: err.message });
    } finally {
      setTestingType(null);
      await loadLogs();
    }
  };

  const filteredLogs = logs.filter(log => {
    const searchLower = logSearch.toLowerCase();
    return (
      (log.customer_name || '').toLowerCase().includes(searchLower) ||
      (log.recipient || '').toLowerCase().includes(searchLower) ||
      (log.order_number || '').toLowerCase().includes(searchLower) ||
      (log.type || '').toLowerCase().includes(searchLower) ||
      (log.status || '').toLowerCase().includes(searchLower)
    );
  });

  if (loading) return <SeccaoCarregando />;

  return (
    <div className="space-y-6">
      <AdminViewNav state={sv} className="mb-0" />

      {activeSubTab === 'templates' && <EmailTemplatesPanel />}

      {activeSubTab === 'apps' ? (
        <div className="space-y-4">
          {loadError && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
              <span className="text-destructive">Não foi possível carregar as integrações: {loadError}</span>
              <Button size="sm" variant="outline" onClick={load}>Tentar de novo</Button>
            </div>
          )}
          
          {apps.map((app) => {
            const Desenho = DESENHO[app.code] || Settings2;
            return (
            <div key={app.id} className="bg-card border rounded-xl p-5 space-y-4 shadow-2xs hover:shadow-md transition-shadow duration-base">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="icone-duo grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Desenho className="h-5 w-5" /></span>
                  <div>
                    <p className="font-bold text-sm md:text-base text-foreground">{app.name}</p>
                    <p className="text-xs text-muted-foreground max-w-xl">{app.description}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={!!app.enabled} onCheckedChange={(v) => toggle(app, v)} id={`switch-${app.code}`} />
                </div>
              </div>

              {app.enabled && (
                <div className="pt-2 border-t border-border mt-2 animate-fadeIn">
                  {app.code === 'google_drive' && (
                    <DriveConfigForm app={app} onSave={saveConfig} />
                  )}

                  {app.code === 'whatsapp_business' && (
                    <WhatsAppBusinessConfigForm app={app} onSave={saveConfig} />
                  )}

                  {app.code === 'facebook_page' && (
                    <FacebookConfigForm app={app} onSave={saveConfig} />
                  )}

                  {app.code === 'pro2sms' && (
                    <Pro2SmsConfigForm app={app} onSave={saveConfig} />
                  )}

                </div>
              )}
            </div>
            );
          })}

          <div className="bg-muted/20 border rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="font-semibold text-sm">Configurado noutros separadores</p>
              <Button asChild size="sm" variant="outline">
                <a href="/admin?tab=settings">Abrir Configurações</a>
              </Button>
            </div>
            <ul className="grid sm:grid-cols-2 gap-3">
              {ELSEWHERE.map((item) => (
                <li key={item.name} className="flex gap-3 text-sm">
                  <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <span>
                    <span className="font-medium">{item.name}</span>
                    <span className="block text-xs text-muted-foreground">{item.where}</span>
                    {item.note && <span className="block text-[11px] text-muted-foreground mt-0.5">{item.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : activeSubTab === 'logs' ? (
        /* Logs tab */
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-muted/20 p-4 rounded-xl border border-border">
            <div className="space-y-1">
              <h3 className="font-bold text-sm md:text-base text-foreground">Relatório de Comunicações em Tempo Real</h3>
              <p className="text-xs text-muted-foreground">Histórico real de emails e mensagens WhatsApp enviados pelo servidor (últimos 50).</p>
            </div>
            
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => runTestSend('email')}
                disabled={!!testingType}
                className="text-xs font-semibold border-sky-200 text-sky-700 bg-sky-50 hover:bg-sky-100 flex items-center gap-1.5"
              >
                {testingType === 'email' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                Testar Email
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => runTestSend('whatsapp')}
                disabled={!!testingType}
                className="text-xs font-semibold border-teal-200 text-teal-700 bg-teal-50 hover:bg-teal-100 flex items-center gap-1.5"
              >
                {testingType === 'whatsapp' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                Testar WhatsApp API
              </Button>
              <Button variant="outline" size="icon" onClick={loadLogs} className="h-8 w-8" title="Recarregar registo" aria-label="Recarregar registo">
                <RefreshCw className={`h-4 w-4 ${loadingLogs ? 'animate-spin' : ''}`} />
              </Button>
              <Button variant="destructive" size="sm" onClick={clearAllLogs} className="text-xs h-8">
                <Trash2 className="h-3.5 w-3.5" />
                Limpar Logs
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2 max-w-md">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Pesquisar por cliente, email ou número de pedido..."
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                className="pl-9 h-9 text-xs"
              />
            </div>
          </div>

          {loadingLogs ? (
            <AreaCarregando />
          ) : filteredLogs.length === 0 ? (
            <div className="text-center py-12 border rounded-xl bg-card">
              <Mail className="h-8 w-8 mx-auto text-muted-foreground mb-2 stroke-[1.5]" />
              <p className="font-bold text-sm">Nenhum log encontrado</p>
              <p className="text-xs text-muted-foreground max-w-xs mx-auto mt-1">Os envios aparecem aqui depois de uma encomenda ou de um teste em "Testar Email" / "Testar WhatsApp API".</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLogs.map((log) => {
                const isEmail = log.type === 'email';
                const isExpanded = expandedLogId === log.id;
                const status = LOG_STATUS[log.status] || LOG_STATUS.skipped;
                const StatusIcon = status.icon;

                return (
                  <div key={log.id} className="border rounded-xl bg-card overflow-hidden hover:border-primary/40 transition-colors">
                    {/* Log Main Bar */}
                    <div 
                      onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                      className="p-4 flex flex-wrap items-center justify-between gap-4 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-3">
                        <span className={`p-2 rounded-lg text-white ${isEmail ? 'bg-sky-500' : 'bg-teal-500'}`}>
                          {isEmail ? <Mail className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-xs md:text-sm text-foreground">{log.customer_name || 'Cliente'}</p>
                            <span className="text-[10px] bg-muted px-2 py-0.5 rounded-full font-semibold text-muted-foreground">
                              {log.order_number || 'Sem Pedido'}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground font-mono">{log.recipient}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right hidden md:block">
                          <p className="text-[10px] text-muted-foreground">
                            {new Date(log.created).toLocaleDateString('pt-AO')} às {new Date(log.created).toLocaleTimeString('pt-AO')}
                          </p>
                          <p className="text-[9px] text-primary font-mono font-bold uppercase tracking-wider">
                            {LOG_CONTEXT[log.context] || log.context}{log.provider ? ` · ${log.provider}` : ''}
                          </p>
                        </div>
                        <span className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${status.badge}`}>
                          <StatusIcon className="h-3 w-3" />
                          {status.label}
                        </span>
                      </div>
                    </div>

                    {/* Expanded Handshake Logs & Preview */}
                    {isExpanded && (
                      <div className="p-4 bg-muted/10 border-t border-border space-y-4 animate-fadeIn">
                        {/* Header details */}
                        <div className="grid sm:grid-cols-2 gap-4 text-xs">
                          <div>
                            <p className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px] mb-1">Assunto / Endpoint</p>
                            <p className="font-bold text-foreground">{log.subject || (isEmail ? 'Sem assunto' : 'Mensagem WhatsApp')}</p>
                          </div>
                          <div>
                            <p className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px] mb-1">ID do Registo</p>
                            <p className="font-mono text-muted-foreground break-all">{log.id}</p>
                          </div>
                        </div>

                        {/* Handshake Technical terminal */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs text-muted-foreground bg-slate-900 text-slate-200 px-3 py-1.5 rounded-t-lg font-mono">
                            <span className="flex items-center gap-1.5">
                              <Terminal className="h-3.5 w-3.5 text-sky-400" />
                              {isEmail ? 'RESPOSTA DO SERVIDOR DE EMAIL' : 'RESPOSTA DA WHATSAPP CLOUD API'}
                            </span>
                            <span className={`text-[10px] font-extrabold flex items-center gap-1 ${status.text}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`}></span>
                              {(log.status || '').toUpperCase()}
                            </span>
                          </div>
                          <pre className="p-4 bg-slate-950 text-slate-200 rounded-b-lg text-[10.5px] font-mono leading-relaxed overflow-x-auto border border-slate-800 whitespace-pre-wrap max-h-60 shadow-inner">
                            {log.detail || 'Sem detalhes registados.'}
                          </pre>
                        </div>

                        {/* Visual Message Body content */}
                        <div className="space-y-1.5 border rounded-lg p-3.5 bg-background">
                          <p className="text-xs font-bold text-foreground border-b pb-1.5 mb-2 flex items-center gap-1">
                            <BookOpen className="h-3.5 w-3.5 text-primary" />
                            Visualização do Conteúdo
                          </p>
                          {isEmail ? (
                            <div 
                              className="border rounded p-3 bg-white text-black text-xs overflow-auto max-h-80 shadow-2xs"
                              dangerouslySetInnerHTML={{ __html: sanitizeHtml(log.content) }}
                            />
                          ) : (
                            <div className="p-3 rounded-lg bg-teal-50/50 border border-teal-100 text-xs text-slate-700 leading-relaxed max-w-md font-medium">
                              <strong className="text-teal-900">WhatsApp Business:</strong> {log.content}
                            </div>
                          )}
                        </div>

                        {canResend(log) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                            <p className="text-[11px] text-muted-foreground">
                              Reenvia a mensagem tal como foi composta, para o mesmo destinatário.
                            </p>
                            <Button size="sm" variant="outline" disabled={resendingId === log.id} onClick={() => resendLog(log)}>
                              {resendingId === log.id
                                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                : <RotateCw className="h-3.5 w-3.5" />}
                              <span className="ml-1.5">Reenviar</span>
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
