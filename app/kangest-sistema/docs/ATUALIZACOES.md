# Publicar actualizações do KanGest

O KanGest verifica actualizações em **Sistema → Sobre o KanGest → Actualizações**. A origem é um endereço (`https://…`)
ou uma pasta partilhada na rede (`\\SERVIDOR\KanGest`). **Vazia, usa-se a origem oficial da edição,
`https://livrariaadventista.ao/kangest/actualizacoes`.** Cada posto actualiza-se a si próprio.

## O que o programa faz sozinho, e o que fica à mão

- **Procura as versões novas sozinho** (`services/atualizacao.rs`, `iniciar`): no computador que guarda a base (o
  servidor da loja ou o computador único), um minuto depois de abrir (sempre) e depois de hora a hora. Sem Internet,
  tenta na volta seguinte. Desliga-se no mesmo cartão («Procurar sozinho as versões novas»); o «Verificar atualização»
  fica sempre. Os postos em rede procuram à mão.
- **Descarrega e confere sozinho a versão nova** (o SHA-256 e a assinatura), para ficar pronta a instalar.
- **Avisa no topo do programa** (`components/AvisoActualizacao.tsx`, desde 30/11): uma faixa por cima de todos os
  ecrãs, «Há uma versão nova do KanGest», com **«Actualizar agora»**, e o botão «Actualizar» na barra de cima.
  «Mais tarde» esconde a faixa durante 4 horas; o botão da barra fica. Também há uma notificação do sistema, uma vez
  por versão.
- **Instala-se sozinha (desde a 1.4.13)** quando não pára ninguém (`altura_de_instalar`; pedido do dono a 1/12):
  - **ao abrir o KanGest**, antes de alguém entrar (a versão que se descarregou na véspera instala-se de manhã);
  - **quando ninguém o usa há 10 minutos** (sem sessão, ou com ela bloqueada);
  - **de madrugada, das 2h às 5h**, mesmo com uma sessão aberta: quem a tinha retoma com o PIN, e a venda a meio fica
    guardada no posto;
  - **num computador de que outros dependem** (os postos em rede, o acesso pela Internet), só de madrugada.

  São os mesmos passos do clique (abaixo), com um aviso «O KanGest está a actualizar-se» no ecrã e uma notificação, e
  fica na auditoria como «Actualização automática». Uma instalação que não pegou (o KanGest voltou a abrir na versão
  antiga) não se repete antes de 6 horas, e ao fim de 3 tentativas fica só o botão. Só no Windows e no Mac, e só no
  computador que guarda a base. Desliga-se em Sobre o KanGest («Instalar sozinho a versão nova quando ninguém estiver a
  usar o KanGest»). **Uma versão anterior à 1.4.13 não se instala sozinha:** a passagem para a 1.4.13 é o último clique
  em «Actualizar agora».
- **Instalar com um clique** de quem tem a permissão «Actualizações» (`atualizacao.agora`), a qualquer altura. O
  clique:
  1. confere outra vez o pacote e faz a cópia de antes;
  2. fecha o KanGest e instala;
  3. volta a abri-lo na versão nova, cerca de um minuto depois.
  - **No Windows**, o instalador corre sem perguntas (`/P`, só a barra) e volta a abrir o programa (`/R`). É por
    utilizador, por isso não pede a senha de administrador.
  - **No Mac**, um ajudante espera que o KanGest feche, monta o `.dmg` sem o mostrar e troca a aplicação. Se não puder
    escrever na pasta da aplicação, deixa a antiga no lugar, volta a abri-la e abre o `.dmg`, como na instalação à mão
    (na instalação sozinha, o `.dmg` não se abre: fica a faixa com o botão).
  - **Os outros computadores da loja**, ligados a este, ficam sem ligação até o KanGest voltar a abrir.
  - **Fica na auditoria** (`ACTUALIZAR_PROGRAMA`), com a versão de antes, a nova e a cópia.
  - **A partir da versão que traz o botão.** Até lá, instala-se como antes, em Sobre o KanGest.
