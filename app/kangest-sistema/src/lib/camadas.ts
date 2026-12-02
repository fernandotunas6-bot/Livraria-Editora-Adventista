/**
 * Camadas por cima do ecrã: as janelas (Modal), o ecrã bloqueado, a pesquisa (Ctrl K), a lista expandida e o menu dos
 * ecrãs pequenos. Só a de cima recebe o teclado e o rato: o resto da página fica `inert` enquanto ela estiver aberta.
 *
 * Porquê (o dono, 2/12: «foca fora de contexto, os modais também»):
 *  - o foco ficava por trás da janela. No Mac (WebKit) um clique num botão não lhe dá o foco, por isso o foco ficava
 *    no campo onde se estava a escrever (a pesquisa da lista, o código do POS) e o que se escrevia, ou o leitor de
 *    códigos, ia parar a esse campo, por trás da janela;
 *  - o Tab passava pelos 30 a 40 botões e ligações tapados (o menu, «Abrir POS»…), e o ecrã por trás deslocava-se.
 *
 * Ao abrir, o foco entra na camada: no campo com `autoFocus`; senão, com rato, no primeiro campo de texto; senão na
 * própria janela (num ecrã táctil não se abre o teclado do ecrã sem se pedir). Ao fechar, volta a quem o tinha antes.
 */
import { useLayoutEffect, type RefObject } from "react";

type Camada = { el: HTMLElement; anterior: Element | null };

const pilha: Camada[] = [];
/** Os elementos a que se pôs `inert` aqui (os que já o tinham por outra razão não se tocam). */
const tapados = new Set<Element>();

/** As notificações (sonner) ficam por cima de tudo e clicáveis: um erro ao guardar numa janela fecha-se no «x». */
const MANTER = 'section[aria-label^="Notifications"], [data-sonner-toaster]';
const NAO_TAPAR = new Set(["SCRIPT", "STYLE", "LINK", "TEMPLATE", "NOSCRIPT"]);

/** O foco actual e o de antes (o `autoFocus` da janela já mudou o foco quando a camada se regista). */
let actual: Element | null = null;
let antes: Element | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "focusin",
    (e) => {
      antes = actual;
      actual = e.target instanceof Element ? e.target : null;
    },
    true,
  );
  document.addEventListener(
    "focusout",
    (e) => {
      // o foco saiu para lado nenhum (o body)
      if (!(e as FocusEvent).relatedTarget) {
        antes = actual;
        actual = null;
      }
    },
    true,
  );
}

function tapar(el: Element) {
  if (NAO_TAPAR.has(el.tagName) || el.hasAttribute("inert") || el.matches(MANTER)) return;
  if (el.querySelector(MANTER)) {
    // dentro está o que fica clicável: desce e tapa o resto
    for (const filho of Array.from(el.children)) tapar(filho);
    return;
  }
  el.setAttribute("inert", "");
  tapados.add(el);
}

/** Tapa tudo menos a camada de cima (e o caminho até ela). */
function reaplicar() {
  for (const el of tapados) el.removeAttribute("inert");
  tapados.clear();
  const topo = pilha[pilha.length - 1];
  if (!topo || !topo.el.isConnected) return;
  for (let el: Element = topo.el; el.parentElement && el !== document.body; el = el.parentElement) {
    for (const irmao of Array.from(el.parentElement.children)) if (irmao !== el) tapar(irmao);
  }
}

const CAMPO =
  "input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file]):not([type=range]):not([type=color]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled]):not([readonly])";

const visivel = (el: Element) => el.getClientRects().length > 0;

/** Rato ou trackpad (e não um ecrã táctil, onde focar um campo abre o teclado do ecrã). */
function comRato() {
  if (typeof document !== "undefined" && document.documentElement.dataset.toque === "1") return false;
  return typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches;
}

function focarDentro(el: HTMLElement) {
  const activo = document.activeElement;
  if (activo && activo !== document.body && el.contains(activo)) return; // o autoFocus já tratou
  const campo = comRato() ? Array.from(el.querySelectorAll<HTMLElement>(CAMPO)).find(visivel) : undefined;
  const janela = el.hasAttribute("tabindex") ? el : el.querySelector<HTMLElement>('[tabindex="-1"]');
  (campo ?? janela ?? el).focus({ preventScroll: true });
}

function devolver(anterior: Element | null) {
  if (!(anterior instanceof HTMLElement) || anterior === document.body || !anterior.isConnected || anterior.closest("[inert]")) return;
  anterior.focus({ preventScroll: true });
}

/**
 * Regista `ref` como camada enquanto `aberta`: o resto fica inerte, o foco entra, e ao fechar volta. Para a camada
 * receber o foco quando não tem campos, ela (ou a janela dentro dela) leva `tabIndex={-1}`.
 */
export function useCamada(ref: RefObject<HTMLElement | null>, aberta: boolean) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!aberta || !el) return;
    const activo = document.activeElement;
    const camada: Camada = { el, anterior: activo && el.contains(activo) ? antes : activo };
    pilha.push(camada);
    reaplicar();
    focarDentro(el);
    return () => {
      const i = pilha.indexOf(camada);
      const eraTopo = i === pilha.length - 1;
      if (i >= 0) pilha.splice(i, 1);
      reaplicar();
      const agora = document.activeElement;
      if (eraTopo && (!agora || agora === document.body || el.contains(agora))) devolver(camada.anterior);
    };
  }, [aberta, ref]);
}

/** Quantas camadas estão abertas (para os testes e para quem precise de saber se há uma janela por cima). */
export const camadasAbertas = () => pilha.length;
