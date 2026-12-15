// Keep the original action controls as the only source of gameplay events.
export function createFreeHud({ onExit }) {
  const $ = (id) => document.getElementById(id);
  const root = document.querySelector('[data-free-mode]');
  const sheet = $('freeSheet');
  const viewToggle = () => document.querySelector('.beat-view-tools:not([hidden]) .beat-view-toggle');

  function close() {
    sheet.close();
  }

  function open(id) {
    for (const panel of sheet.querySelector('.sheet-body').children) panel.hidden = panel.id !== id;
    $('freeSheetTitle').textContent = $(id).dataset.title;
    const toggle = viewToggle();
    $('freeViewBtn').hidden = !toggle;
    if (toggle) $('freeViewBtn').lastChild.textContent = toggle.textContent;
    sheet.showModal();
    sheet.querySelector('.sheet-body').scrollTop = 0;
  }

  for (const button of root.querySelectorAll('[data-sheet]')) {
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', () => open(button.dataset.sheet));
  }
  // Close before opening a nested game screen so the modal does not block it.
  sheet.addEventListener('click', (event) => {
    const button = event.target.closest('button, a');
    if (event.target === sheet || (button && button.id !== 'freeGuideToggle')) close();
    if (button?.dataset.shortcut) $(button.dataset.shortcut).click();
  }, true);
  $('freeViewBtn').addEventListener('click', () => viewToggle()?.click());

  function show(mode) {
    close();
    root.dataset.freeMode = mode;
  }
  function chat() {
    show('chat');
    $('chatInput').focus();
  }
  $('freeTalkBtn').addEventListener('click', chat);
  $('freeStoryChat').addEventListener('click', chat);
  $('freeExploreBtn').addEventListener('click', onExit);

  function note(label, title, detail, action, target) {
    $('freeNoteLabel').textContent = '今日手帖　/　' + label;
    $('freeNoteTitle').textContent = title;
    $('freeNoteDetail').textContent = detail;
    const go = $('freeNoteGo');
    go.disabled = Boolean(target.disabled);
    go.querySelector('span').textContent = target.disabled ? target.textContent : action;
    go.onclick = typeof target === 'function' ? target : () => target.click();
  }

  function refresh({ present, compIds, song, destination }) {
    const first = present.find((person) => compIds.has(person.idolId)) || present[0];
    const who = $('freeWho');
    who.hidden = !first;
    $('freeInteractBtn').hidden = !first;
    $('freeTalkBtn').querySelector('span').textContent = first ? '交谈' : '自由输入';
    if (first) {
      who.querySelector('span').textContent = compIds.has(first.idolId) ? '同行中' : '在场';
      who.querySelector('b').textContent = first.name + (present.length > 1 ? ' 等 ' + present.length + ' 人' : '');
    }
    const quests = $('freeQuestActionBar');
    const card = quests.querySelector('[data-debut]') || quests.firstElementChild;
    if (card?.dataset.song) {
      note('主打歌', card.dataset.song, card.dataset.detail, card.dataset.action, card.querySelector('button'));
    } else if (card) {
      note(card.hasAttribute('data-debut') ? '初次公演' : '此处任务',
        card.querySelector('strong')?.textContent || '有新的剧情可以推进',
        card.querySelector('div')?.textContent || '选择下一步行动。', '查看行动', $('freeActionBtn'));
    } else if ($('freeSleepBtn').classList.contains('is-suggested')) {
      note('休息', '今天辛苦了', '回制作人公寓休息，明天恢复体力。', '回公寓休息', $('freeSleepBtn'));
    } else if (song) {
      note('主打歌', song.title, song.detail, song.action, song.run);
    } else if (first) {
      note('校园日常', '和' + (first.entry.short || first.name) + '打个招呼吧',
        '可以邀请她同行，也可以送礼或拍照。', '看看互动', $('freeInteractBtn'));
    } else {
      note('校园探索', '去见见学园里的偶像', destination() || '在学园地图上查看大家的位置。', '打开地图', $('freePlaceChip'));
    }
  }

  return { show, open, close, chat, refresh, get mode() { return root.dataset.freeMode; } };
}
