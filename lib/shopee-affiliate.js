const crypto = require('crypto');
const fetch = require('node-fetch');

const DEFAULT_ENDPOINT = 'https://open-api.affiliate.shopee.com.br/graphql';

function requireCredentials(credentials) {
    const appId = String(credentials?.appId || '').trim();
    const secret = String(credentials?.secret || '').trim();
    if (!appId || !secret) {
        throw new Error('Credenciais Shopee ausentes. Configure SHOPEE_AFFILIATE_APP_ID e SHOPEE_AFFILIATE_SECRET ou use o painel administrativo local.');
    }
    return { appId, secret };
}

function signPayload({ appId, secret }, timestamp, payload) {
    return crypto.createHash('sha256').update(String(appId) + timestamp + payload + secret, 'utf8').digest('hex');
}

function createAuthorization(credentials, timestamp, payload) {
    const { appId, secret } = requireCredentials(credentials);
    const signature = signPayload({ appId, secret }, timestamp, payload);
    return 'SHA256 Credential=' + appId + ', Timestamp=' + timestamp + ', Signature=' + signature;
}

function normalizeMoney(value) {
    if (value === null || value === undefined || value === '') return null;
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : String(value);
}

function normalizeProduct(node, collectedAt = new Date().toISOString()) {
    const itemId = node.itemId === null || node.itemId === undefined ? '' : String(node.itemId);
    const shopId = node.shopId === null || node.shopId === undefined ? '' : String(node.shopId);
    const sourceId = [shopId, itemId].filter(Boolean).join(':') || crypto
        .createHash('sha256')
        .update(String(node.productLink || node.productName || ''), 'utf8')
        .digest('hex')
        .slice(0, 20);
    const priceMin = normalizeMoney(node.priceMin);
    const priceMax = normalizeMoney(node.priceMax);
    const observedPrice = priceMin === priceMax || priceMax === null ? priceMin : { min: priceMin, max: priceMax };
    const commission = node.commission === null || node.commission === undefined || node.commission === ''
        ? null
        : normalizeMoney(node.commission);

    return {
        id: 'shopee:' + sourceId,
        sourceId,
        title: String(node.productName || '').trim(),
        category: node.categoryName ? String(node.categoryName).trim() : '',
        observedPrice,
        discount: node.priceDiscountRate === null || node.priceDiscountRate === undefined || node.priceDiscountRate === ''
            ? null
            : String(node.priceDiscountRate),
        commission,
        commissionStatus: commission === null ? 'not-provided' : 'reported-by-api-unvalidated',
        officialUrl: String(node.productLink || '').trim(),
        image: String(node.imageUrl || '').trim(),
        collectedAt,
        source: 'shopee-affiliate-open-api',
        reviewStatus: 'pending',
        workflowStatus: 'available',
        niche: '',
        audience: '',
        editorialNote: '',
        shop: { id: shopId, name: String(node.shopName || '').trim() }
    };
}

function deduplicateProducts(products) {
    const byId = new Map();
    for (const product of products) {
        if (!product?.id) continue;
        const previous = byId.get(product.id);
        if (!previous || String(product.collectedAt) >= String(previous.collectedAt)) byId.set(product.id, product);
    }
    return [...byId.values()];
}

class ShopeeAffiliateClient {
    constructor({ appId, secret, endpoint = DEFAULT_ENDPOINT, fetchImpl = fetch, now = () => Date.now() }) {
        this.credentials = { appId, secret };
        this.endpoint = endpoint;
        this.fetchImpl = fetchImpl;
        this.now = now;
    }

    async request(query, variables = {}) {
        const credentials = requireCredentials(this.credentials);
        const payload = JSON.stringify({ query, variables });
        const timestamp = Math.floor(this.now() / 1000);
        const response = await this.fetchImpl(this.endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: createAuthorization(credentials, timestamp, payload)
            },
            body: payload
        });
        const body = await response.json();
        if (!response.ok || body.errors?.length) {
            const detail = body.errors?.map((error) => error.message).join('; ') || 'HTTP ' + response.status;
            throw new Error('Shopee Affiliate Open API recusou a sincronização: ' + detail);
        }
        return body.data;
    }

    async listProducts({ keyword = '', page = 1, limit = 20 } = {}) {
        const query = 'query ProductOffers($keyword: String, $page: Int, $limit: Int) {\n'
            + '  productOfferV2(keyword: $keyword, page: $page, limit: $limit) {\n'
            + '    nodes { itemId productName productLink imageUrl priceMin priceMax priceDiscountRate commission shopId shopName }\n'
            + '    pageInfo { page limit hasNextPage }\n'
            + '  }\n'
            + '}';
        const data = await this.request(query, { keyword, page, limit });
        const offer = data?.productOfferV2 || {};
        const collectedAt = new Date(this.now()).toISOString();
        return {
            products: deduplicateProducts((offer.nodes || []).map((node) => normalizeProduct(node, collectedAt))),
            pageInfo: offer.pageInfo || null
        };
    }
}

module.exports = {
    DEFAULT_ENDPOINT,
    ShopeeAffiliateClient,
    createAuthorization,
    deduplicateProducts,
    normalizeProduct,
    requireCredentials,
    signPayload
};
