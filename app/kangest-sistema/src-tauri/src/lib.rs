// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

mod agt;
mod ajustes;
pub mod api;
mod auditoria;
mod db;
pub mod edicao;
mod enderecos;
mod error;
mod interface;
mod nativo;
mod navegador;
pub mod http;
pub mod internet;
mod ligacoes;
mod produtor;
mod recursos;
mod rede;
mod segredos;
mod servico;
pub mod selo;
mod services;
mod sinc;
mod smtp;
mod state;
mod web;
pub mod webhooks;

use std::sync::Arc;

/// Pilha das threads que atendem pedidos (aplicação, postos em rede, browser, API). A emissão de documentos é uma
/// função assíncrona muito grande e, nas compilações de desenvolvimento, chega perto dos 2 MB de pilha por omissão
/// das threads; com 8 MB há margem larga (nas compilações oficiais usa muito menos).
pub(crate) const PILHA_PEDIDOS: usize = 8 * 1024 * 1024;

use serde_json::Value;
use tauri::Manager;

use error::AppError;
use state::AppState;

/// Ponto único de entrada do frontend: `invoke("rpc", { method, params })`.
/// Em modo cliente o mesmo pedido segue para o servidor da rede (ver `rede.rs`).
/// Os separadores do navegador (`web-*`) não chegam aqui, mesmo que carreguem uma página do programa (navegador.rs).
#[tauri::command]
async fn rpc(webview: tauri::Webview, state: tauri::State<'_, Arc<AppState>>, method: String, params: Option<Value>) -> Result<Value, AppError> {
    if !navegador::janela_do_programa(webview.label()) {
        return Err(AppError::msg("Os separadores do navegador não usam o programa."));
    }
    rede::chamar(&state, &method, params.unwrap_or(Value::Null)).await
}

/// Diálogo de impressão nativo. No macOS o `window.print()` do WKWebView não funciona,
/// por isso o frontend usa este comando; no Windows (WebView2) usa `window.print()`.
#[tauri::command]
fn imprimir(janela: tauri::WebviewWindow) -> Result<(), String> {
    if !navegador::janela_do_programa(janela.label()) {
        return Err("Os separadores do navegador não usam o programa.".into());
    }
    janela.print().map_err(|e| e.to_string())
}

/// Reinicia a aplicação (depois de marcar um restauro de cópia de segurança).
#[tauri::command]
fn reiniciar(app: tauri::AppHandle, webview: tauri::Webview) -> Result<(), String> {
    if !navegador::janela_do_programa(webview.label()) {
        return Err("Os separadores do navegador não usam o programa.".into());
    }
    app.restart();
}

/// N.º do posto desta máquina (ficheiro local; a base de dados pode vir a ser partilhada).
fn posto_local(dir: &std::path::Path) -> i64 {
    std::fs::read_to_string(dir.join("posto.json"))
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| v["posto_id"].as_i64())
        .unwrap_or(1)
}

