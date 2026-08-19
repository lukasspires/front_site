const fs = require('fs');
const path = require('path');

const PUBLIC_DIR = path.join(__dirname, 'public');
const DIST_DIR = path.join(__dirname, 'dist');
const DATA_FILE = path.join(__dirname, 'data', 'deals.json');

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

function ensureDir(dirPath) {
    fs.mkdirSync(dirPath, { recursive: true });
}

function emptyDir(dirPath) {
    if (!fs.existsSync(dirPath)) {
        return;
    }

    for (const entry of fs.readdirSync(dirPath)) {
        const entryPath = path.join(dirPath, entry);
        const stats = fs.statSync(entryPath);

        if (stats.isDirectory()) {
            emptyDir(entryPath);
            fs.rmdirSync(entryPath);
        } else {
            fs.unlinkSync(entryPath);
        }
    }
}

function getDeals() {
    if (!fs.existsSync(DATA_FILE)) {
        return [];
    }

    try {
        return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')).map((deal) => ({
            ...deal,
            price: normalizePrice(deal.price),
            oldPrice: normalizePrice(deal.oldPrice)
        }));
    } catch (error) {
        console.warn('Nao foi possivel ler data/deals.json. Gerando lista vazia.');
        return [];
    }
}

function injectStaticData(html, deals) {
    const staticBootstrap = [
        '<script>',
        `window.__SITE_CONFIG__ = ${JSON.stringify({ mode: 'static' })};`,
        `window.__STATIC_DEALS__ = ${JSON.stringify(deals)};`,
        '</script>'
    ].join('');

    return html.replace('<!-- Frontend Script -->', `${staticBootstrap}\n    <!-- Frontend Script -->`);
}

function copyPublicDirectory(source, destination) {
    ensureDir(destination);

    for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
        if (entry.name === 'admin.html') continue;
        const sourcePath = path.join(source, entry.name);
        const destinationPath = path.join(destination, entry.name);
        if (entry.isDirectory()) copyPublicDirectory(sourcePath, destinationPath);
        else fs.copyFileSync(sourcePath, destinationPath);
    }
}

function buildStaticSite() {
    console.log('Gerando site estatico...');

    ensureDir(DIST_DIR);
    emptyDir(DIST_DIR);

    const deals = getDeals();
    copyPublicDirectory(PUBLIC_DIR, DIST_DIR);

    const indexPath = path.join(DIST_DIR, 'index.html');
    const rawIndex = fs.readFileSync(indexPath, 'utf8');
    const distIndex = injectStaticData(rawIndex, deals);

    fs.writeFileSync(path.join(DIST_DIR, 'index.html'), distIndex, 'utf8');

    ensureDir(path.join(DIST_DIR, 'data'));
    fs.writeFileSync(path.join(DIST_DIR, 'data', 'deals.json'), JSON.stringify(deals, null, 2), 'utf8');

    console.log(`Site estatico gerado com sucesso em ${DIST_DIR}`);
    console.log(`Total de ofertas exportadas: ${deals.length}`);
}

buildStaticSite();
