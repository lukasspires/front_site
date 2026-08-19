const fs = require('fs');
const path = require('path');
const { deduplicateProducts } = require('./shopee-affiliate');

const DEFAULT_QUEUE_FILE = path.join(__dirname, '..', 'data', 'shopee-review-queue.json');

function readQueue(file = DEFAULT_QUEUE_FILE) {
    if (!fs.existsSync(file)) return [];
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeQueue(items, file = DEFAULT_QUEUE_FILE) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(items, null, 2), 'utf8');
}

function mergeIntoQueue(incoming, file = DEFAULT_QUEUE_FILE) {
    const current = readQueue(file);
    const reviewed = new Map(current.map((item) => [item.id, item]));
    const mergedIncoming = incoming.map((item) => {
        const previous = reviewed.get(item.id);
        return previous ? {
            ...item,
            workflowStatus: previous.workflowStatus || 'available',
            reviewStatus: previous.reviewStatus || 'pending',
            niche: previous.niche || '',
            audience: previous.audience || '',
            editorialNote: previous.editorialNote || '',
            reviewNote: previous.reviewNote || '',
            approvedOfficialUrl: previous.approvedOfficialUrl || ''
        } : item;
    });
    const merged = deduplicateProducts([...current, ...mergedIncoming]);
    writeQueue(merged, file);
    return merged;
}

module.exports = { DEFAULT_QUEUE_FILE, mergeIntoQueue, readQueue, writeQueue };
