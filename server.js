const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const cheerio = require('cheerio');
const fs = require('fs');
const path = require('path');
const { ShopeeAffiliateClient } = require('./lib/shopee-affiliate');
const { mergeIntoQueue, readQueue, writeQueue } = require('./lib/shopee-review-queue');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'deals.json');
const runtimeShopeeCredentials = { appId: '', secret: '', configuredAt: null };
let lastShopeeSync = null;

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

function isLoopbackRequest(req) {
    const address = req.socket.remoteAddress || '';
    return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

function requireLocalAdmin(req, res, next) {
    if (!isLoopbackRequest(req)) {
        return res.status(403).json({ error: 'Configuração administrativa disponível somente no servidor local.' });
    }
    next();
}

function getShopeeCredentials() {
    return {
        appId: runtimeShopeeCredentials.appId || process.env.SHOPEE_AFFILIATE_APP_ID || '',
        secret: runtimeShopeeCredentials.secret || process.env.SHOPEE_AFFILIATE_SECRET || ''
    };
}

function getShopeeStatus() {
    const credentials = getShopeeCredentials();
    const queue = readQueue();
    const source = runtimeShopeeCredentials.appId && runtimeShopeeCredentials.secret
        ? 'runtime-memory'
        : credentials.appId && credentials.secret
            ? 'environment'
            : 'not-configured';
    return {
        configured: Boolean(credentials.appId && credentials.secret),
        appIdMasked: credentials.appId ? '••••' + credentials.appId.slice(-4) : '',
        secretConfigured: Boolean(credentials.secret),
        credentialSource: source,
        configuredAt: runtimeShopeeCredentials.configuredAt,
        lastSync: lastShopeeSync,
        catalogSize: queue.filter((item) => (item.workflowStatus || 'available') === 'available').length,
        queueSize: queue.filter((item) => item.workflowStatus === 'draft').length,
        publicationMode: 'manual-review-only'
    };
}

function isOfficialShopeeUrl(value) {
    try {
        const hostname = new URL(value).hostname.toLowerCase();
        return hostname === 'shopee.com.br' || hostname.endsWith('.shopee.com.br') || hostname === 'shope.ee';
    } catch {
        return false;
    }
}

function formatObservedPrice(value) {
    if (value === null || value === undefined || value === '') return '';
    if (typeof value === 'object') {
        const min = value.min ?? '';
        const max = value.max ?? '';
        return min === max || max === '' ? String(min) : String(min) + ' – ' + String(max);
    }
    return String(value);
}

// Rota GET para listar ofertas
app.get('/api/deals', (req, res) => {
    const deals = getDeals();
    res.json(deals);
});

app.get('/api/admin/shopee/status', requireLocalAdmin, (req, res) => {
    res.json(getShopeeStatus());
});

app.post('/api/admin/shopee/config', requireLocalAdmin, (req, res) => {
    const appId = String(req.body?.appId || '').trim();
    const secret = String(req.body?.secret || '').trim();
    if (!appId || !secret) {
        return res.status(400).json({ error: 'App ID e Secret são obrigatórios.' });
    }
    if (appId.length > 200 || secret.length > 500) {
        return res.status(400).json({ error: 'Credenciais fora do tamanho esperado.' });
    }
    runtimeShopeeCredentials.appId = appId;
    runtimeShopeeCredentials.secret = secret;
    runtimeShopeeCredentials.configuredAt = new Date().toISOString();
    res.json(getShopeeStatus());
});

app.delete('/api/admin/shopee/config', requireLocalAdmin, (req, res) => {
    runtimeShopeeCredentials.appId = '';
    runtimeShopeeCredentials.secret = '';
    runtimeShopeeCredentials.configuredAt = null;
    res.json(getShopeeStatus());
});

app.post('/api/admin/shopee/sync', requireLocalAdmin, async (req, res) => {
    const keyword = String(req.body?.keyword || '').trim().slice(0, 120);
    const credentials = getShopeeCredentials();
    try {
        const client = new ShopeeAffiliateClient(credentials);
        const result = await client.listProducts({ keyword, limit: 20 });
        const queue = mergeIntoQueue(result.products);
        lastShopeeSync = {
            status: 'success',
            collectedAt: new Date().toISOString(),
            received: result.products.length,
            catalogSize: queue.filter((item) => (item.workflowStatus || 'available') === 'available').length,
            queueSize: queue.filter((item) => item.workflowStatus === 'draft').length,
            source: 'shopee-affiliate-open-api'
        };
        res.json({ ...lastShopeeSync, message: 'Itens enviados para revisão; nada foi publicado.' });
    } catch (error) {
        lastShopeeSync = {
            status: 'error',
            collectedAt: new Date().toISOString(),
            message: error.message
        };
        res.status(400).json(lastShopeeSync);
    }
});

app.get('/api/admin/shopee/catalog', requireLocalAdmin, (req, res) => {
    const queue = readQueue();
    const search = String(req.query.q || '').trim().toLocaleLowerCase('pt-BR');
    const category = String(req.query.category || '').trim();
    const niche = String(req.query.niche || '').trim();
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(50, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 10));
    const available = queue.filter((item) => (item.workflowStatus || 'available') === 'available');
    const labelCategory = (item) => item.category || 'Sem categoria';
    const labelNiche = (item) => item.niche || 'Não classificado';
    const filtered = available.filter((item) => {
        const haystack = [item.title, item.category, item.niche, item.shop?.name].join(' ').toLocaleLowerCase('pt-BR');
        return (!search || haystack.includes(search))
            && (!category || labelCategory(item) === category)
            && (!niche || labelNiche(item) === niche);
    });
    const offset = (page - 1) * pageSize;
    res.json({
        items: filtered.slice(offset, offset + pageSize),
        page,
        pageSize,
        total: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
        facets: {
            categories: [...new Set(available.map(labelCategory))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
            niches: [...new Set(available.map(labelNiche))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
        }
    });
});

app.post('/api/admin/shopee/drafts', requireLocalAdmin, (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(String))] : [];
    if (!ids.length) return res.status(400).json({ error: 'Selecione pelo menos um produto.' });
    const queue = readQueue();
    let added = 0;
    for (const item of queue) {
        if (ids.includes(item.id) && (item.workflowStatus || 'available') === 'available') {
            item.workflowStatus = 'draft';
            item.reviewStatus = 'draft';
            item.draftedAt = new Date().toISOString();
            added += 1;
        }
    }
    writeQueue(queue);
    res.json({ added, message: added + ' item(ns) adicionado(s) à fila de cadastro.' });
});

