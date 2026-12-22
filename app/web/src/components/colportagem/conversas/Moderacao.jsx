// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { Copy, EyeOff, Flag, MessageCircle, MoreHorizontal, Trash2, UserMinus, UserX } from '@/icones';
import SupportRating from '@/components/assistant/SupportRating';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { BARRIERS } from '@/lib/readerChat';
import { cn } from '@/lib/utils';

// O que só as conversas da comunidade têm: apagar, denunciar, bloquear, e porque é que não se pode escrever.

// Os mesmos motivos das publicações (components/community/PostCard.jsx).
const MOTIVOS = ['Spam ou publicidade', 'Link suspeito', 'Ofensivo ou desrespeitoso', 'Outro motivo'];
export const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || 'esta pessoa';

/** Responder e «⋯», ao lado de uma mensagem: no telemóvel ocupam 36 px e recebem o toque em 44 (`tap-target`, index.css). */
export const BOTAO_DA_MENSAGEM = 'tap-target h-9 w-9 shrink-0 text-muted-foreground opacity-70 md:h-7 md:w-7';

/** O «⋯» de uma mensagem da comunidade. `sala`: é a sala dos leitores. */
export function OpcoesDaMensagem({ m, sala, equipa, em }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="icon" variant="ghost" className={cn(BOTAO_DA_MENSAGEM, 'data-[state=open]:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100')}
          aria-label={m.minha ? 'Opções da minha mensagem' : `Opções da mensagem de ${m.autor_nome}`}><MoreHorizontal className="h-4 w-4 md:h-3.5 md:w-3.5" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={m.minha ? 'end' : 'start'}>
        {sala && !m.minha && <DropdownMenuItem onSelect={() => em.privado(m)}><MessageCircle className="mr-1 h-4 w-4" aria-hidden="true" /> Conversar em privado</DropdownMenuItem>}
        {m.corpo && <DropdownMenuItem onSelect={() => em.copiar(m)}><Copy className="mr-1 h-4 w-4" aria-hidden="true" /> Copiar o texto</DropdownMenuItem>}
        <DropdownMenuSeparator />
        {m.minha
          ? <DropdownMenuItem onSelect={() => em.perguntar('apagar', m)} className="text-destructive focus:text-destructive"><Trash2 className="mr-1 h-4 w-4" aria-hidden="true" /> Apagar</DropdownMenuItem>
          : <DropdownMenuItem onSelect={() => em.perguntar('denunciar', m)}><Flag className="mr-1 h-4 w-4" aria-hidden="true" /> Denunciar</DropdownMenuItem>}
        {sala && !m.minha && m.autor_lado !== 'livraria' && (
          <DropdownMenuItem onSelect={() => em.perguntar('bloquear', m)}><UserX className="mr-1 h-4 w-4" aria-hidden="true" /> Bloquear {primeiroNome(m.autor_nome)}</DropdownMenuItem>
        )}
        {sala && !m.minha && equipa && <DropdownMenuItem onSelect={() => em.ocultar(m)}><EyeOff className="mr-1 h-4 w-4" aria-hidden="true" /> Ocultar (equipa)</DropdownMenuItem>}
        {sala && !m.minha && equipa && m.autor_foto && <DropdownMenuItem onSelect={() => em.retirarFoto(m)}><UserMinus className="mr-1 h-4 w-4" aria-hidden="true" /> Retirar a fotografia (equipa)</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A pergunta por cima da caixa de escrita: porquê a denúncia, apagar, bloquear. Não abre janelas. */
export function Pergunta({ tipo, nome, sala, ocupado, onFazer, onFechar }) {
  const texto = {
    denunciar: `Porque denuncia esta mensagem?${sala ? '' : ' A equipa passa a vê-la, e só a ela.'}`,
    apagar: 'Apagar esta mensagem para todos?',
    bloquear: `Bloquear ${nome}? Deixa de ver o que esta pessoa escreve; ela não é avisada. Desbloqueia-se em Perfil → Segurança e privacidade.`,
  }[tipo];
  return (
    <div className="space-y-2.5 border-t border-border bg-muted/40 px-3 py-3" role="group" aria-label={texto} data-pergunta={tipo}>
      <p className="text-sm">{texto}</p>
      <div className="flex flex-wrap gap-2">
        {tipo === 'denunciar'
          ? MOTIVOS.map((r) => <Button key={r} type="button" size="sm" variant="outline" disabled={ocupado} onClick={() => onFazer(r)}>{r}</Button>)
          : <Button type="button" size="sm" variant={tipo === 'apagar' ? 'destructive' : 'default'} disabled={ocupado} onClick={() => onFazer()}>{tipo === 'apagar' ? 'Apagar' : 'Bloquear'}</Button>}
        <Button type="button" size="sm" variant="ghost" disabled={ocupado} onClick={onFechar}>Cancelar</Button>
      </div>
    </div>
  );
}

/**
 * Em vez da caixa de escrita, quando não se pode escrever: a razão e, se depender de quem lê, o botão que a resolve. `avaliar`:
 * o id de um pedido resolvido ainda por avaliar.
 */
export function Barreira({ barreira, avaliar = '', onDesbloquear, onLigar, onNovoPedido, onAvaliado }) {
  const texto = barreira === 'resolvido' ? 'Este pedido está resolvido. Para outro assunto, comece uma conversa nova.' : BARRIERS[barreira] || BARRIERS['sem-acesso'];
  const [rotulo, fazer] = { bloqueou: ['Desbloquear', onDesbloquear], desligadas: ['Ligar as mensagens', onLigar], resolvido: ['Nova conversa', onNovoPedido] }[barreira] || [];
  return (
    <div className="space-y-3 border-t border-border px-3 py-3" data-barreira={barreira}>
      {avaliar && <SupportRating compact threadId={avaliar} onRated={onAvaliado} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">{texto}</p>
        {rotulo && <Button type="button" size="sm" variant="outline" onClick={fazer}>{rotulo}</Button>}
      </div>
    </div>
  );
}

const INTRODUCOES = {
  sala: 'Aqui falam todos os leitores com conta. Respeito, sempre: discorde das ideias, não das pessoas. Não escreva telefones, moradas nem documentos, nem mostre outras pessoas sem elas saberem.',
  leitor: 'Só os dois lêem esta conversa. A equipa da livraria só vê uma mensagem se um dos dois a denunciar. Não envie palavras-passe, dados de pagamento nem documentos.',
  livraria: 'Escreva à equipa da livraria: uma encomenda, um pagamento, uma entrega ou outra dúvida. A resposta chega aqui e aos seus avisos.',
};

// Porque é que ainda não há o botão das imagens.
const SEM_IMAGENS = { sala: ' As imagens são dos Leitores da comunidade.', leitor: ' Pode mandar imagens depois de a outra pessoa responder.' };

/** O que fica à cabeça de uma conversa: quem a lê e o que não se deve lá escrever. As da colportagem não têm. */
export function Introducao({ tipo, imagens = true }) {
  if (!INTRODUCOES[tipo]) return null;
  return <p className="mx-auto max-w-md rounded-xl bg-muted/60 px-4 py-3 text-center text-[13px] leading-snug text-muted-foreground" data-introducao={tipo}>{INTRODUCOES[tipo]}{!imagens && SEM_IMAGENS[tipo]}</p>;
}
