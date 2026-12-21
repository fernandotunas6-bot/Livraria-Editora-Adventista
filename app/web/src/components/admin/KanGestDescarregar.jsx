// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Apple, Copy, Download, GraduationCap, Link2, Monitor, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { lerInstaladores, PASTA_ESCOLAS, PASTA_INSTALADOR, sistemaDoAparelho, tamanhoLegivel } from '@/lib/kangestInstalador';

const data = (v) => (v ? new Date(`${v}T12:00:00`).toLocaleDateString('pt-PT', { dateStyle: 'long' }) : '');

/**
 * As duas edições: a da livraria (o programa das lojas, com os postos aqui em baixo) e a das escolas (a gestão
 * escolar para qualquer escola, sem ligação ao site; docs/KANGEST.md, «A edição das escolas»).
 */
const EDICOES = {
  livraria: { nome: 'KanGest Livraria', pasta: PASTA_INSTALADOR },
  escolas: { nome: 'KanGest Escolas', pasta: PASTA_ESCOLAS },
};

/**
 * Descarregar o KanGest (docs/KANGEST.md, «Descarregar e actualizar»): os instaladores que o «publicar» do
 * kangest-livraria.yml pôs no site, para Windows e para Mac (Apple Silicon e Intel), com a versão, o SHA-256 e um
 * aviso claro quando é uma versão de ensaio (sem a chave do produtor da AGT). O do sistema deste aparelho vem
 * primeiro. Fica só no painel. O do KanGest Escolas tem também a ligação para mandar a uma escola.
 */
