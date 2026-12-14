import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

import { AMAGAWA_MAP_REGIONS, SANDBOX_MAP_REGIONS, activateMapRegion, campusMapLayout, mapRegionAtPoint, mapRegionLabelLayout, updateMapPanGesture } from '../sandbox/sandbox-map.js';
import { FRONT_GATE_MENU, LOCATION_AREAS, OUTING_MENU, locationAreaFor, locationAreaPlaces, migrateSandboxLocationBackground, resolveSandboxLocation, sandboxCameraLocked, sandboxLocationBackground, sandboxLocationCameraOptions } from '../sandbox/sandbox-world.js';
import { resolveBeatBackgroundAsset, sceneAssetUrl } from '../beat-background-assets.js';
import { backgroundAssetUrl } from '../beat-backgrounds.js';

test('loads all eleven PSD outline regions in normalized map coordinates', () => {
  assert.equal(SANDBOX_MAP_REGIONS.length, 11);
  assert.equal(SANDBOX_MAP_REGIONS.every((region) => typeof region.points === 'string'), true);
  assert.equal(new Set(SANDBOX_MAP_REGIONS.map((region) => region.id)).size, 11);
  for (const region of SANDBOX_MAP_REGIONS) {
    if (region.enabled) assert.equal(resolveSandboxLocation(region.locationId).id, region.locationId);
    else assert.equal(region.locationId, null);
    for (const pair of region.points.split(' ')) {
      const [x, y] = pair.split(',').map(Number);
      assert.ok(x >= 0 && x <= 1000 && y >= 0 && y <= 550, region.id);
    }
  }
  assert.equal(mapRegionAtPoint(SANDBOX_MAP_REGIONS, 500, 130)?.id, 'performance_hall');
  assert.equal(mapRegionAtPoint(SANDBOX_MAP_REGIONS, 10, 10), null);
});

test('hits building interiors and leaves nearby roads outside the polygons', () => {
  // Hand-picked points on the original PSD, independent of polygon vertices.
  const probes = [
    ['performance_hall', 1575, 365], ['sports_field', 980, 940],
    ['sports_annex', 680, 720], ['main_school', 1490, 995],
    ['garden_center', 2045, 985], ['dance_training', 2190, 1310],
    ['east_courtyards', 2570, 1070], ['vocal_training', 2860, 1220],
    ['south_annex', 2380, 1430], ['student_council', 2700, 900],
    ['front_gate', 1620, 1510],
  ];
  const hit = (x, y) => mapRegionAtPoint(SANDBOX_MAP_REGIONS, x / 3036 * 1000, y / 1672 * 550);
  for (const [id, x, y] of probes) assert.equal(hit(x, y)?.id, id);
  for (const [x, y] of [[1440, 580], [2030, 1120], [1680, 1620], [1880, 800]]) {
    assert.equal(hit(x, y), null, `Road or vegetation at ${x},${y}`);
  }
});

test('shared-edge hit testing follows the visible SVG stacking order', () => {
  const regions = [
    { id: 'back', points: '0,0 10,0 10,10 0,10' },
    { id: 'front', points: '8,0 20,0 20,10 8,10' },
  ];
  assert.equal(mapRegionAtPoint(regions, 9, 5)?.id, 'front');
});

test('confirmed map destinations resolve to their real 2D or 3D assets', () => {
  const cases = [
    ['performance_hall', '大堂', 'hall_exterior', '3d', 'env_3d_adv_hallexterior-00-00-noon'],
    ['sports_annex', '部室栋', 'club_building', '3d', 'env_3d_adv_councilroom-00-00-noon'],
    ['main_school', '体育馆', 'gymnasium', '2d', 'env_2d_adv_school-sportshall-00-noon.png'],
    ['garden_center', '庭院', 'courtyard', '3d', 'env_3d_adv_courtyard-00-00-noon'],
    ['sports_field', '西侧运动场', 'school_ground', '2d', 'env_2d_adv_school-ground-00-noon.png'],
    ['east_courtyards', '中庭', 'inner_garden', '3d', 'env_3d_adv_schoolgarden-00-00-noon'],
    ['front_gate', '学园正门', 'toschool', '3d', 'env_3d_adv_toschool-00-00-noon'],
  ];
  for (const [id, label, locationId, kind, name] of cases) {
    const region = SANDBOX_MAP_REGIONS.find((row) => row.id === id);
    assert.equal(region.label, label);
    assert.equal(region.locationId, locationId);
    const location = resolveSandboxLocation(region.locationId);
    const asset = resolveBeatBackgroundAsset(location.background);
    assert.equal(asset.matched, true, label);
    assert.equal(asset.kind, kind, label);
    assert.equal(asset.name, name, label);
    const url = kind === '3d' ? new URL(sceneAssetUrl(asset))
      : new URL('../' + backgroundAssetUrl(asset.name), import.meta.url);
    assert.ok(fs.existsSync(url), `${label}: ${url}`);
  }
});

