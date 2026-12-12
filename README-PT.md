![PF2ECharSheet](docs/banner.jpg)

> **[Read in English](README.md)**

# Pathfinder Character Manager 2eR

Gerenciador de personagens desktop e web para **Pathfinder 2e Remaster**, desenvolvido com React, TypeScript, Electron e SQLite.

## Principais Recursos

- **Criador de Personagens (ABC)**: assistente passo a passo para Ancestralidade, Antecedente, Classe, 4 Aumentos Livres e Perícias Treinadas Iniciais (com cálculo automático de perícias fixas e compensação por sobreposição).
- **Ficha e Progressão de Nível (1–20)**:
  - **Combate**: controle de PV na sessão, condições, escudo/CA e ataques corpo a corpo e à distância (*Strikes*).
  - **Perícias**: 16 perícias padrão + perícias de **Lore (Conhecimento)** específicas com graduação T/E/M/L.
  - **Talentos**: espaços de Ancestralidade, Classe, Gerais, Perícia e Arquétipo Livre opcional, com verificação de pré-requisitos e filtros para Arquétipo/Multiclasse/Dedicação.
  - **Magias**: Ataque Mágico, CD de Magia, Espaços de Magia (1–10), vínculo com Grimório e *Signature Spells*.
  - **Inventário e Volume (Bulk)**: catálogo de equipamentos, moedas, armadura/escudo equipados e cálculo de Bulk (`5 + FOR` sobrecarregado / `10 + FOR` máximo).
  - **Companions**: companheiros animais, familiares, eidolons e construtos.
  - **Progressão de Nível**: planejador 1–20 com boosts parciais (`>= +4`), teto de proficiência por nível (`3+/7+/15+`) e modo configurável de PV (padrão PF2e, média arredondada para cima ou rolagem por nível).
- **Grimório e Compêndios**: busca em Magias, Talentos e Equipamentos, além de construtor de Grimório com impressão em cartas estilo tarô e exportação JSON.
- **Exportação e Importação**: exporte personagens para PDF preenchível de Pathfinder 2e (com portrait embutido) ou `.pf2char.json`, e importe arquivos `.json`.
- **Interface Bilíngue**: alternância entre Português (`pt-BR`) e Inglês, com temas Marinho, Claro e Escuro.

## Instalação para Desenvolvimento

É necessário **Node.js 22.13+** com `node:sqlite` disponível.

```sh
npm install
npm run dev
```

A instalação cria `pf2e.db` com o esquema necessário quando o arquivo ainda não existe. O comando é idempotente e não apaga personagens, grimórios ou compêndios existentes. Para inicializar manualmente:

```sh
npm run db:init
```

Os dados são locais e não são enviados ao Git:

- `pf2e.db`: catálogo distribuído, aberto somente para leitura pela aplicação.
- `user.db`: personagens, grimórios, preferências, homebrew, personalizações e exclusões do catálogo.
- Retratos pessoais e plugins continuam em pastas separadas.

Web e Electron usam o mesmo backend. Em desenvolvimento, `user.db` fica ao lado de
`pf2e.db`; no Electron instalado, ambos ficam no diretório `userData`. O Vite aceita
`SQLITE_DB_PATH` e `USER_DB_PATH` para selecionar os bancos. Para backup, feche a
aplicação e copie `user.db` e as pastas de retratos/plugins. Enquanto houver conexões
abertas, SQLite pode manter gravações em `user.db-wal`; não copie apenas o `.db` nesse estado.

Para criar um banco novo apenas com a estrutura do usuário, execute:

```sh
npm run db:init-user -- --output /tmp/pf2e-empty-user.db
```

O script cria tabelas e índices vazios, sem importar ou migrar dados. Sem `--output`,
usa `USER_DB_PATH` ou `user.db` na raiz do projeto. Arquivos existentes são preservados.

### Homebrew e personalizações

A seção **Ancestralidades e antecedentes** permite criar e editar ancestralidades,
heranças e antecedentes. Os editores existentes de itens, talentos, magias e criaturas
usam a mesma camada de personalização. Homebrew recebe ID próprio; uma edição de
conteúdo distribuído mantém seu ID e tem prioridade sobre o catálogo. Exclusões são
registradas no banco do usuário e não reaparecem após atualizar o catálogo.
Personagens existentes mantêm as versões dos dados já salvas na ficha.

### Migração