export default function KanGestDescarregar({ edicao = 'livraria' }) {
  const { nome, pasta } = EDICOES[edicao] || EDICOES.livraria;
  const escolas = edicao === 'escolas';
  const [lista, setLista] = useState(undefined);

  useEffect(() => {
    let vivo = true;
    lerInstaladores(fetch, pasta).then((l) => vivo && setLista(l), () => vivo && setLista(null));
    return () => { vivo = false; };
  }, [pasta]);
  const aqui = sistemaDoAparelho();
  const destaque = (i) => (aqui === 'windows' && i.sistema.startsWith('windows')) || (aqui === 'mac' && i.sistema.startsWith('macos'));
  const instalador = lista?.[0];
  const temMac = (lista || []).some((i) => i.sistema.startsWith('macos'));

  const copiar = (txt, msg = 'Copiado.') => navigator.clipboard?.writeText(txt).then(() => toast.success(msg), () => toast.error('Não foi possível copiar.'));
  const ligacao = (i) => `${window.location.origin}${i.endereco}`;

  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h3 className="flex items-center gap-2 font-semibold">
        {escolas ? <GraduationCap className="h-4 w-4" /> : <Download className="h-4 w-4" />}Descarregar o {nome}
      </h3>
      {escolas && (
        <p className="text-sm text-muted-foreground">
          A gestão escolar para qualquer escola: matrículas, propinas com multas e avisos, notas e pautas, faltas, horários,
          calendário, cartões de estudante e o portal dos encarregados. Não se liga ao site da livraria.
        </p>
      )}

      {lista === undefined && <p className="text-sm text-muted-foreground">A procurar os instaladores…</p>}

      {lista === null && (
        <p className="text-sm text-muted-foreground">
          Ainda não há instalador publicado no site. Gera-se no GitHub: <strong>Actions → KanGest Livraria → Run workflow</strong>,
          a partir do <code>main</code>, com a edição <strong>{edicao}</strong> e «Publicar o instalador no site».
        </p>
      )}

      {instalador && (
        <>
          {!instalador.certificado && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p>
                <strong>Versão de ensaio.</strong> Este instalador não leva a chave do produtor da AGT: as facturas saem com a
                chave de desenvolvimento e não valem para vender ao público. Serve para o ensaio (<code>docs/KANGEST-ENSAIO.md</code>).
              </p>
            </div>
          )}

          <p className="text-sm text-muted-foreground">
            Versão {instalador.versao}
            {instalador.data ? ` · ${data(instalador.data)}` : ''}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {lista.map((i) => (
              <div key={i.sistema} className={`min-w-0 space-y-2 rounded-lg border p-3 ${destaque(i) ? 'border-primary/60 bg-primary/5' : ''}`}>
                <div className="flex items-center gap-2 font-medium">
                  {i.sistema.startsWith('macos') ? <Apple className="h-4 w-4" /> : <Monitor className="h-4 w-4" />}
                  {i.rotulo}
                </div>
                <p className="text-xs text-muted-foreground">{i.detalhe}{i.tamanho ? ` · ${tamanhoLegivel(i.tamanho)}` : ''}</p>
                <div className="flex gap-1.5">
                  <Button asChild size="sm" variant={destaque(i) ? 'default' : 'outline'} className="min-w-0 flex-1">
                    <a href={i.endereco} download={i.ficheiro}><Download className="mr-1 h-4 w-4" />Descarregar</a>
                  </Button>
                  {escolas && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 px-2"
                      onClick={() => copiar(ligacao(i), 'Ligação copiada: mande-a à escola.')}
                      aria-label={`Copiar a ligação do instalador ${i.rotulo}, para mandar a uma escola`}
                      title="Copiar a ligação, para mandar a uma escola"
                    >
                      <Link2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <span className="shrink-0">SHA-256:</span>
                  <code className="min-w-0 flex-1 truncate rounded bg-muted px-1.5 py-0.5">{i.sha256}</code>
                  <Button size="sm" variant="ghost" className="h-6 px-1.5" onClick={() => copiar(i.sha256)} aria-label={`Copiar o SHA-256 do instalador ${i.rotulo}`}><Copy className="h-3 w-3" /></Button>
                </div>
                {i.assinado ? (
                  <p className="flex items-center gap-1 text-[11px] text-muted-foreground"><ShieldCheck className="h-3 w-3 text-emerald-600" />Assinado para as actualizações</p>
                ) : (
                  <p className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400"><AlertTriangle className="h-3 w-3" />Sem assinatura das actualizações</p>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            O programa só aceita versões novas assinadas com a chave das actualizações da edição.
          </p>

          {temMac && (
            <div className="space-y-1 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
              <p><strong className="text-foreground">No Mac:</strong> para saber qual escolher, abra o menu da maçã → <em>Acerca deste Mac</em>: «Chip Apple M…» é Apple Silicon; «Processador … Intel» é Intel.</p>
              <p>Abra o ficheiro .dmg e arraste o {nome} para <em>Aplicações</em>. Na primeira vez, abra-o com o botão direito → <em>Abrir</em> (o macOS pergunta, porque o programa não é da App Store).</p>
            </div>
          )}

          {escolas ? (
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              <li>Instale-o no computador da secretaria (com postos em rede, no que fica sempre ligado). Pode ficar ao lado do KanGest Livraria: tem a sua pasta de dados.</li>
              <li>No primeiro arranque: os dados da escola, os valores da propina e da matrícula e a senha do administrador.</li>
              <li>
                Em <em>Secretaria → Turmas e ano lectivo</em>, crie o ano lectivo e as turmas; depois matricule os alunos, ou importe-os de
                uma folha de Excel em <em>Sistema → Importar dados</em>.
              </li>
              <li>As versões novas chegam sozinhas, desta pasta do site (<em>Sistema → Sobre o KanGest → Actualizações</em>).</li>
            </ol>
          ) : (
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              <li>Instale-o no computador servidor da loja. Pode ficar ao lado do KanGest oficial: tem a sua pasta de dados.</li>
              <li>
                Para trazer os dados do KanGest oficial: no oficial, <em>Configurações → Sistema → Fazer cópia</em>; no KanGest Livraria,
                «Já tem uma cópia de segurança do KanGest?» no primeiro arranque.
              </li>
              <li>Crie o posto da loja aqui em baixo e escreva o código no KanGest Livraria, em <em>Livraria → Ligação ao site</em>.</li>
              <li>
                Para as versões novas chegarem sozinhas: <em>Sistema → Sobre o KanGest → Actualizações → Usar a origem oficial</em>.
              </li>
            </ol>
          )}
        </>
      )}
    </section>
  );
}