test('front gate outing lists the dorm and every frontend outing destination', () => {
  assert.deepEqual(FRONT_GATE_MENU.choices.map((choice) => choice.label), ['前往正门', '外出']);
  assert.equal(FRONT_GATE_MENU.choices[0].locationId, 'toschool');
  assert.equal(FRONT_GATE_MENU.choices[1].menu, 'outing');
  assert.deepEqual(OUTING_MENU.choices.map((choice) => choice.label), [
    '宿舍', '校外街道', '商店街', '购物中心', '游乐园', '海边', '餐厅', '咖啡馆', '甜品店', '快餐店', '女仆咖啡厅', '便利店', '动漫店', '游戏厅', '卡拉OK', '公园', '地方电台', '电视台', '活动会场', '音乐节会场', '摄影棚', '服装店', '水族馆', '体育中心', '仓本家', '初星温泉', '河原', '天川站', '住宅街', '制作人的家', '学园前',
  ]);
  for (const choice of OUTING_MENU.choices) {
    const location = resolveSandboxLocation(choice.locationId);
    assert.equal(location.id, choice.locationId, choice.label);
    assert.equal(location.label, choice.label);
    const asset = resolveBeatBackgroundAsset(location.background);
    assert.equal(asset.matched, true, `${choice.label} ${location.background}`);
  }
  assert.equal(resolveBeatBackgroundAsset(resolveSandboxLocation('dorm_terrace').background).name, 'env_3d_adv_dormterrace-00-00-noon');
});

test('moves an old front-gate corridor save onto the toschool road', () => {
  const migrated = migrateSandboxLocationBackground({
    currentLocationId: 'school_corridor',
    currentBackground: '3d-adv-corridor-00-00',
    day: 2,
  });
  assert.equal(migrated.currentLocationId, 'toschool');
  assert.equal(migrated.currentBackground, sandboxLocationBackground('toschool', 0));
  assert.equal(migrated.day, 2);
  assert.equal(resolveSandboxLocation('toschool').label, '上学路');
});

test('garden lives on the inner courtyard and the sports field is its own place', () => {
  assert.equal(resolveSandboxLocation('school_garden').id, 'inner_garden');
  assert.equal(resolveSandboxLocation('school_ground').label, '运动场');
  const fromGarden = migrateSandboxLocationBackground({
    currentLocationId: 'school_garden',
    currentBackground: '3d-adv-schoolgarden-00-00',
    day: 3,
  });
  assert.equal(fromGarden.currentLocationId, 'inner_garden');
  assert.equal(fromGarden.currentBackground, sandboxLocationBackground('inner_garden', 0));
  assert.equal(fromGarden.day, 3);
  const fromBench = migrateSandboxLocationBackground({
    currentLocationId: 'inner_garden',
    currentBackground: 'env_2d_adv_school-courtyard-bench-00-noon.png',
    time: { clockMinutes: 19 * 60 },
  });
  assert.equal(fromBench.currentLocationId, 'inner_garden');
  assert.equal(fromBench.currentBackground, 'env_3d_adv_schoolgarden-00-00-noon');
  assert.equal(sandboxLocationBackground('school_ground', 19 * 60), 'env_2d_adv_school-ground-00-noon.png');
});

test('unopened classrooms cannot dispatch a location change', () => {
  const calls = [];
  const closed = SANDBOX_MAP_REGIONS.find((row) => row.id === 'student_council');
  assert.equal(closed.label, '北侧校舍');
  assert.equal(closed.enabled, false);
  assert.equal(activateMapRegion(closed, (...args) => calls.push(args)), false);
  assert.deepEqual(calls, []);
  const region = SANDBOX_MAP_REGIONS.find((row) => row.id === 'performance_hall');
  assert.equal(activateMapRegion(region, (...args) => calls.push(args)), true);
  assert.equal(calls[0][1].locationId, 'hall_exterior');
});