A primeira abertura migra personagens, grimórios, fontes e conteúdo com IDs
personalizados do catálogo antigo. Bancos de usuário da versão anterior recebem um
backup `user.db.pre-overlay.bak`. Personagens/grimórios salvos pelo antigo backend web
são reconciliados pela data de atualização. Os dados de origem permanecem intactos.

Ao substituir o catálogo, a aplicação preserva `pf2e.db.pre-user-overlay.bak` com a
primeira cópia legada e `pf2e.db.bak` com a cópia anterior. **TODO: edições antigas em
IDs oficiais não podem ser identificadas automaticamente sem a revisão original do
catálogo.** Essas edições permanecem no catálogo legado/backup; a garantia automática
de preservação de versões personalizadas vale para alterações feitas pela nova camada.

As preferências existentes em `preferences.json` são importadas sem substituir valores
já presentes em `user.db`. O arquivo antigo é preservado. Valores do `localStorage` da
origem atual são migrados ao serem utilizados; outras portas antigas não são recuperadas
automaticamente. No navegador, uma cópia local permite reenviar gravações pendentes;
o banco do usuário é a fonte principal das preferências.

## Dados dos Compêndios

Em um banco novo, `npm install` também tenta baixar o repositório [Foundry PF2e](https://github.com/foundryvtt/pf2e) na revisão `52dfeee703b887237f5e454747bcae45b136f9af` e importar seus arquivos JSON. Se o download falhar, o banco vazio é preservado com instruções para repetir a operação. Um banco já populado não é sobrescrito automaticamente.

Para importar ou atualizar manualmente:

```sh
npm run db:import-foundry
```

Para usar um checkout local do Foundry sem baixar novamente:

```sh
npm run db:import-foundry -- --source=/caminho/para/pf2e
```

Também é possível definir `FOUNDRY_SOURCE_DIR`, `--db=/caminho/para/banco.db` ou `SQLITE_DB_PATH`. A importação atualiza os dados de compêndio por ID e preserva personagens e grimórios.

O importador cobre ancestralidades, heranças, antecedentes, classes, talentos, magias, equipamentos, ações, condições e divindades. Os dados do Foundry possuem termos próprios de licença e atribuição; consulte a documentação da fonte antes de redistribuí-los.

## Geração de Binários Desktop

```sh
npm run build       # Verificação TypeScript + bundle Vite de produção
npm run dist:all    # Prepara banco limpo + gera pacotes Electron (macOS, Windows, Linux)
```

## Apoio e Doações

Se este projeto ajuda a sua mesa de Pathfinder 2e, considere apoiar o desenvolvimento:

- **Pix**: `caquintella@gmail.com` (sugestão: R$ 10)
- **PayPal**: `caquintella@gmail.com` (sugestão: US$ 2)

### Plugin instalável portraitdb

Em **Configurações → Plugin portraitdb**, escolha **Instalar ou atualizar pacote (.zip)**.
A instalação ativa a biblioteca, acessível por **portraitdb — Galeria** na navegação.

O ZIP deve conter, diretamente na raiz:

- `manifest.json`: `{"id":"portraitdb","formatVersion":1,"version":"1.0.0"}`.
- `portraits.json`: lista de objetos com `path` (relativo, começando por `portraits/`), `species`, `sex` e `className`.
- `LICENSE`: licença de distribuição das imagens.
- `portraits/`: imagens PNG, JPEG ou WebP referenciadas no catálogo.

O formato de pacote suportado é `formatVersion: 1`. O instalador aceita ZIPs de até 512 MB,
no máximo 1 GB descompactado e 20 MB por arquivo. Não são permitidos scripts, links simbólicos
ou caminhos que saiam do pacote. A instalação só é ativada depois da validação e extração.

Na aplicação Electron, o pacote fica em `userData/plugins/portraitdb`; os retratos pessoais
ficam em `userData/personal-portraits`. No servidor Vite, ambos ficam em `.local-data/`.
Atualizações preservam os retratos pessoais e mantêm a versão anterior em uma pasta
`portraitdb-backup-*`. Pacotes usam URLs próprias, sem depender de `public/portraits`.

Para gerar um ZIP, use Node e Python 3:

```sh
node scripts/package-portraitdb.cjs --help
node scripts/package-portraitdb.cjs ../portraitdb 1.0.0 /caminho/LICENSE /tmp/portraitdb-1.0.0.zip
```

O comando aceita o catálogo JSON ou o antigo `builtInPortraits.ts`, exclui os retratos
pessoais e não sobrescreve um ZIP existente. Forneça a licença efetiva das imagens;
o repositório portraitdb legado não traz esse arquivo automaticamente.
