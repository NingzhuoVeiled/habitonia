import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    CARD_DAYS,
    CARD_STATE,
    CARD_VERSION,
    buildFriendCard,
    cardFingerprint,
    lastSeven,
    parseFriendCard,
    previewCard,
    staleDays,
} from '../web/core/friend-card.mjs';

const TODAY = '2026-12-01';

function sample(overrides = {}) {
    return buildFriendCard({
        name: '  Ning  ',
        today: TODAY,
        xp: 2500,
        dims: [
            { name: '肉身', xp: 420 },
            { name: '韧性', xp: 0 },
        ],
        habits: [
            { name: 'study 1h', soul: '智慧', annotation: 'private', mood: 5 },
            { name: 'run', notes: 'private' },
        ],
        stateFor: (habit, date) =>
            habit.name === 'study 1h'
                ? date === '2026-11-20'
                    ? CARD_STATE.REST
                    : CARD_STATE.DONE
                : date === '2026-11-19'
                  ? CARD_STATE.MISSED
                  : CARD_STATE.UNKNOWN,
        streakFor: (habit) => (habit.name === 'study 1h' ? 12 : 0),
        updated: '2026-12-01T12:00:00.000Z',
        ...overrides,
    });
}

test('buildFriendCard：14 天、最后一天是今天，状态和连击按习惯写入', () => {
    const card = sample();

    assert.equal(card.v, CARD_VERSION);
    assert.equal(card.name, 'Ning');
    assert.equal(card.xp, 2500);
    assert.equal(card.updated, '2026-12-01T12:00:00.000Z');
    assert.equal(card.days.length, CARD_DAYS);
    assert.equal(card.days[0], '2026-11-18');
    assert.equal(card.days.at(-1), TODAY);

    assert.deepEqual(card.dims, [
        { name: '肉身', xp: 420 },
        { name: '韧性', xp: 0 },
    ]);

    assert.equal(card.habits.length, 2);
    assert.equal(card.habits[0].name, 'study 1h');
    assert.equal(card.habits[0].soul, '智慧');
    assert.equal(card.habits[0].states.length, CARD_DAYS);
    assert.equal(card.habits[0].states[2], CARD_STATE.REST); // 11-20
    assert.equal(card.habits[0].streak, 12);
    assert.equal(card.habits[1].name, 'run');
    assert.equal(card.habits[1].soul, '');
    assert.equal(card.habits[1].states[1], CARD_STATE.MISSED); // 11-19
    assert.equal(card.habits[1].states[0], CARD_STATE.UNKNOWN);
    assert.deepEqual(card.today, { date: TODAY, tasks: [] });
});

test('buildFriendCard：只保留白名单字段，不带定义、心情、备注、token', () => {
    const card = sample();
    const json = JSON.stringify(card);

    assert.deepEqual(Object.keys(card).sort(), [
        'days',
        'dims',
        'habits',
        'name',
        'today',
        'updated',
        'v',
        'xp',
    ]);
    assert.deepEqual(Object.keys(card.habits[0]).sort(), [
        'name',
        'soul',
        'states',
        'streak',
    ]);
    for (const leaked of ['private', 'annotation', 'mood', 'notes', 'secret', 'token']) {
        assert.ok(!json.includes(leaked), `卡片不该包含 ${leaked}`);
    }
});

test('buildFriendCard：名称为空、经验负数、未知状态和乱连击都会被规整', () => {
    const card = buildFriendCard({
        name: '   ',
        today: TODAY,
        xp: -50,
        dims: [{ name: '肉身', xp: -10 }, { name: '', xp: 20 }],
        habits: [{ name: 'a' }],
        stateFor: () => 99,
        streakFor: () => -3,
    });

    assert.equal(card.name, 'Friend');
    assert.equal(card.xp, 0);
    assert.deepEqual(card.dims, [{ name: '肉身', xp: 0 }]);
    assert.equal(card.habits[0].states[0], CARD_STATE.UNKNOWN);
    assert.equal(card.habits[0].streak, 0);
});

test('parseFriendCard：对象和 JSON 文本都能读，并做字段归一', () => {
    const card = sample();
    const parsed = parseFriendCard(JSON.stringify(card));

    assert.deepEqual(parsed, card);

    const loose = parseFriendCard({
        v: 1,
        name: '  A  ',
        updated: '2026-12-01T00:00:00.000Z',
        xp: '120',
        dims: [{ name: ' 肉身 ', xp: '40' }],
        days: ['2026-11-30', '2026-12-01'],
        habits: [{ name: ' x ', states: [1, 0], streak: '7' }],
    });
    assert.equal(loose.name, 'A');
    assert.equal(loose.xp, 120);
    assert.deepEqual(loose.dims, [{ name: '肉身', xp: 40 }]);
    assert.equal(loose.habits[0].name, 'x');
    assert.equal(loose.habits[0].streak, 7);
});

