import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applySongPractice,
  buildSongScenePrompt,
  extractSongNote,
  freeSongContextLine,
  freeSongStatus,
  makeSongDemo,
  milestoneSections,
  normalizeFreeSong,
  parseLyrics,
  practiceSections,
  recordSongScene,
  signatureSongTitle,
  songMasteryCap,
} from '../sandbox/sandbox-free-song.js';
import {
  buildFreeSandboxContext,
  createFreeSandboxState,
  normalizeFreeSandboxState,
  practiceSignatureSong,
  produceSongDemo,
} from '../sandbox/sandbox-free-core.js';

// Made-up lines in the lyrics file format (real lyrics stay in the local, gitignored lyrics/ folder).
const SAMPLE = `# テストの歌
# 藤田琴音（fktn）
# 段落标记：Genius

【Intro】
はじまりの合図

【Verse 1】
朝の窓を開けて
まだ眠い街を見る

【Pre-Chorus】
胸の奥がざわめく

【Chorus】
走れ 走れ 光のほうへ
転んでも笑っていよう

【Instrumental Interlude】

【Bridge】
ひとりじゃないと知った夜

【Chorus】
走れ 走れ 明日のほうへ
`;

const kotone = (song) => ({ idolId: 'fktn', name: '藤田琴音', short: '琴音', isProduced: true, affection: 40, bond: 30, stats: { Vo: 60, Da: 60, Vi: 60 }, song });

test('主打歌是她的 Solo 1，和 3D Live 同一首', () => {
  assert.equal(signatureSongTitle('fktn'), '世界一可愛い私');
  assert.equal(signatureSongTitle('ttmr'), 'Luna say maybe');
});

test('歌词文件：段落标记、跳过间奏，按练习节点挑段落', () => {
  const lyrics = parseLyrics(SAMPLE);
  assert.equal(lyrics.title, 'テストの歌');
  assert.deepEqual(lyrics.sections.map((s) => s.label), ['Intro', 'Verse 1', 'Pre-Chorus', 'Chorus', 'Bridge', 'Chorus']);
  assert.deepEqual(milestoneSections(lyrics, 34).map((s) => s.label), ['Verse 1', 'Pre-Chorus']);
  assert.deepEqual(milestoneSections(lyrics, 67).map((s) => s.label), ['Chorus']);
  assert.deepEqual(milestoneSections(lyrics, 100).map((s) => s.label), ['Bridge']);
  assert.equal(parseLyrics(''), null);
});

test('四步：交歌词 → Demo → 练习（节点停住）→ 完美', () => {
  let song = normalizeFreeSong();
  assert.equal(freeSongStatus(kotone(song)).step, 'give_lyrics');
  assert.equal(makeSongDemo(song, { arrangement: 'piano', tempo: 'mid', mood: 'tender' }).ok, false, 'lyrics first');

  song = recordSongScene(song, 'lyrics', { day: 2, note: '她最在意“转んでも笑っていよう”这句' });
  assert.equal(freeSongStatus(kotone(song)).step, 'make_demo');
  assert.equal(makeSongDemo(song, { arrangement: 'piano', tempo: 'mid' }).ok, false, 'all three choices');
  song = makeSongDemo(song, { arrangement: 'piano', tempo: 'slow', mood: 'tender', day: 2 }).song;
  assert.equal(freeSongStatus(kotone(song)).step, 'listen_demo');
  song = recordSongScene(song, 'demo', { day: 3, note: '放慢以后副歌像在对自己说话' });
  assert.equal(freeSongStatus(kotone(song)).step, 'practice');

  // 60+60+60 = 180 → +3, so 15 per practice; stops at 34 until the scene is watched.
  let res = applySongPractice(kotone(song));
  assert.equal(res.gain, 15);
  res = applySongPractice(kotone(res.song));
  res = applySongPractice(kotone(res.song));
  assert.equal(res.song.mastery, 34);
  assert.equal(res.milestone, 34);
  song = res.song;
  assert.equal(freeSongStatus(kotone(song)).step, 'milestone');
  assert.equal(applySongPractice(kotone(song)).ok, false);
  song = recordSongScene(song, 'milestone', { milestone: 34, note: '主歌原来是在写出道前的自己' });
  assert.equal(songMasteryCap(song), 67);
  song = { ...song, mastery: 67 };
  song = recordSongScene(song, 'milestone', { milestone: 67 });
  song = { ...song, mastery: 100 };
  assert.equal(freeSongStatus(kotone(song)).step, 'milestone');
  song = recordSongScene(song, 'milestone', { milestone: 100 });
  assert.equal(freeSongStatus(kotone(song)).step, 'ready');
  assert.equal(song.notes.length, 3);

  song = recordSongScene(song, 'debut');
  assert.equal(freeSongStatus(kotone(song)).step, 'debuted');
});

