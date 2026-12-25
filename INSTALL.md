# Instalar a Atena (ADD)

Requer Node.js 20 ou mais novo. Sem dependências de runtime. A distribuição é o `.tgz` anexado a cada [release no GitHub](https://github.com/guimariz/atena-driven-development/releases); não há publicação em registro npm.

## Instalar pelo link: rotina para assistentes de IA

Use quando o usuário passar o link do repositório e pedir para usar a Atena em um projeto. O pedido autoriza instalar ou atualizar a Atena **somente nesse projeto**. As permissões do seu cliente continuam valendo.

1. **Projeto.** Use a pasta aberta pelo usuário. Pergunte só se não der para saber qual é.
2. **Node.** Rode `node --version`. Se faltar ou for menor que 20, avise e peça para o usuário instalar; não instale por conta própria.
3. **Versão mais recente.** Leia `tag_name` em `https://api.github.com/repos/guimariz/atena-driven-development/releases/latest`. Não presuma a versão pela memória nem por este texto.
4. **Download.** Em uma pasta temporária nova, fora do projeto, baixe `atena-add-<versão>.tgz` e `SHA256SUMS.txt` de `https://github.com/guimariz/atena-driven-development/releases/download/<tag>/`.
5. **Hash.** Confira o SHA-256 do `.tgz` com o do `SHA256SUMS.txt`. Se for diferente, pare e avise.
6. **Extração.** `tar -xzf atena-add-<versão>.tgz`. No Windows, use o `tar` do sistema pelo PowerShell; o do Git Bash falha com caminhos `D:`. O conteúdo fica em `package/`.
7. **Situação do projeto.** Rode `node <temp>/package/bin/atena-add.cjs status <projeto> --json` e leia `installedVersion`:
   - `null`: use `install`;
   - versão menor que a baixada: use `update`;
   - mesma versão: já está atualizada. Se `claudeBridge` for `missing`, use `install` para criar a ponte.
8. **Prévia e aplicação.** Rode o comando escolhido sem `--apply`, resuma para o usuário o que será escrito e rode de novo com `--apply`. Em erro de conflito, pare e explique; não force nem apague arquivos.
9. **Conferência.** Rode `status` e `doctor`. A integridade deve ser `verified`.
10. **Limpeza.** Apague a pasta temporária que você criou.
11. **Uso.** Leia o `AGENTS.md` do projeto e os arquivos que ele aponta, e siga como Atena nesta conversa. Diga a versão instalada, o que ficou ativo e o que continua desligado.

Sem acesso à API ou ao download, use `git clone --depth 1 --branch <tag>` em uma pasta temporária e a CLI em `packages/atena-portable/bin/atena-add.cjs`. Sem nenhuma das fontes, diga que não foi possível confirmar a versão mais recente.

### O que fica ativo

| Recurso | Estado |
| --- | --- |
| Método ADD, planos por conversa e gates de aprovação | ativo |
| Oito agentes nativos | ativos, consultados conforme a necessidade |
| Dra. Bandeira e Dr. Drauzio | ativos só quando chamados pelo nome |
| Skills e briefs de jogos | incluídos, usados quando o projeto pede |
| Limpeza no fechamento do plano (`cleanup open` e `close`) | ativa; exclui de vez só o `scratch` do próprio plano |
| Busca local (`index` e `search`) | índice criado na instalação |
| Relatório de conhecimento | ativo e local |
| Envio do relatório pela rede | **desligado**; exige `knowledge_report.send: true` e confirmação a cada envio |
| Engines procedurais | **não instaladas**; ver [PROCEDURAL.md](packages/atena-portable/PROCEDURAL.md) |

### Claude Code

O Claude Code lê `CLAUDE.md`, não `AGENTS.md`. A instalação cria um `CLAUDE.md` que importa o `AGENTS.md`, ou acrescenta um bloco gerenciado ao que já existe, sem mudar o resto. Se o seu `CLAUDE.md` já importa `@AGENTS.md` ou é um link simbólico, nada é alterado.

## Instalar em um projeto manualmente

1. Baixe o `atena-add-<versão>.tgz` e o `SHA256SUMS.txt` do release escolhido e confira o hash.
2. Extraia o `.tgz` em uma pasta sua. O conteúdo fica em `package/`.
3. Veja a prévia. Ela não escreve nada:

```powershell
node C:\atena\package\bin\atena-add.cjs install C:\meu-projeto
```

4. Se o escopo estiver certo, aplique:

```powershell
node C:\atena\package\bin\atena-add.cjs install C:\meu-projeto --apply
```

5. Confira:

```powershell
node C:\atena\package\bin\atena-add.cjs status C:\meu-projeto
```

## Atualizar um projeto

Com o pacote novo extraído, `update <projeto> --source <pasta package>` mostra a prévia e `--apply` aplica. Regras locais, canon, conhecimento e estado dos chats são preservados. O procedimento completo está em [UPDATING.md](UPDATING.md).

## O que mais a CLI faz

`help` lista os comandos. Os mais usados: `agents`, `doctor`, `index` e `search` ([RETRIEVAL.md](RETRIEVAL.md)), `report`. `repair` e `recover` mostram prévia antes de escrever.

A instalação copia instruções e arquivos. Ela não configura o cliente de IA nem garante que um modelo vá seguir as instruções. Veja [NATIVE-AGENTS.md](NATIVE-AGENTS.md) para os agentes incluídos.

O pacote 0.2.0 e seu procedimento foram aposentados; o histórico está no Git até a tag `v1.0.1`.
