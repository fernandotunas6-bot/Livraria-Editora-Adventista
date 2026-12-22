// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O recibo em PDF e o seu envio (o dono, 22/12: por WhatsApp ou por email, segue sempre o PDF). O desenho do documento está
// em packages/pdf, o mesmo da Edge Function; aqui juntam-se os dados e escolhe-se o caminho:
// 1. a loja envia (WhatsApp Business ou email configurados): o PDF sai do servidor, já para o cliente;
// 2. senão, o telemóvel de quem carregou no botão: lib/enviarFicheiro.js.

import { lerImagem } from '../../../../packages/pdf/pdf.js';
import { dadosDaEncomenda, dadosDaVenda, nomeDoRecibo, reciboPdf } from '../../../../packages/pdf/recibo.js';
import { ligacaoDoRecibo, nomeDoMetodo, numeroDaVenda, whatsapp } from '@/lib/balcaoColportor';
import { enviarFicheiro } from '@/lib/enviarFicheiro';
import { pedirEnvioDoRecibo } from '@/lib/messaging';
import { buildReceiptText, receiptTitle } from '@/lib/receipt';

const TIPO = 'application/pdf';

/** O PDF de uma encomenda (formato de `receiptFromOrder`). `marca`: de `receiptBrand`. Sem assinatura legível, sai sem ela. */
export async function reciboDaEncomenda(encomenda, marca = {}) {
  const imagem = encomenda.checkoutSignature ? await lerImagem(encomenda.checkoutSignature) : null;
  const loja = { nome: marca.name, telefone: marca.phone, email: marca.email, morada: marca.address, empresa: marca.legalName, nif: marca.nif };
  const dados = dadosDaEncomenda(encomenda, loja, imagem && { imagem, nome: encomenda.signerName || encomenda.customerName, data: encomenda.signatureSignedAt || encomenda.createdAt });
  return { bytes: reciboPdf(dados), nome: nomeDoRecibo(dados.titulo, dados.numero), tipo: TIPO };
}

/** O PDF de uma venda em mão, com `me` = o colportor. Sem esperas: faz-se com o toque no botão, também sem Internet. */
export function reciboDaVenda(venda, me, origem) {
  const metodos = [...new Set((venda.recebimentos || []).map((r) => r.metodo))];
  if (!metodos.length && Number(venda.pago) > 0 && venda.metodo) metodos.push(venda.metodo);
  const dados = dadosDaVenda(
    { ...venda, numero: numeroDaVenda(venda.numero), pagamento: metodos.map(nomeDoMetodo).join(' e ') },
    { nome: me?.full_name || me?.nome, code: me?.code },
    ligacaoDoRecibo(venda.recibo, origem),
  );
  return { bytes: reciboPdf(dados), nome: nomeDoRecibo(dados.titulo, dados.numero), tipo: TIPO };
}

const abrir = (url) => { window.open(url, '_blank', 'noopener,noreferrer'); };

/** O que dizer a quem carregou no botão, conforme o caminho que o ficheiro levou. Nada, quando a folha do sistema já o mostrou. */
export function avisoDoEnvio(estado, por = 'whatsapp') {
  const onde = por === 'email' ? 'no email' : 'na conversa';
  if (estado === 'guardado') return { title: 'Recibo guardado em PDF', description: `Está nas transferências: anexe-o ${onde} que se abriu.` };
  if (estado === 'sem-ficheiro') return { title: 'Seguiu só o texto', description: 'Esta versão da aplicação ainda não envia ficheiros. Actualize-a, ou use o site no navegador, para enviar o PDF.' };
  if (estado === 'loja') return { title: 'Recibo enviado em PDF', description: por === 'email' ? 'Chega ao email da encomenda dentro de instantes.' : 'Chega ao WhatsApp do número da encomenda.' };
  return null;
}

/**
 * Envia o PDF pelo aparelho e, onde ele não pode seguir sozinho, abre a conversa (ou o email) para o anexar. `texto`: o que
 * se escreve lá; `textoSemFicheiro`: o que se manda no lugar do PDF, na aplicação antiga.
 */
export async function enviarReciboPeloAparelho(ficheiro, { por = 'whatsapp', telefone = '', email = '', assunto = '', texto = '', textoSemFicheiro = '' }) {
  const estado = await enviarFicheiro(ficheiro, { por, telefone, email, assunto, texto });
  if (estado === 'guardado' || estado === 'sem-ficheiro') {
    const t = estado === 'guardado' ? texto : textoSemFicheiro || texto;
    abrir(por === 'email' ? `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(t)}` : whatsapp(telefone, t));
  }
  return estado;
}

/**
 * Envia o recibo de uma encomenda por 'whatsapp' ou por 'email'. `pelaLoja`: a loja tem esse canal configurado. Se o envio
 * dela falhar, segue pelo aparelho. Devolve o estado, para `avisoDoEnvio`.
 */
export async function enviarReciboDaEncomenda(encomenda, { por, ficheiro, pelaLoja = false, telefone = encomenda.phone, email = encomenda.email }) {
  if (pelaLoja && encomenda.orderNumber && encomenda.email && (por === 'email' || encomenda.phone)) {
    try {
      const r = await pedirEnvioDoRecibo(por, { orderNumber: encomenda.orderNumber, email: encomenda.email, phone: encomenda.phone });
      if (r.sent) return 'loja';
    } catch (err) {
      console.error('Recibo pela loja:', err);
    }
  }
  const titulo = receiptTitle(encomenda);
  return enviarReciboPeloAparelho(await ficheiro, {
    por, telefone, email,
    assunto: `${titulo} ${encomenda.orderNumber || ''} — Livraria Adventista`.replace(/\s+/g, ' '),
    texto: `Segue em PDF ${titulo === 'Recibo' ? 'o recibo' : 'a nota de encomenda'} ${encomenda.orderNumber || ''} da Livraria Adventista.`.replace(/\s+/g, ' '),
    textoSemFicheiro: buildReceiptText(encomenda),
  });
}
