# Publicar uma versão da Atena

O repositório local é autoritativo; o GitHub é o canal de distribuição. Uma release não atualiza máquinas, projetos ou chats por si só. Existe **um pacote mantido**: `packages/atena-portable`.

## Preparar a candidata

Em uma branch, a partir da `main`:

1. Subir a versão em `packages/atena-portable/package.json`, `DISTRIBUTION.json` e nos documentos que a citam.
2. Construir em um destino novo: `node tools/build-atena-portable.cjs release-staging/add-<versão>-r1/package`.
3. Levar para `packages/atena-portable/` o `payload/` e o `build-manifest.json` gerados, e conferir que todos os arquivos do build são idênticos às fontes, byte a byte.
4. Empacotar: `npm.cmd pack ./release-staging/add-<versão>-r1/package --offline --ignore-scripts --pack-destination ./release-staging/add-<versão>-r1`.
5. Testar o arquivo empacotado: `node tools/test-atena-native-package.cjs <tgz> <relatório-novo.json>`. No Windows, com o `tar` do System32 antes do `tar` do Git no PATH.
6. Rodar as demais suítes `tools/test-*.cjs`. `test-distribution.cjs` exige `--work` em uma pasta nova. `test-atena-portable.cjs --part i/n` divide a suíte para rodar em paralelo. As suítes apagam as próprias pastas em `tmp/`; use `ATENA_KEEP_TMP=1` para mantê-las.
7. Testar o upgrade da versão anterior para a nova em um projeto descartável.
8. Escrever `RELEASE-NOTES.md`, tirar caminhos locais do relatório e gerar `SHA256SUMS.txt` por último.

Uma candidata selada não é editada: correção gera `r2`.

## Publicar

Antes de push, tag ou release, obter aprovação explícita do commit, da tag e dos anexos.

1. Commit só com os arquivos da versão, escolhidos por nome. Conferir diff e procurar segredos e dados pessoais.
2. Push da branch e avanço da `main` por fast-forward, sem force.
3. Tag anotada `v<versão>` nesse commit. Tags publicadas não se movem.
4. `gh release create` com o `.tgz`, `SHA256SUMS.txt`, o relatório e as notas.
5. Conferir no remoto: SHA da `main` e da tag, e digest de cada anexo contra o arquivo local.

## Testes em um clone limpo

As suítes passam em um clone novo. Upgrades a partir de pacotes antigos usam fixtures locais em `release-staging/_archive/`, fora do Git, e são reportados como `Skipped` quando elas faltam. A suíte do perfil Marizverso é do mantenedor e se declara `skipped` sem o perfil.
