# 🛒 Garimpo do Chef - Vitrine de Afiliados Amazon

Um sistema web completo e moderno composto por um **Front-end** responsivo em HTML/TailwindCSS e um **Back-end** em Node.js (Express) que realiza web scraping automático de links de afiliados da Amazon (suportando links curtos `amzn.to` e links diretos) para extrair título, imagem em alta resolução, preço e desconto.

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

1. Abra o navegador em `http://localhost:3000`.
2. Clique no botão **"Painel Admin"** no canto superior direito.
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
- `dist/data/deals.json`: dados exportados das ofertas
- O painel `admin.html` permanece apenas no ambiente local com Node.js ligado

## ✅ Resumo

Durante o cadastro, você usa o servidor local normalmente. Depois, roda o build e publica somente a pasta `dist/`, sem precisar manter Node.js ou backend online.
