import test from 'node:test';
import assert from 'node:assert/strict';

import { CALENDAR_MONTH, STAGE_MILESTONES, calendarView } from '../sandbox/sandbox-calendar.js';
import { createDayFlip, dayFlipDate, dayFlipPage } from '../sandbox/sandbox-day-flip.js';

test('day 1 is April 10 (Thursday), matching the calendar panel', () => {
  const page = dayFlipDate(1);
  assert.equal(page.month, CALENDAR_MONTH.month);
  assert.equal(page.date, CALENDAR_MONTH.startDate);
  assert.equal(page.weekdayLabel, '星期四');
  assert.equal(page.label, '4月10日（四）');
});

test('weekdays agree with the calendar grid for every stage day', () => {
  const view = calendarView({ day: 1 });
  const cells = view.weeks.flat().filter((cell) => !cell.blank && cell.day >= 1);
  for (const cell of cells) {
    const page = dayFlipDate(cell.day);
    assert.equal(page.date, cell.date, `day ${cell.day}`);
    assert.equal(page.weekday, cell.weekday, `day ${cell.day}`);
  }
});

test('dates roll over into May after April 30', () => {
  const page = dayFlipDate(22);
  assert.equal(page.month, 5);
  assert.equal(page.date, 1);
  assert.equal(page.monthName, 'MAY');
});

test('milestone days name the scheduled event and its slot', () => {
  for (const milestone of STAGE_MILESTONES) {
    const page = dayFlipPage({ day: milestone.day, idolId: '藤田琴音' });
    assert.equal(page.activity.kind, milestone.id);
    assert.equal(page.activity.title, milestone.label);
    assert.match(page.activity.detail, milestone.id === 'exam' ? /^上午/ : /^傍晚/);
  }
  assert.equal(dayFlipPage({ day: 10 }).countdown, '就是今天！');
});

test('rest days and ordinary days get sensible defaults', () => {
  const rest = dayFlipPage({ day: 5, idolId: '藤田琴音' });
  assert.equal(rest.activity.kind, 'rest');
  assert.match(rest.activity.detail, /琴音/);
  const normal = dayFlipPage({ day: 2 });
  assert.equal(normal.activity.kind, 'normal');
  assert.equal(normal.activity.title, '日常育成');
  assert.equal(normal.countdown, '距期中考试还有 4 天');
  const later = dayFlipPage({ day: 12 });
  assert.equal(later.activity.kind, 'free');
  assert.equal(later.countdown, '');
});

test('today condition is attached when given', () => {
  const page = dayFlipPage({ day: 3 }, 3, { condition: { icon: '☔', title: '雨天' } });
  assert.deepEqual(page.condition, { icon: '☔', title: '雨天' });
  assert.match(page.ariaLabel, /雨天/);
  assert.equal(dayFlipPage({ day: 3 }, 3, { condition: null }).condition, null);
});

test('createDayFlip without a DOM host is a harmless no-op', async () => {
  const flip = createDayFlip(null);
  assert.equal(flip.active, false);
  await flip.play(null, dayFlipPage({ day: 2 }));
  flip.skip();
});