app.get('/api/admin/shopee/drafts', requireLocalAdmin, (req, res) => {
    res.json(readQueue().filter((item) => item.workflowStatus === 'draft'));
});

app.patch('/api/admin/shopee/drafts/:id', requireLocalAdmin, (req, res) => {
    const queue = readQueue();
    const index = queue.findIndex((item) => item.id === req.params.id);
    if (index < 0 || queue[index].workflowStatus !== 'draft') {
        return res.status(404).json({ error: 'Rascunho não encontrado.' });
    }
    const action = String(req.body?.action || 'save').trim();
    if (!['save', 'publish', 'reject'].includes(action)) return res.status(400).json({ error: 'Ação inválida.' });
    if (action === 'reject') {
        queue[index] = { ...queue[index], workflowStatus: 'rejected', reviewStatus: 'rejected', reviewedAt: new Date().toISOString() };
        writeQueue(queue);
        return res.json({ item: queue[index], published: false });
    }

    const category = String(req.body?.category || '').trim().slice(0, 120);
    const niche = String(req.body?.niche || '').trim().slice(0, 120);
    const audience = String(req.body?.audience || '').trim().slice(0, 200);
    const editorialNote = String(req.body?.editorialNote || '').trim().slice(0, 2000);
    const officialUrl = String(req.body?.officialUrl || '').trim();
    if (!category || !niche || !audience || !editorialNote || !isOfficialShopeeUrl(officialUrl)) {
        return res.status(400).json({ error: 'Complete categoria, nicho, público, nota editorial e link oficial Shopee.' });
    }

    queue[index] = {
        ...queue[index],
        category,
        niche,
        audience,
        editorialNote,
        approvedOfficialUrl: officialUrl,
        reviewStatus: action === 'publish' ? 'approved' : 'draft',
        workflowStatus: action === 'publish' ? 'published' : 'draft',
        reviewedAt: new Date().toISOString()
    };
    writeQueue(queue);

    if (action === 'publish') {
        const deals = getDeals();
        if (!deals.some((deal) => deal.sourceReviewId === queue[index].id)) {
            deals.unshift({
                id: Date.now().toString(),
                sourceReviewId: queue[index].id,
                source: queue[index].source,
                url: officialUrl,
                targetUrl: officialUrl,
                title: queue[index].title,
                image: queue[index].image,
                price: formatObservedPrice(queue[index].observedPrice),
                oldPrice: '',
                discount: queue[index].discount ?? '',
                category,
                niche,
                audience,
                editorialNote,
                collectedAt: queue[index].collectedAt,
                createdAt: new Date().toISOString()
            });
            saveDeals(deals);
        }
    }
    res.json({ item: queue[index], published: action === 'publish' });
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
