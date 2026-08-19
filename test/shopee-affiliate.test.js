const assert = require('node:assert/strict');
const test = require('node:test');
const {
    ShopeeAffiliateClient,
    createAuthorization,
    deduplicateProducts,
    normalizeProduct,
    signPayload
} = require('../lib/shopee-affiliate');

test('assina o payload exato com SHA256', () => {
    const credentials = { appId: 'app', secret: 'secret' };
    const payload = '{"query":"query { ok }"}';
    const timestamp = 1700000000;
    const signature = signPayload(credentials, timestamp, payload);
    assert.equal(signature, 'c24007abe246f7be4ec5c8b282697624e4b3902aa63a8c31dda90ad249729f7f');
    assert.equal(createAuthorization(credentials, timestamp, payload), 'SHA256 Credential=app, Timestamp=1700000000, Signature=' + signature);
});

test('falha claramente sem credenciais', async () => {
    const client = new ShopeeAffiliateClient({ fetchImpl: () => assert.fail('não deve chamar a rede') });
    await assert.rejects(() => client.listProducts(), /Credenciais Shopee ausentes/);
});

test('normaliza somente valores fornecidos pela API', () => {
    const item = normalizeProduct({
        itemId: 22,
        shopId: 11,
        productName: 'Produto confirmado',
        productLink: 'https://shopee.com.br/product/11/22',
        imageUrl: 'https://cf.shopee.com.br/file/example',
        priceMin: '19.90',
        priceMax: '19.90',
        priceDiscountRate: '10',
        commission: null,
        shopName: 'Loja'
    }, '2026-08-19T12:00:00.000Z');
    assert.equal(item.id, 'shopee:11:22');
    assert.equal(item.observedPrice, 19.9);
    assert.equal(item.discount, '10');
    assert.equal(item.commission, null);
    assert.equal(item.commissionStatus, 'not-provided');
    assert.equal(item.reviewStatus, 'pending');
    assert.equal(item.workflowStatus, 'available');
});

test('deduplica pelo identificador e mantém a coleta mais recente', () => {
    const products = deduplicateProducts([
        { id: 'shopee:1:2', collectedAt: '2026-01-01T00:00:00.000Z', title: 'antigo' },
        { id: 'shopee:1:2', collectedAt: '2026-02-01T00:00:00.000Z', title: 'novo' }
    ]);
    assert.equal(products.length, 1);
    assert.equal(products[0].title, 'novo');
});

test('cliente usa rede injetada e coloca itens na revisão', async () => {
    const fetchImpl = async () => ({
        ok: true,
        json: async () => ({
            data: {
                productOfferV2: {
                    nodes: [{ itemId: 2, shopId: 1, productName: 'Item', productLink: 'https://shopee.com.br/product/1/2' }],
                    pageInfo: { page: 1, hasNextPage: false }
                }
            }
        }),
        status: 200
    });
    const client = new ShopeeAffiliateClient({
        appId: 'app',
        secret: 'secret',
        fetchImpl,
        now: () => Date.parse('2026-08-19T12:00:00.000Z')
    });
    const result = await client.listProducts({ keyword: 'casa' });
    assert.equal(result.products[0].reviewStatus, 'pending');
    assert.equal(result.products[0].source, 'shopee-affiliate-open-api');
});