test('每次练习 +12～17：随三维成长，羁绊帮助也算在上限里；涨满时每个节点正好两次', () => {
  const fresh = () => ({ stage: 'practice', mastery: 0, milestonesSeen: [], demo: { arrangement: 'band', tempo: 'fast', mood: 'passion' } });
  const at = (song, stat) => ({ ...kotone(song), stats: { Vo: stat, Da: stat, Vi: stat } });
  const gain = (stat, perk = 0) => applySongPractice(at(fresh(), stat), perk).gain;
  assert.deepEqual([0, 60, 80, 100, 500].map((stat) => gain(stat)), [12, 15, 16, 17, 17]);
  assert.equal(gain(0, 5), 17);
  assert.equal(gain(500, 5), 17);

  let song = fresh();
  for (const milestone of [34, 67, 100]) {
    song = applySongPractice(at(song, 100)).song;
    const res = applySongPractice(at(song, 100));
    assert.equal(res.milestone, milestone);
    song = recordSongScene(res.song, 'milestone', { milestone });
  }
});

test('剧情提示词围绕歌词：引用规则、之前的理解、Demo 和练习段落', () => {
  const lyrics = parseLyrics(SAMPLE);
  const first = buildSongScenePrompt({ kind: 'lyrics', entry: kotone(normalizeFreeSong()), lyrics, background: 'bg', placeLabel: '制作人科教室', clockText: '16:00' });
  assert.match(first, /第一次读/);
  assert.match(first, /至少引用 3 句/);
  assert.match(first, /朝の窓を開けて/);
  assert.match(first, /<song_note>/);

  const song = { stage: 'practice', mastery: 67, milestonesSeen: [34], demo: { arrangement: 'strings', tempo: 'slow', mood: 'lonely' }, notes: [{ kind: 'demo', day: 3, text: '副歌像在对自己说话' }] };
  const practice = buildSongScenePrompt({ kind: 'milestone', milestone: 67, entry: kotone(song), lyrics, background: 'bg', placeLabel: '声乐教室', clockText: '17:00', relationLine: '  她现在对制作人的态度：信任' });
  assert.match(practice, /练习进度 67%/);
  assert.match(practice, /走れ 走れ 光のほうへ/);
  assert.doesNotMatch(practice, /朝の窓を開けて/, 'only the chorus is in focus at 67%');
  assert.match(practice, /弦乐抒情/);
  assert.match(practice, /副歌像在对自己说话/);
  assert.match(practice, /她和制作人现在的关系/);

  const noLyrics = buildSongScenePrompt({ kind: 'demo', entry: kotone({ ...song, stage: 'demo_made' }), lyrics: null, background: 'bg', placeLabel: 'x', clockText: 'x' });
  assert.match(noLyrics, /不要编造任何具体歌词/);

  const debut = buildSongScenePrompt({ kind: 'debut', entry: kotone(song), lyrics, background: 'off', placeLabel: '后台', clockText: '18:00' });
  assert.match(debut, /background 固定为 off/);
  assert.match(debut, /只写到登台前/);
  assert.match(debut, /绝对不要写：她站上舞台之后的画面、演唱、观众的反应/);
  assert.match(debut, /10 到 16 个 <beat>/);
  assert.deepEqual(extractSongNote('<beat>a</beat>\n<song_note>她终于唱出了自己的版本</song_note>'), { note: '她终于唱出了自己的版本', script: '<beat>a</beat>' });
});

