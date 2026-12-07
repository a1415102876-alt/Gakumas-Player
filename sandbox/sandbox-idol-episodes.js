// 担当开场和琴音一样：不播放本地第一话，由 AI 写成。
// 嵌在 SillyTavern 里时，playProduceOpening 会走 bridge.send → sandboxStoryPrompt。
// 之后的羁绊剧情仍由 requestSceneBeat 单独生成，不读这里。

export const IDOL_EPISODES = Object.freeze({});

export function idolEpisode() {
  return null;
}

export function idolEpisodeUrl() {
  return '';
}

/** 开场不再有本地剧本。 */
export async function loadIdolEpisodeScript() {
  return '';
}
