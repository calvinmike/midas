# Midas

App pessoal de finanças, offline, para usar no iPhone. Roda no navegador, sem instalar nada e sem conta. Os dados ficam só no celular (localStorage).

Nada foi publicado. Os arquivos estão prontos para subir no GitHub Pages quando você quiser.

## Publicar no GitHub Pages

1. Crie uma conta em github.com.
2. Clique em "New repository". Escolha nome, marque **Public** e crie.
3. Clique em "Add file" > "Upload files". Envie só estes itens, mantendo a estrutura: `index.html`, `manifest.webmanifest`, `sw.js`, `README.md` e as pastas `css/`, `js/`, `icons/`, `tests/`, `tools/`. Clique em "Commit changes".
   - **Não envie** as pastas `.orquestra/` e `.claude/`: o repositório é público e elas têm anotações pessoais e arquivos de teste. O app não precisa delas.
4. Vá em Settings > Pages. Em "Build and deployment", escolha "Deploy from a branch", branch `main`, pasta `/ (root)`. Salve.
5. Aguarde alguns minutos. A URL aparece no topo da página Pages.

## Adicionar à Tela de Início (iPhone)

1. Abra a URL no Safari.
2. Toque em Compartilhar > Adicionar à Tela de Início.

## Dados e backup

- Os dados ficam só neste celular. Use **Ajustes > Fazer backup** com frequência e guarde o JSON em Arquivos ou iCloud.
- Para restaurar, use **Ajustes > Restaurar** e escolha o JSON.
- Em **Investimentos**, "Importar investimentos" lê um JSON privado e altera só os investimentos.
- Esse JSON nunca deve ir para o repositório.

## Atualizar o app

Ao alterar os arquivos, aumente a versão do cache em `sw.js` (troque `financas-v6` por `financas-v7`, etc.). Sem isso, o celular pode continuar usando a versão antiga.

## Teste de regras de dinheiro

Na pasta do projeto, rode:

```
node tests/money.test.js
node tests/sw.test.js
```

Os dois imprimem `OK` quando tudo passa.
