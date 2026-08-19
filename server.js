const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const cheerio = require('cheerio');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'deals.json');

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Garantir que o diretório de dados existe
if (!fs.existsSync(path.dirname(DATA_FILE))) {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
}

function normalizePrice(value) {
    if (!value) return '';

    const trimmed = String(value).trim();
    const match = trimmed.match(/(\d[\d.,]*)\D*(\d{2})$/);

    if (match) {
        const whole = match[1].replace(/[.,]/g, '');
        return `R$ ${Number(whole).toLocaleString('pt-BR')},${match[2]}`;
    }

    return trimmed.replace(/,,+/g, ',');
}

// Ler ofertas salvas
function getDeals() {
    if (!fs.existsSync(DATA_FILE)) return [];
    try {
        const data = fs.readFileSync(DATA_FILE, 'utf8');
        return JSON.parse(data).map((deal) => ({
            ...deal,
            price: normalizePrice(deal.price),
            oldPrice: normalizePrice(deal.oldPrice)
        }));
    } catch (e) {
        return [];
    }
}

// Salvar ofertas
function saveDeals(deals) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(deals, null, 2), 'utf8');
}

// Rota GET para listar ofertas
app.get('/api/deals', (req, res) => {
    const deals = getDeals();
    res.json(deals);
});

// Rota POST para adicionar nova oferta com scraping básico da Amazon
app.post('/api/deals', async (req, res) => {
    let { url } = req.body;
    if (!url) {
        return res.status(400).json({ error: 'URL é obrigatória' });
    }

    try {
        // Seguir redirects se for link curto da Amazon (amzn.to)
        let targetUrl = url;
        if (url.includes('amzn.to')) {
            const headRes = await fetch(url, {
                redirect: 'follow',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
                }
            });
            targetUrl = headRes.url;
        }

        // Fazer fetch na página da Amazon
        const response = await fetch(targetUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
            }
        });

        const html = await response.text();
        const $ = cheerio.load(html);

        // Extrair Título
        let title = $('#productTitle').text().trim() || $('#title').text().trim() || 'Produto Amazon';

        // Extrair Imagem
        let image = '';
        const landingImage = $('#landingImage').attr('data-a-dynamic-image');
        if (landingImage) {
            try {
                const jsonImages = JSON.parse(landingImage);
                image = Object.keys(jsonImages)[0];
            } catch (e) {}
        }
        if (!image) {
            image = $('#landingImage').attr('src') || $('#imgBlkFront').attr('src') || '';
        }

        // Extrair Preço
        let price = '';
        const whole = $('.a-price .a-price-whole').first().text().trim();
        const fraction = $('.a-price .a-price-fraction').first().text().trim();
        if (whole) {
            price = normalizePrice(`${whole}${fraction ? `,${fraction}` : ''}`);
        } else {
            price = normalizePrice($('.a-offscreen').first().text().trim());
        }

        // Extrair Preço Antigo / Desconto se houver
        let oldPrice = '';
        let discount = '';
        
        const basisPrice = $('.basisPrice .a-offscreen').text().trim() || $('.a-text-price .a-offscreen').first().text().trim();
        if (basisPrice) {
            oldPrice = normalizePrice(basisPrice);
        }

        // Tentar encontrar badge de desconto ex. "-25%"
        const savingsBadge = $('.savingsPercentage').text().trim();
        if (savingsBadge) {
            discount = savingsBadge.startsWith('-') ? savingsBadge : `-${savingsBadge}`;
        }

        const newDeal = {
            id: Date.now().toString(),
            url: url, // Mantém o link de afiliado original fornecido pelo usuário
            targetUrl: targetUrl,
            title,
            image,
            price: price || 'Ver na Amazon',
            oldPrice,
            discount,
            createdAt: new Date().toISOString()
        };

        const deals = getDeals();
        deals.unshift(newDeal);
        saveDeals(deals);

        res.status(201).json(newDeal);
    } catch (error) {
        console.error('Erro ao buscar produto:', error);
        // Fallback caso a Amazon bloqueie o scraping direto
        const fallbackDeal = {
            id: Date.now().toString(),
            url: url,
            title: 'Oferta Especial Amazon',
            image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=500&auto=format&fit=crop&q=60',
            price: 'Ver no site',
            oldPrice: '',
            discount: '',
            createdAt: new Date().toISOString()
        };

        const deals = getDeals();
        deals.unshift(fallbackDeal);
        saveDeals(deals);

        res.status(201).json(fallbackDeal);
    }
});

// Rota DELETE para remover oferta
app.delete('/api/deals/:id', (req, res) => {
    const { id } = req.params;
    let deals = getDeals();
    deals = deals.filter(d => d.id !== id);
    saveDeals(deals);
    res.json({ success: true });
});

app.listen(PORT, () => {
    console.log(`Servidor rodando em http://localhost:${PORT}`);
});
