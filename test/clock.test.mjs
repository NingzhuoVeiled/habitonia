import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    DEFAULT_EARLY_TARGET,
    clockMinutes,
    clockOf,
    earlyDecision,
    isOnTime,
    minutesText,
    nightText,
    nightValue,
    normalizeClock,
    nowClock,
    sleepDuration,
    wakeNightValue,
} from '../web/core/clock.mjs';

test('normalizeClock：补零、去掉空格，非法值返回空串', () => {
    assert.equal(normalizeClock('7:5'), '07:05');
    assert.equal(normalizeClock(' 07:05 '), '07:05');
    assert.equal(normalizeClock('0:00'), '00:00');
    assert.equal(normalizeClock('23:59'), '23:59');

    assert.equal(normalizeClock('24:00'), '');
    assert.equal(normalizeClock('7:60'), '');
    assert.equal(normalizeClock('7点'), '');
    assert.equal(normalizeClock(''), '');
    assert.equal(normalizeClock(null), '');
});

test('nowClock：用传入的本地时间生成 HH:MM', () => {
    assert.equal(nowClock(new Date(2026, 11, 4, 7, 5)), '07:05');
    assert.equal(nowClock(new Date(2026, 11, 4, 23, 59)), '23:59');
    assert.equal(nowClock(new Date(2026, 11, 4, 0, 0)), '00:00');
});

test('isOnTime：不晚于目标算准时', () => {
    assert.equal(isOnTime('07:12', '07:30'), true);
    assert.equal(isOnTime('07:30', '07:30'), true);
    assert.equal(isOnTime('07:31', '07:30'), false);
    assert.equal(isOnTime('', '07:30'), false);
    assert.equal(isOnTime('06:00', ''), true); // 空目标回落到 07:30
    assert.equal(DEFAULT_EARLY_TARGET, '07:30');
});

test('clockOf：从日志行 token 里读起床/睡觉时间', () => {
    assert.deepEqual(
        clockOf({
            tokens: [
                { key: 'wake', value: '07:12' },
                { key: 'sleep', value: '23:40' },
            ],
        }),
        { wake: '07:12', sleep: '23:40', late: false },
    );
    assert.deepEqual(clockOf({ tokens: [] }), {
        wake: '',
        sleep: '',
        late: false,
    });
    assert.deepEqual(clockOf(null), { wake: '', sleep: '', late: false });
});

test('clockOf：late 标记表示过了午夜才睡', () => {
    const read = (value) =>
        clockOf({
            tokens: [
                { key: 'wake', value: '07:30' },
                { key: 'sleep', value: '01:00' },
                { key: 'late', value },
            ],
        }).late;
    assert.equal(read('yes'), true);
    assert.equal(read('on'), true);
    assert.equal(read('1'), true);
    assert.equal(read('no'), false);
    assert.equal(read(''), false);
});

test('earlyDecision：按目标时间决定勾选还是晚点', () => {
    const habits = [
        { name: 'get up', early: true, earlyTarget: '07:30' },
        { name: 'run', early: true, earlyTarget: '06:30' },
        { name: 'study', early: false },
    ];
    assert.deepEqual(earlyDecision(habits, '06:45'), {
        checked: ['get up'],
        late: [{ name: 'run', target: '06:30' }],
    });
    assert.deepEqual(earlyDecision(habits, '08:00'), {
        checked: [],
        late: [
            { name: 'get up', target: '07:30' },
            { name: 'run', target: '06:30' },
        ],
    });
    assert.deepEqual(earlyDecision(habits, ''), { checked: [], late: [] });
});

test('clockMinutes / minutesText：时间与分钟数互转', () => {
    assert.equal(clockMinutes('00:00'), 0);
    assert.equal(clockMinutes('07:12'), 432);
    assert.equal(clockMinutes('23:59'), 1439);
    assert.equal(clockMinutes('7:5'), 425);
    assert.equal(clockMinutes('24:00'), null);
    assert.equal(clockMinutes(''), null);

    assert.equal(minutesText(0), '00:00');
    assert.equal(minutesText(432), '07:12');
    assert.equal(minutesText(1440), '00:00');
    assert.equal(minutesText(1470), '00:30');
    assert.equal(minutesText(-10), '23:50');
    assert.equal(minutesText(Number.NaN), '');
});

test('nightValue / nightText：晚上的时间在凌晨上面，能还原成时刻', () => {
    assert.equal(nightValue('23:40'), 700);
    assert.equal(nightValue('00:30'), 750);
    assert.equal(nightValue('07:00'), 1140);
    assert.equal(nightValue(''), null);

    assert.equal(nightText(700), '23:40');
    assert.equal(nightText(750), '00:30');
    assert.equal(nightText(1152), '07:12');
    assert.equal(nightText(Number.NaN), '');
});

test('wakeNightValue：中午前和夜轴一致，过了中午继续往下排', () => {
    assert.equal(wakeNightValue('07:12'), nightValue('07:12'));
    assert.equal(wakeNightValue('11:59'), nightValue('11:59'));
    // 12:11 不能绕回 00:11，否则平均值会被拉去半夜
    assert.equal(wakeNightValue('12:11'), 1451);
    assert.equal(nightText(wakeNightValue('12:11')), '12:11');
    assert.equal(wakeNightValue(''), null);
});

test('sleepDuration：晚上 / 凌晨入睡都算得对，异常返回 null', () => {
    assert.equal(sleepDuration('07:12', '23:40'), 452);
    assert.equal(sleepDuration('07:12', '00:30'), 402);
    assert.equal(sleepDuration('06:00', '22:00'), 480);
    // 缺一边、顺序反了、超过 16 小时
    assert.equal(sleepDuration('07:12', ''), null);
    assert.equal(sleepDuration('', '23:40'), null);
    assert.equal(sleepDuration('23:40', '07:12'), null);
    assert.equal(sleepDuration('20:00', '18:00'), null);
});