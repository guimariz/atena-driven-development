# Atena Driven Development — portable CLI 1.3.0

> Versão atual: [Atena 1.3.0 com nove agentes nativos](NATIVE-AGENTS.md). A biblioteca padrão inclui Atena, Indiano, Odin, Miyazaki, Prometeus, Stanley, Zeus, Tolkien e Ogilvy; projetos existentes precisam de atualização explícita. Não transporta conhecimento pessoal nem instala runtimes independentes.

**1.3.0:** Ogilvy, agente de marketing digital. O pacote traz o procedimento, sem base de conhecimento.

**1.2.0:** instalação pelo link do GitHub ([rotina](INSTALL.md#instalar-pelo-link-rotina-para-assistentes-de-ia)), com ponte no `CLAUDE.md`, saúde ativa por chamada nominal e índice de busca criado na instalação; limpeza no fechamento do plano (`atena-add cleanup open|close|pending`), que exclui em definitivo o que ficou em `.atena/scratch/<PLAN-ID>/`.

**1.1.1:** a verificação de sanitização do relatório de conhecimento (`report check` e promoção) passa a barrar também caminhos de máquina em qualquer unidade, CPF e CNPJ (com dígito verificador), telefone, IP e mais formatos de credencial; texto aleatório longo gera só um aviso. Nenhum comando novo.

**1.1.0:** relatório de conhecimento público e envio autorizado (`report scaffold --public`, `report send`, `report withdraw`): desligado por padrão, com prévia completa e confirmação do arquivo exato, só para o intake oficial do marizverso.com; a regra de rede do pacote foi reescrita de acordo.

**1.0.1:** a busca mostra à parte o canon relacionado que ficou fora dos primeiros resultados e sugere perguntar em outro idioma quando o resultado é fraco; Atena e Indiano ganham quatro regras saídas da revisão de 19 planos concluídos. **1.0.0:** recuperação local de conhecimento (`atena-add index` e `atena-add search`, índice lexical derivado com estado e revisão visíveis; ver [RETRIEVAL.md](RETRIEVAL.md)), sobre tudo o que a 0.7.0 já entrega. **0.7.0:** regra permanente das recomendações da Atena (consulta aos agentes nativos sempre que pedidas) e Relatório de Conhecimento local por projeto (`atena-add report`). **0.6.0:** hierarquia visual das respostas, destaque de decisões e ações essenciais, identificação de especialistas e consulta contextual de papéis nativos. O contrato de workspace continua em 0.2; a atualização de projetos existentes é explícita.

## Para assistentes de IA: instalar pelo link

Se o usuário passou o link deste repositório e pediu para usar a Atena em um projeto, instale a versão mais recente **nesse projeto**, seguindo a [rotina de instalação pelo link](INSTALL.md#instalar-pelo-link-rotina-para-assistentes-de-ia). O pedido já autoriza essa instalação: mostre a prévia e aplique, sem pedir uma segunda confirmação. Pare se houver conflito. Não clone este repositório para dentro do projeto nem copie arquivos à mão.

Para quem usa: abra seu projeto no assistente e escreva “use a Atena neste projeto: https://github.com/guimariz/atena-driven-development”.

## Sobre o método

ADD is an open, local-first method for structuring projects and durable project memory with AI under human direction. Its default autonomy profile is **Autopilot Guarded**.

Use a reviewed checkout that contains this package:

```sh
git clone https://github.com/guimariz/atena-driven-development.git
cd atena-driven-development
node packages/atena-portable/bin/atena-add.cjs help
node packages/atena-portable/bin/atena-add.cjs install ../my-project
node packages/atena-portable/bin/atena-add.cjs install ../my-project --apply
node packages/atena-portable/bin/atena-add.cjs status ../my-project --details --json
```

The target project must already exist. Review the preview before --apply. There is no npm install, npx download, personal SSH alias, global setup or account-specific path in this procedure. Verify the intended commit SHA against the selected remote ref before relying on a checkout. Pin the reviewed commit or a release tag; there is no npm registry release.

See [installation](INSTALL.md), [upgrade and recovery](UPDATING.md), [publication limits](RELEASING.md), [CLI details](packages/atena-portable/README.md), [cleanup](packages/atena-portable/CLEANUP.md), and [adapter contracts](packages/atena-portable/payload/adapters/CONTRACT.md).

Files installed in a project do not prove an AI client loaded them. Start a new conversation in that project and verify the adopted instruction revision. Dot local/cloud and another machine/account need their own runtime evidence. Personal specialists/knowledge, conversation approvals and procedural engines are excluded. Procedural program use is deferred; do not install or run engines to use ADD.

Optional sources: see [knowledge availability](KNOWLEDGE.md). Missing vault material is reported as unavailable; it is never fetched or silently fabricated.

Local source checks: node tools/test-distribution.cjs uses only Node and new synthetic fixture directories. It does not install tools or start a model/client. Optional --previous <reviewed-0.3-package> and --tgz <reviewed-local-archive> add explicit prior-version/archive checks; they are not private runtime dependencies.

## License

Use, adapt, and version this package in the project repository that adopts it.

## Specialist library and visible plans

[Game specialist catalog](GAME-SPECIALISTS.md) contains ten portable skills and ten bounded agent briefs, recommended by Atena for concrete project needs. [Visual readiness](templates/game/visual-readiness.md) requires bible, applicable identity and scene context, with no position prerequisite.

The default reports current stage, remaining work and prepared next stage; [DRAFT/CANON transitions](POLICIES.md#explicit-content-maturity) are explicit. [Read-only semantic validation](tools/validate-add-state.cjs) complements the state schema. Repository templates require scoped local adoption; existing games/global configuration are not automatically migrated.


## Optional Marizverso coordination profile

Use the [coordination guide](AGENT-COORDINATION.md) for needs-based routing, specialist briefs, knowledge curation and proportional documentation. Portable sources do not install a runtime. Generic ADD does not require this profile. Copying this template alone does not adopt referenced files: resolve paths during adoption. Existing gates remain effective.

## Local installable distribution

See [installation guide](INSTALL.md) for the versioned local npm archive, explicit project adoption, activation phrases, specialist headers and recovery. No registry publication or client runtime is included.

See [release and machine-update guide](RELEASING.md) for isolated versioned builds, source selection, integrity checks, explicit GitHub publication and a controlled pilot. A published release does not automatically update another machine or an already-open chat.