test('special classroom and idol classroom open onto their entry scenes', () => {
  const special = SANDBOX_MAP_REGIONS.find((row) => row.id === 'vocal_training');
  const idol = SANDBOX_MAP_REGIONS.find((row) => row.id === 'dance_training');
  assert.equal(special.label, '特殊教室');
  assert.equal(special.enabled, true);
  assert.equal(special.locationId, 'school_entrance_hall');
  assert.equal(idol.label, '偶像科教室');
  assert.equal(idol.locationId, 'idol_classroom');
  assert.deepEqual(locationAreaPlaces(locationAreaFor('school_entrance_hall')).map((place) => place.label), [
    '学园入口大厅', '舞蹈练习室', '声乐练习室', '视觉训练室', '综合训练室', '广播室',
  ]);
  assert.deepEqual(locationAreaPlaces(locationAreaFor('idol_classroom')).map((place) => place.label), [
    '学园教室', '走廊', '天台', '图书室', '食堂', '小卖部', '保健室',
  ]);
  assert.equal(sandboxLocationBackground('home_classroom', 8 * 60), 'env_3d_adv_classroom-00-00-noon');
  assert.equal(sandboxLocationBackground('home_classroom', 12 * 60), 'env_3d_adv_classroom-00-00-noon');
  assert.equal(sandboxLocationBackground('home_classroom', 19 * 60), 'env_3d_adv_classroom-00-00-evening');
  assert.equal(sandboxLocationBackground('idol_rooftop', 12 * 60), 'env_3d_adv_rooftop-00-00-noon');
  assert.equal(sandboxLocationBackground('idol_rooftop', 19 * 60), 'env_3d_adv_rooftop-00-00-noon');
  assert.match(sandboxLocationBackground('idol_corridor', 19 * 60), /night/);
  // 3D first: the classroom's 3D scene has a night version.
  assert.equal(sandboxLocationBackground('idol_classroom', 19 * 60), 'env_3d_adv_schoolroom-00-00-night');
});

test('producer classroom returns to the home camera and other locations release it', () => {
  const region = SANDBOX_MAP_REGIONS.find((row) => row.id === 'south_annex');
  assert.equal(region.label, '制作人科教室');
  assert.equal(region.locationId, 'home_classroom');
  const location = resolveSandboxLocation(region.locationId);
  assert.equal(resolveBeatBackgroundAsset(location.background).name, 'env_3d_adv_classroom-00-00-noon');
  assert.equal(sandboxLocationCameraOptions(location.id), null);
  for (const id of ['hall_exterior', 'club_building', 'gymnasium', 'courtyard', 'inner_garden']) {
    assert.equal(sandboxLocationCameraOptions(id), null);
  }
});

test('dialogue keeps the script camera at home, on outings and in chat', () => {
  assert.equal(sandboxCameraLocked('home', 'home_classroom'), false);
  assert.equal(sandboxCameraLocked('chat', 'hall_exterior'), false);
  assert.equal(sandboxCameraLocked('outing', 'home_classroom'), false);
  assert.equal(sandboxCameraLocked('outing', 'hall_exterior'), false);
  assert.equal(sandboxCameraLocked('outing', 'courtyard'), false);
  assert.equal(sandboxCameraLocked('story', 'home_classroom'), false);
});

test('fills a portrait viewport by height without distorting the map', () => {
  const layout = campusMapLayout(375, 660);
  assert.equal(layout.height, 660);
  assert.equal(layout.width / layout.height, 3036 / 1672);
  assert.equal(layout.maxPanX, (layout.width - 375) / 2);
  assert.equal(layout.maxPanY, 0);
  const landscape = campusMapLayout(1200, 300);
  assert.equal(landscape.width, 1200);
  assert.ok(landscape.height >= 300);
});

test('ignores tap jitter, clamps a drag and remembers it was a drag on release', () => {
  const layout = campusMapLayout(375, 660);
  const start = { startX: 100, startY: 80, originX: 0, originY: 0, dragged: false };
  assert.equal(updateMapPanGesture(start, { x: 103, y: 82 }, layout).dragged, false);
  const drag = updateMapPanGesture(start, { x: 2000, y: 80 }, layout);
  assert.equal(drag.panX, layout.maxPanX);
  assert.equal(drag.dragged, true);
  assert.equal(updateMapPanGesture({ ...start, dragged: drag.dragged }, { x: 100, y: 80 }, layout).dragged, true);
});

