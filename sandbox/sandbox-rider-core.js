/**
 * 初星速达 · 骑手接单（纯逻辑，可在 Node 里测试）。
 *
 * 地图上的四家饮食店（餐厅 / 咖啡馆 / 甜品店 / 快餐店）每小时刷新一批外卖单。
 * 注册骑手 → 上线 → 抢单 → 在地图上去店里取餐 → 送到目的地确认送达。
 * 所有函数接收并返回整个自由沙盒存档 state，不直接写存档。
 */
import { getSandboxLocation } from './sandbox-world.js?v=20261125-scenes-v2';
import { advanceFreeMinutes, finishPartTimeShift, travelMinutesBetween } from './sandbox-free-core.js?v=20261210-rider-v1';

export const RIDER_OPEN = Object.freeze([11 * 60, 22 * 60]);
export const RIDER_MAX_ACTIVE = 2;

export const RIDER_VEHICLES = Object.freeze({
  bike: Object.freeze({ id: 'bike', name: '自行车', energy: 12, cost: 0, note: '零成本，比较累' }),
  scooter: Object.freeze({ id: 'scooter', name: '电动车', energy: 7, cost: 10, note: '省力，每单电费 10 币' }),
});

export const RIDER_SHOPS = Object.freeze([
  Object.freeze({
    id: 'outing_restaurant', name: '星见洋食屋', kind: '餐厅', tone: '#e8743b', soft: '#fff1e8', prep: 8, bonus: 10,
    items: ['汉堡排套餐', '蛋包饭', '肉酱意面', '炸猪排定食', '奶油炖菜套餐'], tags: ['热食'],
  }),
  Object.freeze({
    id: 'outing_cafe', name: '天川咖啡', kind: '咖啡馆', tone: '#8b5e3c', soft: '#f6efe8', prep: 4, bonus: 0,
    items: ['拿铁 ×2', '冰美式', '抹茶拿铁 + 可颂', '焦糖玛奇朵', '热可可 + 司康'], tags: ['饮品防洒'],
  }),
  Object.freeze({
    id: 'outing_sweets', name: '甜心蛋糕房', kind: '甜品店', tone: '#e5609a', soft: '#fdeef5', prep: 5, bonus: 10,
    items: ['草莓蛋糕', '布丁 ×3', '小号生日蛋糕', '马卡龙礼盒', '水果千层'], tags: ['易碎'],
  }),
  Object.freeze({
    id: 'outing_burger', name: '星汉堡', kind: '快餐店', tone: '#f59e0b', soft: '#fff6e0', prep: 3, bonus: 0,
    items: ['星光汉堡套餐', '薯条 + 可乐', '炸鸡块桶', '双层芝士汉堡', '儿童套餐'], tags: [],
  }),
]);

const DESTINATIONS = Object.freeze([
  'dorm_terrace', 'outing_residential', 'outing_station', 'outing_park', 'outing_busstop', 'outing_mall',
  'outing_tv', 'outing_studio', 'club_building', 'outing_river', 'hall_exterior', 'outing_karaoke',
]);

const SURNAMES = ['佐藤', '铃木', '高桥', '田中', '渡边', '伊藤', '山本', '中村', '小林', '加藤'];
const TITLES = ['先生', '女士', '同学'];
const MEMOS = ['放门口就好', '到了请打电话', '不要香菜', '多给点番茄酱', '麻烦快一点', '', '', ''];

/** 偶像也会点外卖：固定的收货地点、偏好的店和备注。 */
export const RIDER_IDOL_CUSTOMERS = Object.freeze([
  { name: '十王星南', destId: 'student_council', shops: ['outing_cafe', 'outing_restaurant'], note: '学生会加班中，请送到学生会室' },
  { name: '仓本千奈', destId: 'outing_kcna_home', shops: ['outing_burger', 'outing_sweets'], note: '请交给门口的管家' },
  { name: '月村手毬', destId: 'dorm_terrace', shops: ['outing_burger', 'outing_restaurant'], note: '放门口就好，别按门铃' },
  { name: '筱泽广', destId: 'school_library', shops: ['outing_cafe', 'outing_sweets'], note: '在图书室，请小声一点' },
  { name: '紫云清夏', destId: 'dance_room', shops: ['outing_cafe', 'outing_burger'], note: '练舞中，放门边就行～' },
  { name: '花海佑芽', destId: 'school_ground', shops: ['outing_burger', 'outing_restaurant'], note: '我在运动场跑步！' },
  { name: '秦谷美铃', destId: 'dorm_common', shops: ['outing_sweets', 'outing_cafe'], note: '可能睡着了……请叫醒我' },
  { name: '有村麻央', destId: 'outing_studio', shops: ['outing_sweets', 'outing_cafe'], note: '拍摄间隙，送到摄影棚' },
  { name: '藤田琴音', destId: 'outing_shopping_street', shops: ['outing_burger'], note: '能用优惠券的话就太好了！' },
  { name: '花海咲季', destId: 'gymnasium', shops: ['outing_restaurant', 'outing_burger'], note: '训练完马上要吃，拜托快点！' },
]);

