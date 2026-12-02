/**
 * 场景组：地图上点一个地方，等于选了一组场景（比如特殊教室 = 入口大厅、舞蹈练习室、
 * 声乐练习室、视觉训练室……）。AI 在这组里挑剧情发生的场景，剧情中也可以换场景。
 * 不属于任何场景组的地点自成一组，只有一个场景。
 *
 * 本模块只放纯函数，不碰 DOM。
 */
import { resolveBeatBackgroundAsset } from '../beat-background-assets.js?v=20261108-chat-clock-v1';
import { getSandboxLocation, locationAreaFor, sandboxLocationBackground } from './sandbox-world.js?v=20261125-scenes-v2';

/** { id, label, entryId, scenes: [{ locationId, label, background, description }] } */
export function sceneGroupFor(locationId) {
  const location = getSandboxLocation(locationId);
  const area = locationAreaFor(location.id);
  if (!area || area.openMap || !area.places.length) {
    return {
      id: location.id,
      label: location.label,
      entryId: location.id,
      scenes: [{ locationId: location.id, label: location.label, background: location.background, description: location.description }],
    };
  }
  const scenes = area.places.map((place) => {
    const scene = getSandboxLocation(place.locationId);
    return { locationId: scene.id, label: place.label || scene.label, background: scene.background, description: scene.description };
  });
  return { id: area.id, label: area.label, entryId: scenes[0].locationId, scenes };
}

export function sameSceneGroup(left, right) {
  if (!left || !right) return false;
  return sceneGroupFor(left).id === sceneGroupFor(right).id;
}

function familyOf(value) {
  const asset = resolveBeatBackgroundAsset(value);
  return asset.matched ? asset.family : '';
}

/** 每个场景这个时间该用的 background 值。 */
export function sceneChoices(group, { minutes = 8 * 60, currentId = '' } = {}) {
  return (group?.scenes || []).map((scene) => ({
    ...scene,
    value: sandboxLocationBackground(scene.locationId, minutes),
    current: scene.locationId === currentId,
  }));
}

/** 把 AI 写的 background（值、别名、地点名、地点 ID 都认）对回场景组里的一个场景。 */
export function matchScene(value, choices = []) {
  const key = String(value || '').trim();
  if (!key) return null;
  const direct = choices.find((scene) => [scene.value, scene.background, scene.locationId, scene.label].includes(key));
  if (direct) return direct;
  const family = familyOf(key);
  if (!family) return null;
  return choices.find((scene) => familyOf(scene.background) === family) || null;
}

/**
 * 把剧本里每个 beat 的 background 限制在场景组内：认得的换成标准值，
 * 认不得或没写的沿用上一个 beat 的场景（第一个 beat 用 startId）。
 * 返回 { script, lastLocationId, visited }。
 */
export function confineScriptToScenes(script, group, { minutes = 8 * 60, startId = '' } = {}) {
  const choices = sceneChoices(group, { minutes });
  if (!choices.length) return { script: String(script || ''), lastLocationId: startId, visited: [] };
  let current = choices.find((scene) => scene.locationId === startId) || choices[0];
  const visited = [];
  const next = String(script || '').replace(/<beat\b([^>]*)>/g, (tag, attrs) => {
    const match = attrs.match(/\sbackground="([^"]*)"/);
    const found = match ? matchScene(match[1], choices) : null;
    if (found) current = found;
    if (visited.at(-1) !== current.locationId) visited.push(current.locationId);
    const updated = match
      ? attrs.replace(match[0], ` background="${current.value}"`)
      : `${attrs} background="${current.value}"`;
    return `<beat${updated}>`;
  });
  return { script: next, lastLocationId: current.locationId, visited };
}

/** 偶像各自在场景组的哪个场景。people 是 sandboxPeopleHere 的结果，按场景分好。 */
export function describeWhereabouts(rows = []) {
  return rows
    .filter((row) => row?.name && row.sceneLabel)
    .map((row) => `${row.name}在${row.sceneLabel}${row.activity ? `（${row.activity}）` : ''}`)
    .join('；');
}