test('好友卡：今日各维 XP 往返，旧卡没有 today / soul 也能读', () => {
    const card = buildFriendCard({
        name: 'A',
        today: TODAY,
        xp: 100,
        dims: [{ name: '肉身', xp: 40 }],
        habits: [{ name: 'run', soul: '肉身' }],
        stateFor: () => CARD_STATE.DONE,
        todayTasks: [
            { name: '肉身', xp: 10 },
            { name: '智慧', xp: 0 },
            { name: '', xp: 5 },
        ],
    });

    assert.deepEqual(card.today, {
        date: TODAY,
        tasks: [{ name: '肉身', xp: 10 }],
    });
    assert.equal(card.habits[0].soul, '肉身');

    const parsed = parseFriendCard(JSON.stringify(card));
    assert.deepEqual(parsed, card);

    const old = parseFriendCard({
        v: 1,
        name: 'B',
        updated: '2026-12-01T00:00:00.000Z',
        xp: 0,
        dims: [],
        days: [TODAY],
        habits: [{ name: 'h', states: [1], streak: 0 }],
    });
    assert.equal(old.today, undefined);
    assert.equal(old.habits[0].soul, '');
});

test('parseFriendCard：坏版本 / 长度不齐 / 非法状态 / 非法日期都拒绝', () => {
    const card = sample();
    const bad = [
        { ...card, v: 2 },
        { ...card, habits: [{ ...card.habits[0], states: [1, 0] }] },
        { ...card, habits: [{ ...card.habits[0], states: card.habits[0].states.map(() => 9) }] },
        { ...card, days: ['2026-13-01', ...card.days.slice(1)] },
        { ...card, days: [] },
        { ...card, name: 'x'.repeat(100) },
        { ...card, dims: Array.from({ length: 20 }, () => ({ name: 'd', xp: 0 })) },
        { ...card, habits: Array.from({ length: 60 }, (_, i) => ({ name: `h${i}`, states: card.habits[0].states, streak: 0 })) },
        { ...card, days: [...card.days].reverse() },
        { ...card, xp: 'a lot' },
        { ...card, today: 'x' },
        { ...card, today: { date: '2026-13-01', tasks: [] } },
        { ...card, today: { date: TODAY, tasks: [{ name: 'a', xp: -1 }] } },
        {
            ...card,
            today: {
                date: TODAY,
                tasks: Array.from({ length: 13 }, () => ({ name: 'd', xp: 1 })),
            },
        },
    ];

    for (const value of bad) {
        assert.throws(() => parseFriendCard(value));
    }
    assert.throws(() => parseFriendCard('not json'));
    assert.throws(() => parseFriendCard(null));
});

test('lastSeven：从 14 天里取最后 7 天，连击原样保留', () => {
    const card = sample();
    const week = lastSeven(card);

    assert.equal(week.days.length, 7);
    assert.equal(week.days[0], card.days[7]);
    assert.equal(week.days.at(-1), TODAY);
    assert.deepEqual(week.rows[0], {
        name: 'study 1h',
        states: card.habits[0].states.slice(-7),
        streak: 12,
    });

    const short = parseFriendCard({
        ...card,
        days: card.days.slice(-3),
        habits: card.habits.map((h) => ({ ...h, states: h.states.slice(-3) })),
    });
    assert.equal(lastSeven(short).days.length, 3);
});

test('cardFingerprint：忽略 updated，经验或状态变化会变', () => {
    const a = sample();
    const b = parseFriendCard({ ...a, updated: '2027-01-01T00:00:00.000Z' });
    const c = parseFriendCard({ ...a, xp: 2600 });
    const d = parseFriendCard({
        ...a,
        habits: a.habits.map((h, i) =>
            i === 0 ? { ...h, states: h.states.map(() => 0) } : h,
        ),
    });

    assert.equal(cardFingerprint(a), cardFingerprint(b));
    assert.notEqual(cardFingerprint(a), cardFingerprint(c));
    assert.notEqual(cardFingerprint(a), cardFingerprint(d));
});

test('previewCard：只留名字、经验、维度和更新时间，不含习惯与日期', () => {
    const preview = previewCard(sample());

    assert.deepEqual(Object.keys(preview).sort(), [
        'dims',
        'name',
        'updated',
        'v',
        'xp',
    ]);
    assert.equal(preview.name, 'Ning');
    assert.equal(preview.habits, undefined);
    assert.equal(preview.days, undefined);
});

test('staleDays：按更新日期算天数差，未来和坏时间算 0', () => {
    const card = sample();
    assert.equal(staleDays(card, '2026-12-01'), 0);
    assert.equal(staleDays(card, '2026-12-04'), 3);
    assert.equal(staleDays(card, '2026-11-30'), 0);
    assert.equal(staleDays({ ...card, updated: 'nope' }, '2026-12-01'), 0);
});

test('week：可选字段，解析和指纹都保留', () => {
    const card = sample({ week: { xp: 95 } });
    assert.deepEqual(card.week, { xp: 95 });
    assert.deepEqual(parseFriendCard(card).week, { xp: 95 });

    const without = sample();
    assert.equal(without.week, undefined);
    assert.equal(parseFriendCard(without).week, undefined);

    const changed = parseFriendCard({ ...card, week: { xp: 96 } });
    assert.notEqual(cardFingerprint(card), cardFingerprint(changed));
});
