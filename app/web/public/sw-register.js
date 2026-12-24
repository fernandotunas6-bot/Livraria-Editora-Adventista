// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Registo do service worker.
 *
 * Em ficheiro e não dentro do HTML para a política de segurança de conteúdo poder proibir
 * scripts embutidos por completo. Com o script no HTML, a única alternativa era autorizar
 * `unsafe-inline` — que abre a porta a qualquer script injectado — ou fixar o hash deste
 * bloco, que parte em silêncio na primeira vez que alguém lhe mexer num espaço.
 */
if ('serviceWorker' in navigator) {
	const isLocalDev = ['localhost', '127.0.0.1'].includes(location.hostname);
	if (isLocalDev) {
		// Em desenvolvimento, limpar SW/cache antigo que causa tela branca com Vite
		navigator.serviceWorker.getRegistrations().then((regs) => {
			regs.forEach((r) => r.unregister());
		});
		caches.keys().then((keys) => {
			keys.forEach((k) => caches.delete(k));
		});
	} else {
		window.addEventListener('load', () => {
			navigator.serviceWorker.register('/sw.js').then((reg) => {
				// A app instalada fica dias aberta em segundo plano: o navegador só procura um sw.js
				// novo ao abrir uma página. Procura também ao voltar à app (no máximo de 10 em 10
				// minutos) e de hora a hora com ela aberta. A versão da app em si é a do
				// /version.json (lib/appVersion.js), que se instala sozinha num momento seguro.
				let ultima = Date.now();
				const procurar = () => {
					if (Date.now() - ultima < 10 * 60 * 1000) return;
					ultima = Date.now();
					reg.update().catch(() => {});
				};
				document.addEventListener('visibilitychange', () => {
					if (document.visibilityState === 'visible') procurar();
				});
				setInterval(procurar, 60 * 60 * 1000);
			}).catch(() => {});
		});
	}
}

/**
 * A página que não arrancou. Se, nos segundos de uma publicação, um dos ficheiros de código do HTML veio como página em vez de código, a
 * aplicação nem começa e ficava «A carregar» para sempre. Aqui pedem-se outra vez sem a cache do navegador e recarrega-se, no máximo três
 * vezes por minuto e cada vez com mais espera. Se vieram bem (ou não há rede), o problema é outro e não se mexe.
 *
 * Quando o ficheiro errado ficou guardado na rede da Cloudflare, pedi-lo outra vez traz o mesmo: quem o contorna é o service worker
 * (buscarCodigo, em sw.js). Numa primeira visita ele ainda está a instalar-se: espera-se por ele, até 6 segundos, antes de recarregar.
 */
window.addEventListener('load', async () => {
	if (window.__livrariaArrancou) return;
	const enderecos = [...document.querySelectorAll('script[type="module"][src], link[rel="modulepreload"], link[rel="stylesheet"]')]
		.map((e) => e.src || e.href).filter((u) => u.startsWith(location.origin + '/assets/'));
	const errado = (r) => !r.ok || (r.headers.get('content-type') || '').includes('text/html');
	const estado = await Promise.all(enderecos.map((u) => fetch(u).then(errado, () => false)));
	const maus = enderecos.filter((_, i) => estado[i]);
	if (!maus.length) return;
	let vezes;
	try {
		const [quando, n] = (sessionStorage.getItem('livraria:arranque-falhado') || '0:0').split(':').map(Number);
		vezes = Date.now() - quando < 60000 ? n : 0;
		if (vezes >= 3) return;
		sessionStorage.setItem('livraria:arranque-falhado', Date.now() + ':' + (vezes + 1));
	} catch (e) {
		return; // sem onde guardar quantas vezes foi, recarregar podia ser um ciclo
	}
	setTimeout(() => {
		const instalado = navigator.serviceWorker?.ready;
		Promise.allSettled([
			...maus.map((u) => fetch(u, { cache: 'reload' })),
			instalado && Promise.race([instalado, new Promise((r) => { setTimeout(r, 6000); })]),
		]).then(() => location.reload());
	}, vezes * 3000);
});
