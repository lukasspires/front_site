# Garimpo do Chef — blog de curadoria

Um blog editorial responsivo com guias originais, categorias e coleções de produtos. O painel local preserva o cadastro de itens; o site público oferece contexto e critérios antes dos links comerciais.

---

## 🚀 Sugestão de Nome
- **Garimpo do Chef** *(Ideal para utilidades, cozinha, casa e tecnologia)*
- Outras opções: *Achados do Dia*, *Vitrine Premiada*, *Flash Ofertas Amazon*

---

## 🛠️ Como Executar o Projeto

### Pré-requisitos
Certifique-se de ter o [Node.js](https://nodejs.org/) instalado em sua máquina.

### 1. Instalar as Dependências
Abra o terminal na pasta do projeto (`/home/oliveiralu/estudos/front_site`) e execute:
```bash
npm install
```

### 2. Iniciar o Servidor Local
```bash
npm start
```
O servidor será iniciado em: **`http://localhost:3000`**

---

## 📖 Fluxo de Uso

### 1. Cadastrar produtos localmente

1. Abra o painel em `http://localhost:3000/admin.html`.
2. Mantenha o servidor local ativo durante o cadastro.
3. Cole o seu link de afiliado da Amazon (ex: `https://amzn.to/3xxx` ou link de produto direto).
4. Clique em **"Cadastrar Oferta"**.
5. O sistema buscará automaticamente a imagem, preço e desconto, exibindo a oferta na página principal.

### 2. Gerar o site estático para publicar

Quando terminar os cadastros, execute:

```bash
npm run build
```

Isso gera a pasta **`dist/`** com a vitrine pronta para hospedagem estática.

### 3. Publicar a pasta `dist/`

Você pode enviar o conteúdo de `dist/` para serviços como:

- GitHub Pages
- Vercel
- Netlify
- cPanel

## 📦 Resultado da Exportação

- `dist/index.html`: vitrine pública estática
- `dist/curadoria.html`: ferramenta demonstrativa de curadoria editorial
- `dist/artigos/`, `dist/sobre.html` e `dist/divulgacao.html`: conteúdo editorial
- `dist/data/deals.json`: dados exportados das ofertas
- O painel `admin.html` permanece apenas no ambiente local com Node.js ligado

## Fontes de produtos e dados

O projeto aceita somente dados obtidos por credenciais, feeds, APIs, painéis e relatórios autorizados. Nunca use scraping não autorizado nem grave segredos no HTML, JavaScript público, repositório ou `localStorage`.

- **Shopee Affiliate Open API — preparada, condicionada a credenciais:** o adaptador assina o payload GraphQL oficial com SHA256 e normaliza itens para uma fila de revisão. Nenhuma chamada acontece durante o build e nenhum item é publicado automaticamente.
- **Awin Product Feeds / Publisher API — condicionada ao programa:** use apenas anunciantes acessíveis à conta publisher, incluindo KaBuM somente quando aplicável e aprovado.
- **Mercado Livre API — descoberta:** itens, categorias e preço público podem apoiar pesquisa; comissão e link rastreável devem vir do programa de afiliados.
- **Amazon Creators API / PA-API — acesso futuro:** requer aceitação final no Amazon Associados, elegibilidade e credenciais.
- **Magalu Influenciador — painel após aprovação:** catálogo/loja e links oficiais devem ser gerados no painel do programa.
- **CSV/relatórios autorizados — alternativa inicial:** registre programa, período e data de extração e revise o arquivo antes da importação.

O procedimento completo está em `public/artigos/como-escolhemos.html` e a matriz de maturidade em `public/curadoria.html`.

## Automação Shopee

### Credenciais em desenvolvimento

Use variáveis de ambiente do processo:

```powershell
$env:SHOPEE_AFFILIATE_APP_ID = "valor-fornecido-pela-Shopee"
$env:SHOPEE_AFFILIATE_SECRET = "segredo-fornecido-pela-Shopee"
npm run sync:shopee -- "palavra-chave opcional"
```

Sem essas variáveis, o comando falha claramente e não chama a rede. O resultado autorizado é deduplicado em `data/shopee-review-queue.json` com título, categoria quando fornecida, preço observado, desconto quando fornecido, comissão somente quando retornada (marcada como não validada), URL oficial, imagem, data de coleta e origem. A fila não é publicada.

### Configuração pelo painel local

1. Inicie o servidor com `npm start` e abra `http://localhost:3000/admin.html`.
2. Informe App ID e Secret na seção Shopee. O navegador envia os valores ao backend; o Secret nunca é devolvido e não usa `localStorage`.
3. A configuração do formulário fica somente na memória do processo e é perdida ao reiniciar. Variáveis de ambiente são o fallback de desenvolvimento.
4. Execute a sincronização manual. Os itens entram no catálogo importado, não na vitrine pública.
5. Pesquise o catálogo por texto, filtre por categoria/nicho, navegue pelas páginas e selecione um ou vários produtos disponíveis.
6. Use **Adicionar selecionados à fila de cadastro**. Essa ação apenas muda os itens para rascunho.
7. Na fila de cadastro, complete categoria, nicho, público, nota editorial e o link oficial revisado. **Salvar rascunho** mantém o trabalho sem publicar; **Salvar no catálogo final** é a única ação que grava o produto em `data/deals.json`.

Catálogo importado e rascunhos ficam no arquivo runtime `data/shopee-review-queue.json`, ignorado pelo Git. O campo interno `workflowStatus` separa itens disponíveis, rascunhos, rejeitados e publicados. Produtos finais ficam em `data/deals.json` e só aparecem no build público depois da revisão manual e de um novo `npm run build`.

Os endpoints administrativos Shopee aceitam apenas conexões de loopback. Isso é adequado ao uso local atual, mas **não substitui autenticação**. Antes de produção, coloque o painel atrás de autenticação e TLS, use um secret manager da plataforma, restrinja CORS/origem, aplique controle de acesso e auditoria e mantenha a API Shopee no backend. Não persista o Secret em arquivo ou banco sem criptografia e gestão de chaves.

### Job local agendável

`npm run sync:shopee -- "termo"` pode ser chamado por um agendador local depois que as variáveis de ambiente forem fornecidas. Respeite limites e termos vigentes da Shopee, registre o último resultado e revise os itens manualmente no painel. O job só atualiza o catálogo importado; nunca cria produtos finais. O projeto não contém credenciais, links afiliados ou chamadas executadas contra a API real.

## ✅ Resumo

Durante o cadastro, você usa o servidor local normalmente. Depois, roda o build e publica somente a pasta `dist/`, sem precisar manter Node.js ou backend online.