test('city map polygons cover the labeled Amagawa districts and resolve to scenes', () => {
  const labels = AMAGAWA_MAP_REGIONS.map((region) => region.label);
  assert.deepEqual(labels, [
    '初星学园', '仓本家别墅', '初星温泉', '近郊公园', '河原', '初星学园寮', '住宅街', '游乐园', '市街', '商场', '天川站', '拱廊商店街', '制作人的家', '学园前',
  ]);
  assert.equal(AMAGAWA_MAP_REGIONS.find((region) => region.id === 'school').switchTo, 'campus');
  const probes = [
    ['school', 615, 184],
    ['villa', 217, 187],
    ['hotspring', 152, 267],
    ['park', 333, 320],
    ['river', 936, 326],
    ['dorm', 595, 380],
    ['mall', 269, 430],
    ['station', 595, 494],
    ['themepark', 898, 597],
    ['producer', 599, 620],
  ];
  for (const [id, x, y] of probes) assert.equal(mapRegionAtPoint(AMAGAWA_MAP_REGIONS, x, y)?.id, id);
  assert.equal(mapRegionAtPoint(AMAGAWA_MAP_REGIONS, 440, 375)?.id, 'bus_stop');
  assert.equal(mapRegionAtPoint(AMAGAWA_MAP_REGIONS, 40, 30), null);
  for (const region of AMAGAWA_MAP_REGIONS) {
    if (region.switchTo) {
      assert.equal(region.locationId, null);
      continue;
    }
    const location = resolveSandboxLocation(region.locationId);
    assert.equal(location.id, region.locationId, region.label);
    const asset = resolveBeatBackgroundAsset(location.background);
    assert.equal(asset.matched, true, region.label);
  }
  assert.equal(activateMapRegion(AMAGAWA_MAP_REGIONS[0], () => {}), true);
  assert.ok(fs.existsSync(new URL('../assets/maps/amagawa.jpg', import.meta.url)));
});

test('map labels name every campus and city region and stay inside the view', () => {
  const cases = [
    [SANDBOX_MAP_REGIONS, 1000, 550],
    [AMAGAWA_MAP_REGIONS, 1024, 768],
  ];
  for (const [regions, viewWidth, viewHeight] of cases) {
    for (const region of regions) {
      const layout = mapRegionLabelLayout(region, viewWidth, viewHeight);
      assert.equal(layout.lines.join(''), region.label, region.id);
      assert.ok(layout.x > 0 && layout.x < viewWidth, region.id);
      assert.ok(layout.y > 0 && layout.y < viewHeight, region.id);
      assert.ok(layout.fontSize >= viewHeight * 0.012, region.id);
      assert.equal(mapRegionAtPoint(regions, layout.x, layout.y)?.id, region.id, region.label);
    }
  }
  const narrow = mapRegionLabelLayout({ id: 'room', label: '制作人科教室', points: '0,0 40,0 40,80 0,80' }, 1000, 550);
  assert.deepEqual(narrow.lines, ['制作人', '科教室']);
  const wide = mapRegionLabelLayout({ id: 'school', label: '初星学园', points: '0,0 400,0 400,300 0,300' }, 1024, 768);
  assert.deepEqual(wide.lines, ['初星学园']);
});

test('large areas expose their child places and keep each place in one area', () => {
  const seen = new Map();
  for (const area of LOCATION_AREAS) {
    for (const id of area.memberIds) {
      assert.equal(seen.has(id), false, id);
      seen.set(id, area.id);
      assert.equal(locationAreaFor(id)?.id, area.id, id);
      assert.equal(resolveSandboxLocation(id).id, id, id);
    }
    for (const place of locationAreaPlaces(area)) {
      assert.equal(place.locationId === 'home_classroom' && place.id !== 'home_classroom', false, place.id);
      const location = resolveSandboxLocation(place.locationId);
      assert.equal(location.id, place.locationId, place.label);
      const asset = resolveBeatBackgroundAsset(location.background);
      assert.equal(asset.matched, true, `${place.label} ${location.background}`);
    }
  }
  const mall = locationAreaFor('outing_mall');
  assert.equal(mall.button, '店内');
  assert.deepEqual(locationAreaPlaces(mall).map((place) => place.label), [
    '商场入口', '卡拉OK', '服装店', '便利店', '动漫店', '游戏厅', '甜品店', '快餐店', '女仆咖啡厅', '电影院',
  ]);
  assert.equal(locationAreaFor('outing_karaoke')?.id, 'mall');
  assert.equal(locationAreaFor('outing_cafe')?.button, '店铺');
  assert.equal(locationAreaFor('outing_themepark')?.button, '园内');
  assert.equal(locationAreaFor('home_classroom')?.openMap, 'campus');
  assert.equal(locationAreaFor('outing_park'), null);
  assert.equal(locationAreaFor('missing-place'), null);
});