pub fn run() {
    // o runtime assíncrono da aplicação com threads de pilha maior (ver PILHA_PEDIDOS)
    match tokio::runtime::Builder::new_multi_thread().enable_all().thread_stack_size(PILHA_PEDIDOS).thread_name("kangest-rt").build() {
        Ok(rt) => {
            tauri::async_runtime::set(rt.handle().clone());
            // o runtime vive enquanto o programa viver
            std::mem::forget(rt);
        }
        Err(e) => eprintln!("Runtime assíncrono por omissão (não foi possível criar o próprio: {e})"),
    }
    // o ecrã que se actualiza sem instalador (src/interface.rs): o fornecedor dos ficheiros e o pacote guardado, antes
    // de as janelas abrirem
    let mut contexto = tauri::generate_context!();
    interface::preparar(&mut contexto);
    tauri::Builder::default()
        // tem de ser o primeiro plugin: abrir o KanGest outra vez traz a janela aberta para a frente, em vez de uma
        // segunda cópia a escrever na mesma base (src/nativo.rs)
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(janela) = app.get_webview_window("main") {
                let _ = janela.unminimize();
                let _ = janela.show();
                let _ = janela.set_focus();
            }
        }))
        // as ligações kangest:// do painel do site (src/ligacoes.rs): só levam a um ecrã
        .plugin(tauri_plugin_deep_link::init())
        // abrir ao ligar o computador (Configurações → Rede): chave «Run» no Windows, LaunchAgent no macOS
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        // notificações do sistema: o que falha em segundo plano (src/nativo.rs, notificar)
        .plugin(tauri_plugin_notification::init())
        // janelas nativas de guardar e abrir (o ecrã usa-as em src/lib/dialogos.ts; permissões em capabilities/nativo.json)
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            nativo::definir(app.handle().clone());
            // as ligações kangest:// (src/ligacoes.rs): com o programa aberto, e a que o abriu
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                // no Windows, o registo do esquema confirma-se a cada arranque (o instalador já o fez; no Mac vem no pacote)
                #[cfg(any(windows, target_os = "linux"))]
                if let Err(e) = app.deep_link().register_all() {
                    eprintln!("As ligações kangest:// não ficaram registadas: {e}");
                }
                let h = app.handle().clone();
                app.deep_link().on_open_url(move |e| ligacoes::abrir(&h, &e.urls()));
                if let Ok(Some(urls)) = app.deep_link().get_current() {
                    ligacoes::abrir(app.handle(), &urls);
                }
            }
            // selo de integridade do executável (só nas compilações oficiais; corre numa thread à parte)
            if let Ok(recursos) = app.path().resource_dir() {
                selo::iniciar(recursos);
            } else {
                selo::iniciar(std::path::PathBuf::new());
            }
            let dir = app.path().app_data_dir()?;
            interface::confirmar_pasta(&dir);
            // sem a pasta dos dados, o cofre ou a base, o programa não arranca: diz porquê numa janela do sistema, em vez
            // de fechar sem nada (nativo::falha_no_arranque)
            if let Err(e) = std::fs::create_dir_all(&dir) {
                let erro = if error::disco_cheio(&e) { "o disco está cheio".to_string() } else { e.to_string() };
                nativo::falha_no_arranque(app.handle(), &dir, &format!("Não foi possível criar a pasta dos dados ({erro})."));
                return Ok(());
            }
            let caminho = dir.join("kigest.db");
            // chave mestra dos segredos da configuração (fora da base de dados)
            if let Err(e) = segredos::iniciar(&dir) {
                nativo::falha_no_arranque(app.handle(), &dir, &e.to_string());
                return Ok(());
            }
            // proxy desta máquina para a Internet (internet.json; sem ele, o do sistema)
            internet::carregar(&dir);
            // as escolhas deste computador: fechar para a bandeja e não adormecer (servico.json)
            servico::carregar(&dir);
            // restauro de uma cópia de segurança marcado antes de reiniciar
            match services::sistema::aplicar_restauro_pendente(&dir) {
                Ok(Some(origem)) => eprintln!("Cópia de segurança restaurada: {origem}"),
                Ok(None) => {}
                Err(e) => eprintln!("O restauro da cópia de segurança falhou: {e}"),
            }
            let pool = match tauri::async_runtime::block_on(db::abrir(&caminho)) {
                Ok(p) => p,
                Err(e) => {
                    nativo::falha_no_arranque(app.handle(), &dir, &e.to_string());
                    return Ok(());
                }
            };
            if let Err(e) = tauri::async_runtime::block_on(segredos::cifrar_existentes(&pool)) {
                eprintln!("Não foi possível cifrar os segredos guardados: {e}");
            }
            // a versão deste arranque: depois de uma actualização fica marcada a verificação da base, que corre mais
            // tarde, em segundo plano (services/verificacao.rs)
            match tauri::async_runtime::block_on(services::verificacao::registar_arranque(&pool, env!("CARGO_PKG_VERSION"))) {
                Ok(true) => eprintln!("KanGest actualizado para a {}: a base vai ser verificada.", env!("CARGO_PKG_VERSION")),
                Ok(false) => {}
                Err(e) => eprintln!("Não foi possível registar a versão deste arranque: {e}"),
            }
            // os ajustes de dados entre versões, depois das migrações (src/ajustes.rs): um que falhe fica registado, volta
            // a tentar-se no arranque seguinte e não impede o programa de abrir
            match tauri::async_runtime::block_on(ajustes::aplicar(&pool, Some(dir.as_path()))) {
                Ok(r) if r["falhou"].is_string() => eprintln!("Ajustes de dados: ficou um por aplicar ({r})."),
                Ok(_) => {}
                Err(e) => eprintln!("Ajustes de dados: {e}"),
            }
            let mut estado = AppState::new(pool);
            estado.pasta_dados = dir.clone();
            // a pasta dos documentos: «Documentos/KanGest Livraria», visível e criada aqui (ou as Transferências, sem ela)
            estado.pasta_exportacao = services::sistema::pasta_de_omissao(app.path().document_dir().ok(), app.path().download_dir().ok(), &dir);
            *estado.pasta_escolhida.write().unwrap() = services::sistema::pasta_escolhida(&dir);
            tauri::async_runtime::block_on(async {
                estado.carregar_posto(posto_local(&dir)).await?;
                // Cópia de segurança automática diária (não impede o arranque se falhar).
                if let Err(e) = services::sistema::backup_automatico(&estado.pool, &dir).await {
                    eprintln!("Cópia de segurança automática falhou: {e}");
                }
                Ok::<_, AppError>(())
            })?;
            // Modo web: o servidor de rede entrega ao browser os mesmos ficheiros da aplicação embutidos aqui.
            let activos = app.asset_resolver();
            web::registar(Box::new(move |c: &str| activos.get(c.to_string()).map(|a| (a.bytes, a.mime_type))));
            // Postos em rede: abre o servidor ou liga-se a ele conforme o `rede.json` desta máquina.
            let estado = Arc::new(estado);
            rede::registar_estado(estado.clone());
            api::registar_estado(estado.clone());
            let config_rede = rede::carregar(&dir);
            if config_rede.modo == "servidor" {
                if let Err(e) = rede::iniciar_servidor(estado.clone(), &config_rede) {
                    eprintln!("Servidor de rede não arrancou: {e}");
                }
            } else if config_rede.cliente() {
                let st = estado.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(e) = rede::sincronizar_posto(&st).await {
                        eprintln!("Sem ligação ao servidor: {e}");
                    }
                });
            }
            // API de integração para outros sistemas: só na máquina que guarda a base de dados.
            if !config_rede.cliente() {
                api::arrancar(estado.clone());
            }
            // acesso pela Internet (subdomínio do KanGest): volta a ligar o túnel, se estiver activado
            services::acesso_web::arrancar(estado.clone());
            // avisos automáticos da API (webhooks) às lojas online e outros sistemas
            webhooks::iniciar(estado.clone());
            // a ligação à base central da livraria (só envia se este KanGest estiver emparelhado)
            sinc::iniciar(estado.clone());
            // e o tempo real da Loja online (o sinal «novidades» do site)
            sinc::tempo_real::iniciar(estado.clone());
            // a importação automática do KIGEST (só faz alguma coisa se alguém a ligou em Importar dados)
            services::importar_auto::iniciar(estado.clone());
            // Facturação electrónica da AGT: envia e consulta os documentos em segundo plano.
            services::fe::iniciar(estado.clone());
            // Cópias de segurança periódicas enquanto o programa está aberto.
            services::sistema::iniciar_agendamento(estado.clone());
            // Resumo diário ao dono por email (se estiver ligado no painel).
            services::resumo_email::iniciar(estado.clone());
            // Licença e equipa gerida no site: verificadas sozinhas, mesmo sem ninguém com sessão aberta.
            services::licenca::iniciar(estado.clone());
            // a verificação da base depois de uma actualização (só se este arranque a marcou) e a procura de versões
            // novas ao abrir e de hora a hora; a versão nova instala-se com «Actualizar agora» ou sozinha, quando
            // ninguém está a usar o KanGest (desde a 1.4.13)
            services::verificacao::iniciar(estado.clone());
            services::atualizacao::iniciar(estado.clone());
            app.manage(estado);
            // o ícone na bandeja e a vigia do sono (src/servico.rs)
            servico::iniciar(app.handle());
            Ok(())
        })
        // com a escolha «bandeja», fechar a janela principal deixa o KanGest a trabalhar (src/servico.rs)
        .on_window_event(|janela, evento| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = evento {
                if servico::esconder_em_vez_de_fechar(janela) {
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![rpc, imprimir, reiniciar, navegador::navegador])
        .build(contexto)
        .expect("erro ao iniciar o KanGest")
        .run(|_app, _evento| {
            // no Mac, clicar no ícone do Dock com a janela escondida traz a janela de volta
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _evento {
                servico::mostrar(_app);
            }
        });
}
