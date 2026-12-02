export const DEFAULT_LIVE_CAST = Object.freeze(['fktn', 'hski', 'ttmr', 'kllj']);
const AGITATO_IDOLS = new Set(['hski', 'hume', 'kllj']);

/**
 * Costume values for an idol in the Live cast panel and `costumes=` URL:
 * the built-in variants plus exported costume IDs (e.g. hski-cstm-0002).
 */
export function liveCostumeOptions(idolId, outfitKeys = []) {
    const builtIn = AGITATO_IDOLS.has(idolId) ? ['Default', 'Agitato'] : ['Default'];
    return [...builtIn, ...outfitKeys.filter(key => !builtIn.includes(key))];
}

/**
 * The idols for a Live with `slotCount` stage positions. There is no fixed
 * actor limit: SCSP Lives have up to 8+ positions. A URL list may fill fewer
 * positions; without one, the default cast comes first and the remaining
 * positions take the other idols in `allowedIds` order.
 */
export function parseLiveCast(value, allowedIds, fallback = DEFAULT_LIVE_CAST, slotCount = DEFAULT_LIVE_CAST.length) {
    const allowed = new Set(allowedIds);
    const limit = Math.max(0, Math.floor(Number(slotCount) || 0));
    const requested = String(value || '').split(',').map(id => id.trim()).filter(Boolean);
    const ids = [...new Set(requested.filter(id => allowed.has(id)))].slice(0, limit);
    if (ids.length) return ids;
    return [...new Set([...fallback, ...allowedIds].filter(id => allowed.has(id)))].slice(0, limit);
}

export function isValidLiveCast(cast, allowedIds, slotCount = Infinity) {
    const allowed = new Set(allowedIds);
    return cast.length > 0 && cast.length <= slotCount
        && cast.every(id => allowed.has(id))
        && new Set(cast).size === cast.length;
}

export function parseLiveCostumes(value, cast, optionsFor = liveCostumeOptions) {
    const requested = String(value || '').split(',').map(costume => costume.trim());
    return cast.map((idolId, index) => {
        const options = optionsFor(idolId);
        return options.includes(requested[index]) ? requested[index] : 'Default';
    });
}

export function isValidLiveCostumes(cast, costumes, optionsFor = liveCostumeOptions) {
    return cast.length === costumes.length
        && cast.every((idolId, index) => optionsFor(idolId).includes(costumes[index]));
}

export function buildLiveCastUrl(href, cast, time, costumes = []) {
    const url = new URL(href);
    url.searchParams.set('cast', cast.join(','));
    if (costumes.length === cast.length) url.searchParams.set('costumes', costumes.join(','));
    url.searchParams.set('t', Math.max(0, Number(time) || 0).toFixed(2));
    return url;
}