- **A cópia de antes da actualização** (`copias/kangest-antes-de-<versão>.db`) faz-se ao descarregar e outra vez ao
  instalar (com o que se vendeu entretanto), verificada como as automáticas (`PRAGMA integrity_check` e a marca
  `.verificada`). Sem ela, o instalador não abre. A rotação das cópias automáticas não lhe toca: guardam-se as das
  últimas 5 actualizações ([COPIAS.md](COPIAS.md)).
- **Depois de instalada**, o primeiro arranque da versão nova nota a mudança de versão e verifica a base em segundo
  plano (o ficheiro, as ligações entre tabelas, a cadeia da AGT, a auditoria, o stock e o caixa). Só avisa: com
  problemas graves, oferece restaurar à mão a cópia de antes ([BASE-DE-DADOS.md](BASE-DE-DADOS.md#verificações)).
- **Os ajustes de dados** que a versão nova traga correm uma vez no arranque, ficam registados e aparecem em Sobre o
  KanGest ([BASE-DE-DADOS.md](BASE-DE-DADOS.md#ajustes-de-dados)).

## 1. Gerar os instaladores

```bash
npm run tauri build      # Windows: …/bundle/nsis/KanGest_0.2.0_x64-setup.exe · macOS: …/bundle/dmg/KanGest_0.2.0_aarch64.dmg
```

## 2. (Recomendado) Assinar os pacotes

Gere uma vez o par de chaves e guarde a chave privada fora do repositório:

```bash
npx tauri signer generate -w ~/.kigest/actualizacoes.key
npx tauri signer sign -f ~/.kigest/actualizacoes.key KanGest_0.2.0_x64-setup.exe   # cria KanGest_0.2.0_x64-setup.exe.sig
```

Na compilação oficial, a **chave pública vem dentro do programa** (variável `KANGEST_CHAVE_ACTUALIZACOES` do repositório,
ver [CERTIFICACAO-AGT.md](CERTIFICACAO-AGT.md)): a assinatura passa a ser obrigatória e a chave não se pode trocar no
ecrã, por isso uma origem adulterada não consegue instalar nada. Nas compilações de desenvolvimento, pode-se colar a
chave pública em cada instalação (campo «Chave pública de assinatura»).

O SHA-256 conferido no descarregamento fica ao lado do pacote e volta a conferir-se antes de abrir o instalador: um
ficheiro trocado entretanto não se instala.

## 3. Manifesto `kangest-atualizacao.json`

**Na edição, o manifesto é gerado pelo GitHub Actions** (`.github/workflows/kangest-livraria.yml` na raiz do
repositório da livraria, «publicar no site», só a partir do `main`): assina o instalador com a chave das actualizações
da edição, escreve `kangest-atualizacao.json` com as notas de `docs/versoes/v<versão>.md`, guarda tudo numa Release
`kangest-livraria-v…` e publica o site outra vez. O deploy do site copia o instalador e o manifesto para
**`https://livrariaadventista.ao/kangest/actualizacoes/`**, que é a origem oficial (`ORIGEM_OFICIAL`): já vem no
programa, não é preciso escrevê-la. As origens do KanGest oficial (as releases do GitHub dele e o
`kangest.pages.dev`), se vierem numa configuração antiga, lêem-se como a da edição: as versões do oficial nunca se
instalam por cima da edição.

Para uma pasta partilhada, copie para lá os instaladores com os `.sig` e gere o manifesto com
`python3 scripts/manifesto-atualizacao.py <pasta> <versão> [docs/versoes/v<versão>.md]`, ou escreva-o à mão,
na mesma pasta (ou endereço) dos instaladores:

```json
{
  "versao": "0.2.0",
  "data": "2026-12-01",
  "notas": "Facturação electrónica da AGT; correcções nos relatórios.",
  "pacotes": {
    "windows-x86_64": { "ficheiro": "KanGest_0.2.0_x64-setup.exe", "sha256": "…", "assinatura": "<conteúdo do .sig>" },
    "macos-aarch64":  { "ficheiro": "KanGest_0.2.0_aarch64.dmg",  "sha256": "…", "assinatura": "<conteúdo do .sig>" },
    "macos-x86_64":   { "ficheiro": "KanGest_0.2.0_x64.dmg",      "sha256": "…", "assinatura": "<conteúdo do .sig>" }
  }
}
```

O SHA-256 obtém-se com `shasum -a 256 <ficheiro>` (macOS) ou `certutil -hashfile <ficheiro> SHA256` (Windows). O pacote é sempre conferido pelo SHA-256; a assinatura é obrigatória quando a instalação tem chave pública configurada.

## 4. O ecrã sem instalador (1.4.12)

Pedido do dono a 1/12: «actualizar sem precisar de instalar uma nova versão sempre que precisar».

O KanGest tem duas partes:
- **o nativo**, em Rust: a base, as regras, a impressão, a AGT e as cópias;
- **o ecrã**, a interface em HTML e JavaScript.

Uma correcção só do ecrã chega num pacote assinado (`.kgi`), sem instalador. Mudar o nativo continua a precisar de
um instalador.

**Publicar** (Actions → KanGest Livraria → Run workflow, no main):
1. Marque «Publicar só o ecrã» e escreva, se quiser, o que muda.
2. O trabalho «Publicar só o ecrã» faz o seguinte:
   - compila o ecrã (`npm run build`) e confere o CSS e os segredos;
   - **recusa se o código nativo** (`src-tauri`) **mudou** desde a versão publicada (a chave `nativo` do
     manifesto). O ecrã novo pediria comandos que esse programa não tem, por isso nesse caso publica-se um
     instalador;
   - faz o pacote (`scripts/pacote-interface.mjs`) e assina-o com a chave das actualizações;
   - junta-o à Release da versão publicada, com o manifesto a apontar para ele (`interface`);
   - publica o site outra vez.

**No KanGest:**
- **Automático:**
  - a procura de versões (ao abrir e de hora a hora) descarrega e confere o pacote;
  - aplica-o ao abrir o KanGest da próxima vez;
  - no topo aparece «Há melhorias no ecrã do KanGest», com «Aplicar agora». A janela recarrega num segundo, sem
    reiniciar nem instalar.
- **Manual,** em Sobre o KanGest → O ecrã:
  - ver qual está em uso;
  - «Procurar melhorias do ecrã»;
  - «Aplicar agora»;
  - «Voltar ao ecrã da instalação».
- **A auditoria:** aplicar e voltar atrás ficam registados (`ACTUALIZAR_ECRA`).

**A segurança:**
- **A assinatura:** é a mesma chave minisign dos instaladores. Confere-se ao descarregar e outra vez em cada
  arranque, antes de se usar.
- **Sem a chave embutida** (uma compilação de desenvolvimento), nenhum pacote serve.
- **A chave do nativo:** um pacote de outro código nativo é ignorado (`interface::NATIVO`). É o SHA-256 do
  `Cargo.toml`, do `Cargo.lock`, do `tauri.conf.json`, do `build.rs` e das pastas `src`, `migrations` e
  `capabilities`, com as quebras de linha normalizadas. O `build.rs` e o script calculam-na da mesma maneira, e o
  teste `a_chave_do_nativo_e_a_do_script` confere-o.
- **Os ficheiros que faltam ao pacote** vêm do pacote anterior e depois do ecrã embutido.
- **Um pacote estragado** deixa o ecrã embutido.

**Formato do `.kgi`:** JSON em gzip, com `{ formato: 1, versao, numero, nativo, criado_em, notas, ficheiros }`. O
`numero` é o da corrida do Actions: um pacote só substitui outro mais antigo.

**No manifesto:**

```json
"nativo": "5ca35344…",
"interface": { "versao": "1.4.12+e271", "numero": 271, "nativo": "5ca35344…", "ficheiro": "kangest-interface-271.kgi",
               "sha256": "…", "tamanho": 1834567, "assinatura": "…", "notas": "…" }
```

O deploy do site copia `kangest-interface-*` com o resto da Release.