test('平时练一次：短剧情，只落在当前进度的那一段，不推进步骤', () => {
  const lyrics = parseLyrics(SAMPLE);
  assert.deepEqual([0, 20, 50, 99, 100].map((m) => practiceSections(lyrics, m)[0].label), ['Intro', 'Verse 1', 'Chorus', 'Chorus', 'Chorus']);
  assert.deepEqual(practiceSections(null, 20), []);
  const song = { stage: 'practice', mastery: 20, milestonesSeen: [], demo: { arrangement: 'piano', tempo: 'mid', mood: 'tender' } };
  const prompt = buildSongScenePrompt({ kind: 'practice', entry: kotone(song), lyrics, background: 'bg', placeLabel: '声乐教室', clockText: '17:00' });
  assert.match(prompt, /6 到 10 个 <beat>/);
  assert.match(prompt, /至少引用 1 句/);
  assert.match(prompt, /朝の窓を開けて/);
  assert.doesNotMatch(prompt, /走れ 走れ/);
  const after = recordSongScene(song, 'practice', { note: '第一句要像刚醒来那样轻' });
  assert.equal(after.mastery, 20);
  assert.equal(after.stage, 'practice');
  assert.equal(after.notes.length, 1);
});

test('沙盒里：做 Demo 花钱花时间，练习要在课程教室、她在场、有体力', () => {
  let state = createFreeSandboxState({ startMode: 'picked', initialIdolId: 'fktn' });
  assert.equal(state.roster.fktn.song.stage, 'none');
  state.roster.fktn.song = recordSongScene(state.roster.fktn.song, 'lyrics');
  const coins = state.coins;
  const demo = produceSongDemo(state, 'fktn', { arrangement: 'synth', tempo: 'fast', mood: 'playful' });
  assert.equal(demo.ok, true);
  assert.equal(demo.state.coins, coins - 300);
  assert.equal(demo.state.clockMinutes - state.clockMinutes, 90);
  state = demo.state;
  state.roster.fktn.song = recordSongScene(state.roster.fktn.song, 'demo');

  const away = practiceSignatureSong({ ...state, currentLocationId: 'school_cafeteria' }, 'fktn', { presentIdolIds: ['fktn'] });
  assert.match(away.reason, /教室/);
  const alone = practiceSignatureSong({ ...state, currentLocationId: 'vocal_room' }, 'fktn', { presentIdolIds: [] });
  assert.match(alone.reason, /不在这里/);
  const tired = practiceSignatureSong({ ...state, currentLocationId: 'vocal_room', energy: 5 }, 'fktn', { presentIdolIds: ['fktn'] });
  assert.match(tired.reason, /体力/);
  const ok = practiceSignatureSong({ ...state, currentLocationId: 'vocal_room', energy: 100 }, 'fktn', { presentIdolIds: ['fktn'] });
  assert.equal(ok.ok, true);
  assert.ok(ok.state.roster.fktn.song.mastery > 0);
  assert.equal(ok.state.energy, 80);

  // Saved and loaded, and the chat context knows where the song stands.
  const loaded = normalizeFreeSandboxState(JSON.parse(JSON.stringify(ok.state)));
  assert.equal(loaded.roster.fktn.song.mastery, ok.state.roster.fktn.song.mastery);
  const line = freeSongContextLine(loaded.roster.fktn);
  assert.match(line, /主打歌《世界一可愛い私》：正在练习/);
  const context = buildFreeSandboxContext({ ...loaded, currentLocationId: 'vocal_room', companions: [{ idolId: 'fktn' }] });
  assert.match(context, /主打歌《世界一可愛い私》/);
});
