const { ShopeeAffiliateClient } = require('../lib/shopee-affiliate');
const { mergeIntoQueue } = require('../lib/shopee-review-queue');

async function main() {
    const client = new ShopeeAffiliateClient({
        appId: process.env.SHOPEE_AFFILIATE_APP_ID,
        secret: process.env.SHOPEE_AFFILIATE_SECRET
    });
    const keyword = process.argv.slice(2).join(' ').trim();
    const result = await client.listProducts({ keyword });
    const queue = mergeIntoQueue(result.products);
    console.log('Sincronização concluída: ' + result.products.length + ' item(ns) recebido(s); ' + queue.length + ' item(ns) na fila de revisão.');
    console.log('Nenhum item foi publicado. Revise a fila no painel administrativo.');
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
