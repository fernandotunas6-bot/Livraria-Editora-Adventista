// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Primeiro de tudo: o www e o endereço do Pages vão para o domínio principal (lib/canonicalHost.js).
import { REDIRECTING_TO_CANONICAL } from '@/lib/canonicalHost';
import { applyStoreScriptPolicy } from '@/lib/storeCsp';
import { EM_GESTAO } from '@/lib/gestaoHost';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App, { trazerPagina } from '@/App';
// Os tipos de letra da loja, servidos daqui (antes vinham da Google; ver index.html): a Source
// Serif 4 nos títulos e a Inter no texto, as duas só com o eixo do peso. O tamanho óptico da
// Source Serif 4 mais do que duplicava o ficheiro (122 KB contra 51 KB no alfabeto latino) por uma
// diferença que mal se vê. O itálico verdadeiro serve as citações e o browser só o descarrega
// quando há texto em itálico na página.
import '@fontsource-variable/source-serif-4/wght.css';
import '@fontsource-variable/source-serif-4/wght-italic.css';
import '@fontsource-variable/inter/wght.css';
import '@/index.css';
import { initFeatureFlags } from '@/lib/featureFlags';
import { installStaleChunkReload } from '@/lib/staleChunkReload';
import { esperarProduto, prefetchProduct } from '@/api/EcommerceApi';
import { guardarMedidas, iniciarArranque, terminarArranque } from '@/lib/arranque';
import { installTelemetry } from '@/lib/telemetry';
import { capturarPedidoDeInstalacao } from '@/lib/pwaInstall';
import { anunciosPublicos } from '@/lib/anunciosPublicos';
import { temPublicidadeNoTopo } from '@/lib/paginasRapidas';
import { eAppNativa, esconderArranque } from '@/lib/nativeApp';

// O código chegou todo: o public/sw-register.js já não precisa de o ir buscar outra vez.
window.__livrariaArrancou = true;

// Na loja, uma política de scripts mais apertada do que a do `_headers` (sem os domínios da Google,
// que só o painel usa), antes de qualquer outro script da página (lib/storeCsp.js).
applyStoreScriptPolicy({ pathname: window.location.pathname, emGestao: EM_GESTAO });

// Antes de montar: os interruptores viram atributos no `<html>`, e o CSS já encontra o
// estado certo na primeira pintura. Feito depois, os elementos apareciam um instante com
// os efeitos ligados antes de os perderem.
initFeatureFlags();

// Depois de uma publicação, quem tinha o site aberto pede ficheiros que já não existem:
// recarrega para a versão nova, em vez de cair em "Algo correu mal".
installStaleChunkReload();

// O pedido de instalação da app (Android) chega cedo, muitas vezes antes de o aviso «Instalar»
// ser carregado: guarda-se já, para o botão o poder usar (lib/pwaInstall.js).
capturarPedidoDeInstalacao();

// Os erros de JavaScript e a velocidade medida em quem visita, para o painel (Sistema → Saúde do
// site). Os erros desde já; as Core Web Vitals depois do load. Ver lib/telemetry.js.
installTelemetry();

// Ficha de um livro aberta directamente: os dados do livro começam a vir já, em paralelo com o
// código da página (que é carregado a pedido). Antes, só eram pedidos depois de ele chegar.
const fichaAberta = /^\/product\/([^/?#]+)/.exec(window.location.pathname);
if (fichaAberta && !REDIRECTING_TO_CANONICAL) prefetchProduct(decodeURIComponent(fichaAberta[1]));

// O HTML já mostra o topo da página (arranque/topos.js). Montar antes de o código dela chegar punha «A carregar» no lugar do que
// a pessoa já estava a ler; espera-se por ele (e, na ficha de um livro, pelos dados) enquanto não passar do razoável.
const ESPERA_MAXIMA_MS = 4000;

function montar() {
	guardarMedidas();
	ReactDOM.createRoot(document.getElementById('root')).render(
		<App />
	);
	// Só a primeira página entra sem animações. O tempo dá para ela se desenhar num telemóvel lento.
	setTimeout(terminarArranque, 1500);
	// No app iOS, o logotipo do arranque sai quando o site já pintou (lib/nativeApp.js).
	if (eAppNativa()) requestAnimationFrame(() => requestAnimationFrame(() => { esconderArranque(); }));
}

if (!REDIRECTING_TO_CANONICAL) {
	const pagina = iniciarArranque({ emGestao: EM_GESTAO });
	if (!pagina) montar();
	else {
		const esperar = (ms) => new Promise((r) => { setTimeout(r, ms); });
		// A publicidade do cimo, lida ao mesmo tempo que o código: chegada depois da página, empurrava-a para baixo.
		const anuncios = temPublicidadeNoTopo(pagina) ? anunciosPublicos() : Promise.resolve([]);
		const pronta = Promise.all([trazerPagina(pagina), fichaAberta && esperarProduto(decodeURIComponent(fichaAberta[1]))])
			.then(([trazerEspaco]) => Promise.race([anuncios.then((lista) => lista.length && trazerEspaco?.()), esperar(700)]));
		// Uma falha (sem rede, uma publicação nova) monta na mesma: é a página que mostra o erro, ou o recarrega.
		Promise.race([pronta, esperar(ESPERA_MAXIMA_MS)]).catch(() => {}).then(montar);
	}
}