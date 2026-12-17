# Instalar a Atena (ADD)

Requer Node.js 20 ou mais novo. Sem dependências de runtime. A distribuição é o `.tgz` anexado a cada [release no GitHub](https://github.com/guimariz/atena-driven-development/releases); não há publicação em registro npm.

## Instalar em um projeto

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
