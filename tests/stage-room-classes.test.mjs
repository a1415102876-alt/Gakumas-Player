import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRoomEntries, expandHiddenItems, itemLabel, parseRoomPath } from '../stage-room-classes.js';

const SCALE = 12.5;
const m = value => value * SCALE;
const box = (x0, y0, z0, x1, y1, z1) => ({ min: { x: m(x0), y: m(y0), z: m(z0) }, max: { x: m(x1), y: m(y1), z: m(z1) } });

test('Unity paths split into room shell and furniture items', () => {
    assert.deepEqual(parseRoomPath('stg-parts/mdl_env_stg-parts_councilroom-00-00 Variant/Geo_wall0'), {
        kind: 'shell', item: null, group: 'stg-parts/mdl_env_stg-parts_councilroom-00-00 Variant',
    });
    const shelf = parseRoomPath('cmn-parts/mdl_env_grp_adv_councilroom-00/shelfB/mdl_env_cmn-parts_furniture-office-02_wallshelf0 Variant/Geo_glass');
    assert.equal(shelf.kind, 'prop');
    assert.equal(shelf.item, 'cmn-parts/mdl_env_grp_adv_councilroom-00/shelfB/mdl_env_cmn-parts_furniture-office-02_wallshelf0 Variant');
    assert.equal(shelf.group, 'cmn-parts/mdl_env_grp_adv_councilroom-00/shelfB');
    assert.equal(parseRoomPath('cmn-parts/tableware/mdl_env_cmn-parts_tableware-container-00_cup4 Variant').item,
        'cmn-parts/tableware/mdl_env_cmn-parts_tableware-container-00_cup4 Variant');
    // No prefab node: the parent node is the item.
    assert.equal(parseRoomPath('cmn-parts/mdl_env_grp_adv_councilroom-00/shelfA/Geo_shelf0').item, 'cmn-parts/mdl_env_grp_adv_councilroom-00/shelfA');
    // Doors and windows sit in the wall: shell, never hidden.
    assert.equal(parseRoomPath('cmn-parts/mdl_env_grp_adv_councilroom-00/door/mdl_env_cmn-parts_furniture-door-00_class1 Variant/Geo_door').kind, 'shell');
    assert.equal(parseRoomPath('cmn-parts/mdl_env_grp_adv_councilroom-00/door/Geo_door0').kind, 'shell');
    assert.equal(parseRoomPath('cmn-parts/g/shelfB/mdl_env_cmn-parts_furniture-office-02_wallshelf0 Variant/Geo_glass').kind, 'prop');
    assert.equal(parseRoomPath('').kind, 'unknown');
    assert.equal(itemLabel(shelf.item), 'furniture-office-02_wallshelf0');
    assert.equal(itemLabel('cmn-parts/x/mdl_env_cmn-parts_book-book-00_file4 Variant (8)'), 'book-book-00_file4');
});

test('entries are grouped into items, with oversized items and unknown meshes kept as shell', () => {
    const shelfKey = 'cmn-parts/g/shelfA/mdl_env_cmn-parts_shelf0 Variant';
    const bookKey = 'cmn-parts/g/shelfA/mdl_env_cmn-parts_book0 Variant';
    const bigKey = 'cmn-parts/g/farbg/mdl_env_cmn-parts_city0 Variant';
    const { meshes, items } = classifyRoomEntries([
        { id: 1, path: 'stg-parts/room/Geo_wall0', box: box(-5, 0, -5, 5, 3, 5) },
        { id: 2, path: `${shelfKey}/Geo_frame`, box: box(0, 0, 0, 1.2, 1.8, 0.4) },
        { id: 3, path: `${shelfKey}/Geo_glass`, box: box(0.05, 0.1, 0.05, 1.15, 1.7, 0.1) },
        { id: 4, path: `${bookKey}/book`, box: box(0.2, 0.9, 0.1, 0.25, 1.15, 0.3) },
        { id: 5, path: `${bigKey}/Geo_building`, box: box(-20, 0, 20, 20, 30, 25) },
        { id: 6, path: '', box: box(0, 0, 0, 1, 1, 1) },
        { id: 7, path: '', decal: true, box: box(0, 0, 0, 1, 0.01, 1) },
    ], { scale: SCALE });
    assert.equal(meshes.get(1).kind, 'shell');
    assert.deepEqual(meshes.get(2), { kind: 'prop', item: shelfKey });
    assert.deepEqual(meshes.get(3), { kind: 'prop', item: shelfKey });
    assert.equal(meshes.get(5).kind, 'shell');
    assert.equal(meshes.get(6).kind, 'shell');
    assert.equal(meshes.get(7).kind, 'decal');
    assert.deepEqual([...items.keys()].sort(), [bookKey, shelfKey].sort());
    assert.deepEqual(items.get(shelfKey).ids, [2, 3]);
    // The book stands on the shelf, so hiding the shelf hides the book too.
    assert.deepEqual(items.get(shelfKey).riders, [bookKey]);
    assert.deepEqual(items.get(bookKey).riders, []);
    assert.deepEqual(expandHiddenItems([shelfKey], items).sort(), [bookKey, shelfKey].sort());
    assert.deepEqual(expandHiddenItems([bookKey, 'missing'], items), [bookKey]);
});