export const riderShop = (id) => RIDER_SHOPS.find((shop) => shop.id === id) || null;
export const riderPlaceLabel = (id) => getSandboxLocation(id)?.label || id;
export const riderNow = (state) => (Math.max(1, Number(state?.day) || 1) - 1) * 1440 + (Number(state?.clockMinutes) || 0);
export const riderBoardSlot = (state) => `${Math.max(1, Number(state?.day) || 1)}-${Math.floor((Number(state?.clockMinutes) || 0) / 60)}`;
export const riderOpenNow = (state) => {
  const clock = Number(state?.clockMinutes) || 0;
  return clock >= RIDER_OPEN[0] && clock < RIDER_OPEN[1];
};
const isPeak = (clock) => (clock >= 11 * 60 && clock < 13 * 60) || (clock >= 17 * 60 && clock < 19 * 60);

function seededRng(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const round5 = (value) => Math.round(value / 5) * 5;

/** 外卖费：路程越远越贵，蛋糕和正餐加一点，雨天 ×1.3。 */
export function riderFee({ trip = 10, shop = null, rainy = false, extra = 0 } = {}) {
  const base = 60 + trip * 4 + (shop?.bonus || 0) + extra;
  return round5(base * (rainy ? 1.3 : 1));
}

/** 这一小时的抢单大厅。同一时段内结果固定（按日期和小时做种子）。 */
export function riderBoard(state, { rainy = false } = {}) {
  if (!riderOpenNow(state)) return [];
  const slot = riderBoardSlot(state);
  const rng = seededRng(`rider:${slot}`);
  const count = isPeak(Number(state.clockMinutes) || 0) ? 6 : 4;
  const taken = new Set(state.rider?.takenSlot === slot ? state.rider.taken : []);
  const active = new Set((state.rider?.active || []).map((order) => order.id));
  const orders = [];
  let idolUsed = false;
  for (let i = 0; i < count; i += 1) {
    const idol = !idolUsed && rng() < 0.22 ? pick(rng, RIDER_IDOL_CUSTOMERS) : null;
    const shop = idol ? riderShop(pick(rng, idol.shops)) : pick(rng, RIDER_SHOPS);
    let destId = idol ? idol.destId : pick(rng, DESTINATIONS);
    if (destId === shop.id) destId = 'outing_residential';
    const trip = travelMinutesBetween(shop.id, destId) || 5;
    const id = `${slot}-${i}`;
    const memo = idol ? idol.note : pick(rng, MEMOS);
    const order = {
      id,
      shopId: shop.id,
      destId,
      recipient: idol ? idol.name : `${pick(rng, SURNAMES)}${pick(rng, TITLES)}`,
      idol: Boolean(idol),
      items: pick(rng, shop.items),
      tags: [...shop.tags],
      trip,
      fee: riderFee({ trip, shop, rainy, extra: Math.floor(rng() * 4) * 5 }),
      note: memo,
    };
    if (idol) idolUsed = true;
    if (!taken.has(id) && !active.has(id)) orders.push(order);
  }
  return orders;
}

function withRider(state, patch) {
  return { ...state, rider: { ...state.rider, ...patch } };
}

export function registerRider(state, { name = '', vehicle = 'bike' } = {}) {
  const cleanName = String(name || '').trim().slice(0, 16);
  if (!cleanName) return { ok: false, reason: '请填写骑手昵称', state };
  if (!RIDER_VEHICLES[vehicle]) return { ok: false, reason: '请选择交通工具', state };
  const rider = {
    registered: true, name: cleanName, vehicle, registeredDay: state.day || 1, online: false,
    rating: 5, completed: 0, onTime: 0, late: 0, cancelled: 0, earnings: 0, takenSlot: '', taken: [], active: [],
  };
  return { ok: true, state: { ...state, rider }, summary: `注册成为初星速达骑手「${cleanName}」。` };
}

export function setRiderOnline(state, online) {
  if (!state.rider?.registered) return { ok: false, reason: '还没有注册骑手', state };
  return { ok: true, state: withRider(state, { online: Boolean(online) }) };
}

export function setRiderVehicle(state, vehicle) {
  if (!state.rider?.registered || !RIDER_VEHICLES[vehicle]) return { ok: false, reason: '无法更换交通工具', state };
  return { ok: true, state: withRider(state, { vehicle }) };
}

/** 抢单前的检查，界面用它决定按钮能不能点。 */
export function riderAcceptBlock(state) {
  const rider = state.rider;
  if (!rider?.registered) return '还没有注册骑手';
  if (!rider.online) return '先上线才能接单';
  if (!riderOpenNow(state)) return '现在不是接单时间';
  if ((rider.active || []).length >= RIDER_MAX_ACTIVE) return `最多同时配送 ${RIDER_MAX_ACTIVE} 单`;
  const need = RIDER_VEHICLES[rider.vehicle]?.energy || 12;
  if ((Number(state.energy) || 0) < need) return `体力不足（每单需要 ${need}）`;
  return '';
}

export function acceptRiderOrder(state, orderId, { rainy = false } = {}) {
  const block = riderAcceptBlock(state);
  if (block) return { ok: false, reason: block, state };
  const order = riderBoard(state, { rainy }).find((item) => item.id === orderId);
  if (!order) return { ok: false, reason: '这一单已经被别人抢走了', state };
  const shop = riderShop(order.shopId);
  const now = riderNow(state);
  const toShop = travelMinutesBetween(state.currentLocationId, order.shopId);
  const deadline = now + toShop + (shop?.prep || 5) + order.trip + 15;
  const slot = riderBoardSlot(state);
  const taken = state.rider.takenSlot === slot ? state.rider.taken : [];
  const next = withRider(state, {
    takenSlot: slot,
    taken: [...taken, order.id].slice(-20),
    active: [...state.rider.active, { ...order, acceptedAt: now, deadline, status: 'accepted' }],
  });
  return { ok: true, state: next, order, summary: `接下了${shop?.name || ''}的外卖单，限时 ${deadline - now} 分钟送到${riderPlaceLabel(order.destId)}。` };
}

/** 到店取餐。还没做好就在店里等一会儿（推进时间）。 */
export function pickupRiderOrder(state, orderId) {
  const order = state.rider?.active?.find((item) => item.id === orderId);
  if (!order || order.status !== 'accepted') return { ok: false, reason: '找不到这一单', state };
  if (state.currentLocationId !== order.shopId) return { ok: false, reason: `先去「${riderPlaceLabel(order.shopId)}」取餐`, state };
  const shop = riderShop(order.shopId);
  const wait = Math.max(0, order.acceptedAt + (shop?.prep || 5) - riderNow(state));
  const advanced = advanceFreeMinutes(state, wait);
  const next = withRider(advanced, {
    active: advanced.rider.active.map((item) => (item.id === orderId ? { ...item, status: 'picked' } : item)),
  });
  return { ok: true, state: next, waited: wait, summary: wait ? `在${shop?.name}等了 ${wait} 分钟，取到了餐。` : `在${shop?.name}取到了餐。` };
}

/** 送达：按时拿全额，超时只拿六成并扣评分。结算写进打工记录。 */
export function deliverRiderOrder(state, orderId) {
  const rider = state.rider;
  const order = rider?.active?.find((item) => item.id === orderId);
  if (!order) return { ok: false, reason: '找不到这一单', state };
  if (order.status !== 'picked') return { ok: false, reason: '还没取餐', state };
  if (state.currentLocationId !== order.destId) return { ok: false, reason: `先把餐送到「${riderPlaceLabel(order.destId)}」`, state };
  const vehicle = RIDER_VEHICLES[rider.vehicle] || RIDER_VEHICLES.bike;
  const late = riderNow(state) > order.deadline;
  const gross = late ? Math.round(order.fee * 0.6) : order.fee;
  const net = Math.max(0, gross - vehicle.cost);
  const shop = riderShop(order.shopId);
  const note = `${shop?.name || ''} → ${order.recipient}${late ? ' · 超时' : ''}`;
  const paid = finishPartTimeShift(state, { jobId: 'delivery', coins: net, energy: vehicle.energy, minutes: 2, note });
  const rating = Math.min(5, Math.max(1, (rider.rating || 5) + (late ? -0.15 : 0.02)));
  const next = withRider(paid, {
    active: rider.active.filter((item) => item.id !== orderId),
    completed: rider.completed + 1,
    onTime: rider.onTime + (late ? 0 : 1),
    late: rider.late + (late ? 1 : 0),
    earnings: rider.earnings + net,
    rating: Math.round(rating * 100) / 100,
  });
  const cost = vehicle.cost ? `，电费 -${vehicle.cost}` : '';
  return {
    ok: true, state: next, late, net, order,
    summary: late
      ? `把餐送到了${order.recipient}手上，但超时了：只拿到 ${gross} 币${cost}，评分下降。`
      : `准时送达！${order.recipient}收下了餐，配送费 +${gross} 币${cost}。`,
  };
}

export function cancelRiderOrder(state, orderId) {
  const rider = state.rider;
  if (!rider?.active?.some((item) => item.id === orderId)) return { ok: false, reason: '找不到这一单', state };
  const next = withRider(state, {
    active: rider.active.filter((item) => item.id !== orderId),
    cancelled: rider.cancelled + 1,
    rating: Math.round(Math.max(1, (rider.rating || 5) - 0.2) * 100) / 100,
  });
  return { ok: true, state: next, summary: '取消了一单配送，评分下降了。' };
}

/** 当前要去的地方：没取餐就去店里，取了餐就去收货地址。 */
export function riderOrderTarget(order) {
  return order?.status === 'picked' ? order.destId : order?.shopId;
}

export function riderLevel(completed = 0) {
  if (completed >= 20) return { name: '金牌骑手', next: 0 };
  if (completed >= 5) return { name: '正式骑手', next: 20 };
  return { name: '见习骑手', next: 5 };
}
