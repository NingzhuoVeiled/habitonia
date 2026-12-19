import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    addPianoEntry,
    indexPiano,
    lineFromPianoEntry,
    normalizeBpm,
    parsePiano,
    pianoItemKey,
    pianoStats,
    pianoToday,
    removePianoEntry,
} from '../web/core/piano-log.mjs';
import { mergePiano } from '../web/core/merge.mjs';

const measureEntry = (over = {}) => ({
    id: 'r1',
    date: '2026-12-18',
    bpm: 72,
    pieceId: 'p1',
    pieceName: '曲名',
    systemId: 's1',
    systemName: '系统 1',
    measureId: 'm1',
    measureLabel: '1',
    ...over,
});

const systemEntry = (over = {}) => ({
    id: 'r2',
    date: '2026-12-18',
    bpm: 80,
    pieceId: 'p1',
    pieceName: '曲名',
    systemId: 's1',
    systemName: '系统 1',
    ...over,
});

const config = () => ({
    version: 1,
    pieces: [
        {
            id: 'p1',
            name: '曲名',
            systems: [
                {
                    id: 's1',
                    name: '系统 1',
                    measures: [
                        { id: 'm1', label: '1' },
                        { id: 'm2', label: '2' },
                    ],
                },
                { id: 's2', name: '系统 2', measures: [] },
            ],
        },
    ],
});

test('normalizeBpm：只接受 1–1000 的整数', () => {
    assert.equal(normalizeBpm('72'), 72);
    assert.equal(normalizeBpm(80), 80);
    assert.equal(normalizeBpm(' 1000 '), 1000);
    for (const bad of ['', '0', '-1', '72.5', 'abc', '1001', null, undefined, '1e2']) {
        assert.equal(normalizeBpm(bad), null, String(bad));
    }
});

test('lineFromPianoEntry：小节记录的完整字段', () => {
    assert.equal(
        lineFromPianoEntry(measureEntry()),
        '- [x] BPM 72 [id:: r1] [date:: 2026-12-18] [bpm:: 72] [pid:: p1] [piece:: 曲名] [sid:: s1] [system:: 系统 1] [mid:: m1] [measure:: 1]',
    );
});

test('lineFromPianoEntry：系统记录省略小节字段；方括号换成全角', () => {
    const line = lineFromPianoEntry(systemEntry({ pieceName: '曲[名]' }));
    assert.equal(
        line,
        '- [x] BPM 80 [id:: r2] [date:: 2026-12-18] [bpm:: 80] [pid:: p1] [piece:: 曲［名］] [sid:: s1] [system:: 系统 1]',
    );
    assert.doesNotMatch(line, /\[mid::/);
    assert.doesNotMatch(line, /\[measure::/);
    assert.equal(parsePiano(`${line}\n`).entries.length, 1);
});

test('lineFromPianoEntry：错误标记行（系统级 / 小节级）', () => {
    assert.equal(
        lineFromPianoEntry(systemEntry({ id: 'e1', kind: 'error' })),
        '- [x] Error [id:: e1] [date:: 2026-12-18] [err:: 1] [pid:: p1] [piece:: 曲名] [sid:: s1] [system:: 系统 1]',
    );
    assert.equal(
        lineFromPianoEntry(measureEntry({ id: 'e2', kind: 'error' })),
        '- [x] Error [id:: e2] [date:: 2026-12-18] [err:: 1] [pid:: p1] [piece:: 曲名] [sid:: s1] [system:: 系统 1] [mid:: m1] [measure:: 1]',
    );
});

test('lineFromPianoEntry：缺字段或坏 BPM 返回 null', () => {
    assert.equal(lineFromPianoEntry({}), null);
    assert.equal(lineFromPianoEntry(measureEntry({ bpm: 0 })), null);
    assert.equal(lineFromPianoEntry(measureEntry({ id: '' })), null);
    assert.equal(lineFromPianoEntry(systemEntry({ date: 'bad' })), null);
    assert.equal(lineFromPianoEntry(systemEntry({ systemId: '' })), null);
});

test('parsePiano：只收机器行，字段全部读回', () => {
    const text = [
        lineFromPianoEntry(measureEntry()),
        lineFromPianoEntry(systemEntry()),
        '- [x] BPM 70 [date:: 2026-12-18] [bpm:: 70] [pid:: p1] [sid:: s1]',
        '- [ ] BPM 60 [id:: r3] [date:: 2026-12-18] [bpm:: 60] [pid:: p1] [sid:: s1]',
        '- [x] BPM x [id:: r4] [date:: 2026-12-18] [bpm:: x] [pid:: p1] [sid:: s1]',
    ].join('\n');
    const parsed = parsePiano(text);
    assert.equal(parsed.entries.length, 2);
    assert.deepEqual(
        { ...parsed.entries[0], line: undefined, raw: undefined, name: undefined, checked: undefined },
        {
            id: 'r1',
            date: '2026-12-18',
            kind: 'bpm',
            error: false,
            bpm: 72,
            pieceId: 'p1',
            pieceName: '曲名',
            systemId: 's1',
            systemName: '系统 1',
            measureId: 'm1',
            measureLabel: '1',
            gap: '',
            afterId: '',
            afterName: '',
            beforeId: '',
            beforeName: '',
            line: undefined,
            raw: undefined,
            name: undefined,
            checked: undefined,
        },
    );
    assert.equal(parsed.entries[1].measureId, '');
    assert.equal(parsed.entries[1].bpm, 80);
    assert.equal(parsed.entries[1].kind, 'bpm');
});

test('lineFromPianoEntry：过渡位置错误行（小节之间 / 系统之间 / 开头结尾）', () => {
    assert.equal(
        lineFromPianoEntry({
            ...measureEntry({ id: 'e3', kind: 'error' }),
            gap: 'measure',
            afterId: 'm1',
            afterName: '1',
            beforeId: 'm2',
            beforeName: '2',
        }),
        '- [x] Error [id:: e3] [date:: 2026-12-18] [err:: 1] [pid:: p1] [piece:: 曲名] [sid:: s1] [system:: 系统 1] [gap:: measure] [after:: m1] [aftername:: 1] [before:: m2] [beforename:: 2]',
    );
    assert.equal(
        lineFromPianoEntry({
            ...systemEntry({ id: 'e4', kind: 'error' }),
            gap: 'system',
            afterId: 's1',
            afterName: '系统 1',
            beforeId: 's2',
            beforeName: '系统 2',
        }),
        '- [x] Error [id:: e4] [date:: 2026-12-18] [err:: 1] [pid:: p1] [piece:: 曲名] [gap:: system] [after:: s1] [aftername:: 系统 1] [before:: s2] [beforename:: 系统 2]',
    );
    assert.equal(
        lineFromPianoEntry({
            ...systemEntry({ id: 'e5', kind: 'error' }),
            gap: 'system',
            afterId: '',
            beforeId: 's1',
            beforeName: '系统 1',
        }),
        '- [x] Error [id:: e5] [date:: 2026-12-18] [err:: 1] [pid:: p1] [piece:: 曲名] [gap:: system] [before:: s1] [beforename:: 系统 1]',
    );
    // 小节之间缺 after / before 非法；系统之间两端都空非法
    assert.equal(
        lineFromPianoEntry({
            ...measureEntry({ id: 'x', kind: 'error' }),
            gap: 'measure',
            afterId: 'm1',
            beforeId: '',
        }),
        null,
    );
    assert.equal(
        lineFromPianoEntry({
            ...systemEntry({ id: 'x', kind: 'error' }),
            gap: 'system',
        }),
        null,
    );
});

test('parsePiano：过渡位置错误行往返', () => {
    const line = lineFromPianoEntry({
        ...measureEntry({ id: 'e3', kind: 'error' }),
        gap: 'measure',
        afterId: 'm1',
        afterName: '1',
        beforeId: 'm2',
        beforeName: '2',
    });
    const [e] = parsePiano(`${line}\n`).entries;
    assert.equal(e.kind, 'error');
    assert.equal(e.gap, 'measure');
    assert.equal(e.systemId, 's1');
    assert.equal(e.afterId, 'm1');
    assert.equal(e.afterName, '1');
    assert.equal(e.beforeId, 'm2');
    assert.equal(e.beforeName, '2');

    const sysLine = lineFromPianoEntry({
        ...systemEntry({ id: 'e4', kind: 'error' }),
        gap: 'system',
        afterId: 's1',
        afterName: '系统 1',
        beforeId: '',
        beforeName: '',
    });
    const [sys] = parsePiano(`${sysLine}\n`).entries;
    assert.equal(sys.gap, 'system');
    assert.equal(sys.systemId, '');
    assert.equal(sys.afterName, '系统 1');
    assert.equal(sys.beforeId, '');
});

test('parsePiano：错误标记行也能读回，不计成 BPM', () => {
    const text = `${lineFromPianoEntry(measureEntry({ id: 'e1', kind: 'error' }))}\n`;
    const [e] = parsePiano(text).entries;
    assert.equal(e.kind, 'error');
    assert.equal(e.error, true);
    assert.equal(e.bpm, null);
    assert.equal(e.measureId, 'm1');
    assert.equal(e.pieceId, 'p1');
    assert.equal(e.systemId, 's1');
});

test('addPianoEntry / removePianoEntry：错误记录追加与删除', () => {
    const text = addPianoEntry('', { ...measureEntry({ id: 'e1' }), kind: 'error' });
    assert.match(text, /^- \[x\] Error \[id:: e1\]/);
    assert.equal(removePianoEntry(text, 'e1'), '');
});

test('addPianoEntry / removePianoEntry：追加、删除与非法输入', () => {
    const line1 = lineFromPianoEntry(measureEntry());
    const line2 = lineFromPianoEntry(systemEntry());
    assert.equal(addPianoEntry('', measureEntry()), `${line1}\n`);
    assert.equal(addPianoEntry(`${line1}\n`, systemEntry()), `${line1}\n${line2}\n`);
    assert.equal(addPianoEntry(line1, systemEntry()), `${line1}\n${line2}\n`);
    assert.equal(addPianoEntry(line1, {}), line1);

    const text = `${line1}\n${line2}\n`;
    assert.equal(removePianoEntry(text, 'r1'), `${line2}\n`);
    assert.equal(removePianoEntry(text, 'nope'), text);
});

test('indexPiano：跨月排序、按日期与 id 索引', () => {
    const nov = `${lineFromPianoEntry(measureEntry({ id: 'a', date: '2026-11-30' }))}\n`;
    const dec = `${lineFromPianoEntry(measureEntry({ id: 'b', date: '2026-12-01' }))}\n${lineFromPianoEntry(
        systemEntry({ id: 'c', date: '2026-12-01' }),
    )}\n`;
    const idx = indexPiano({ '2026-12': dec, '2026-11': nov });
    assert.deepEqual(idx.all.map((e) => e.id), ['a', 'b', 'c']);
    assert.deepEqual(idx.byDate.get('2026-12-01').map((e) => e.id), ['b', 'c']);
    assert.equal(idx.byId.get('c').bpm, 80);
});

test('pianoToday：按系统 / 小节分组，保留录入顺序', () => {
    const e1 = measureEntry({ id: '1', bpm: 60 });
    const e2 = measureEntry({ id: '2', bpm: 70 });
    const e3 = systemEntry({ id: '3', bpm: 90 });
    const e4 = measureEntry({ id: '4', date: '2026-12-17' });
    const map = pianoToday([e1, e3, e2, e4], '2026-12-18');
    assert.deepEqual(
        map.get(pianoItemKey('p1', 's1', 'm1')).map((e) => e.bpm),
        [60, 70],
    );
    assert.deepEqual(
        map.get(pianoItemKey('p1', 's1', '')).map((e) => e.bpm),
        [90],
    );
    assert.equal(map.size, 2);
});

test('pianoStats：显示全部预设项，未练过的为 null / 0 / 空', () => {
    const rows = pianoStats(config(), []);
    assert.equal(rows.length, 8);
    assert.deepEqual(
        rows.map((r) => [r.kind, r.measureLabel]),
        [
            ['gap', ''],
            ['system', ''],
            ['measure', '1'],
            ['gap', ''],
            ['measure', '2'],
            ['gap', ''],
            ['system', ''],
            ['gap', ''],
        ],
    );
    assert.deepEqual(
        rows.filter((r) => r.kind === 'gap').map((r) => [r.gapType, r.afterId, r.beforeId]),
        [
            ['system', '', 's1'],
            ['measure', 'm1', 'm2'],
            ['system', 's1', 's2'],
            ['system', 's2', ''],
        ],
    );
    for (const r of rows) {
        assert.equal(r.maxBpm, null);
        assert.equal(r.latestBpm, null);
        assert.equal(r.days, 0);
        assert.equal(r.lastDate, '');
        assert.equal(r.errors, 0);
    }
});

test('pianoStats：错误次数按项累计，纯错误日期不算 BPM 练习日', () => {
    const entries = [
        measureEntry({ id: 'a', date: '2026-12-17', bpm: 60 }),
        { ...measureEntry({ id: 'e1', date: '2026-12-18' }), kind: 'error' },
        { ...measureEntry({ id: 'e2', date: '2026-12-18' }), kind: 'error' },
        { ...systemEntry({ id: 'e3', date: '2026-12-18' }), kind: 'error' },
        { ...measureEntry({ id: 'e4', date: '2026-12-18', measureId: 'm2', measureLabel: '2' }), kind: 'error' },
    ];
    const rows = pianoStats(config(), entries);
    const m1 = rows.find((r) => r.measureId === 'm1');
    const m2 = rows.find((r) => r.measureId === 'm2');
    const sys1 = rows.find((r) => r.kind === 'system' && r.systemId === 's1');

    assert.equal(m1.maxBpm, 60);
    assert.equal(m1.latestBpm, 60);
    assert.equal(m1.days, 1);
    assert.equal(m1.lastDate, '2026-12-17');
    assert.equal(m1.errors, 2);

    assert.equal(m2.maxBpm, null);
    assert.equal(m2.days, 0);
    assert.equal(m2.lastDate, '');
    assert.equal(m2.errors, 1);

    assert.equal(sys1.maxBpm, null);
    assert.equal(sys1.errors, 1);
});

test('pianoStats：小节之间 / 系统之间 / 开头结尾的 miss 分别累计', () => {
    const gapError = (over) => ({ ...measureEntry({ id: 'g1' }), kind: 'error', ...over });
    const entries = [
        gapError({
            id: 'g1',
            gap: 'measure',
            systemId: 's1',
            afterId: 'm1',
            afterName: '1',
            beforeId: 'm2',
            beforeName: '2',
        }),
        gapError({
            id: 'g2',
            gap: 'measure',
            systemId: 's1',
            afterId: 'm1',
            afterName: '1',
            beforeId: 'm2',
            beforeName: '2',
        }),
        gapError({
            id: 'g3',
            gap: 'system',
            systemId: '',
            afterId: '',
            afterName: '',
            beforeId: 's1',
            beforeName: '系统 1',
        }),
        gapError({
            id: 'g4',
            gap: 'system',
            systemId: '',
            afterId: 's1',
            afterName: '系统 1',
            beforeId: 's2',
            beforeName: '系统 2',
        }),
        gapError({
            id: 'g5',
            gap: 'system',
            systemId: '',
            afterId: 's2',
            afterName: '系统 2',
            beforeId: '',
            beforeName: '',
        }),
    ];
    const rows = pianoStats(config(), entries);
    const gapOf = (type, afterId, beforeId) =>
        rows.find(
            (r) =>
                r.kind === 'gap' &&
                r.gapType === type &&
                r.afterId === afterId &&
                r.beforeId === beforeId,
        );
    assert.equal(gapOf('measure', 'm1', 'm2').errors, 2);
    assert.equal(gapOf('measure', 'm1', 'm2').maxBpm, null);
    assert.equal(gapOf('system', '', 's1').errors, 1);
    assert.equal(gapOf('system', 's1', 's2').errors, 1);
    assert.equal(gapOf('system', 's2', '').errors, 1);
    assert.equal(gapOf('system', '', 's1').beforeName, '系统 1');
    // 普通系统 / 小节错误不受过渡记录影响
    const sys1 = rows.find((r) => r.kind === 'system' && r.systemId === 's1');
    const m1 = rows.find((r) => r.measureId === 'm1');
    assert.equal(sys1.errors, 0);
    assert.equal(m1.errors, 0);
});

test('pianoToday：过渡错误也按自己的键分组', () => {
    const gapErr = {
        ...measureEntry({ id: 'g1' }),
        kind: 'error',
        gap: 'measure',
        afterId: 'm1',
        beforeId: 'm2',
    };
    const map = pianoToday([gapErr], '2026-12-18');
    assert.equal(map.size, 1);
    const [key] = map.keys();
    assert.match(key, /^gap/);
});

test('pianoStats：最高 / 最近 / 练习天数 / 最近日期口径', () => {
    const entries = [
        measureEntry({ id: 'a', date: '2026-12-17', bpm: 60 }),
        measureEntry({ id: 'b', date: '2026-12-18', bpm: 72 }),
        measureEntry({ id: 'c', date: '2026-12-18', bpm: 90 }),
        measureEntry({ id: 'd', date: '2026-12-16', bpm: 80 }),
        systemEntry({ id: 'e', date: '2026-12-18', bpm: 100 }),
    ];
    // 故意乱序传入：按日期稳定排序，同日保留原顺序
    const rows = pianoStats(config(), entries);
    const sys1 = rows.find((r) => r.kind === 'system' && r.systemId === 's1');
    const m1 = rows.find((r) => r.measureId === 'm1');
    const m2 = rows.find((r) => r.measureId === 'm2');
    const sys2 = rows.find((r) => r.kind === 'system' && r.systemId === 's2');

    assert.equal(m1.maxBpm, 90);
    assert.equal(m1.latestBpm, 90);
    assert.equal(m1.days, 3);
    assert.equal(m1.lastDate, '2026-12-18');

    assert.equal(sys1.maxBpm, 100);
    assert.equal(sys1.latestBpm, 100);
    assert.equal(sys1.days, 1);

    assert.equal(m2.maxBpm, null);
    assert.equal(m2.days, 0);
    assert.equal(sys2.maxBpm, null);
});

test('pianoStats：同名项按 ID 区分；配置里不存在的 ID 不计入', () => {
    const cfg = {
        version: 1,
        pieces: [
            {
                id: 'p1',
                name: '曲1',
                systems: [
                    { id: 's1', name: '系统 1', measures: [{ id: 'm1', label: '1' }] },
                    { id: 's2', name: '系统 1', measures: [{ id: 'm2', label: '1' }] },
                ],
            },
        ],
    };
    const entries = [
        measureEntry({ id: 'a', pieceId: 'p1', systemId: 's2', measureId: 'm2', bpm: 55 }),
        measureEntry({ id: 'b', pieceId: 'pX', systemId: 'sX', measureId: 'mX', bpm: 99 }),
    ];
    const rows = pianoStats(cfg, entries);
    const m2 = rows.find((r) => r.measureId === 'm2');
    const m1 = rows.find((r) => r.measureId === 'm1');
    assert.equal(m2.latestBpm, 55);
    assert.equal(m1.latestBpm, null);
    assert.equal(rows.some((r) => r.pieceId === 'pX'), false);
});

test('mergePiano：两边各加一条 → 并集；同 id 冲突本地优先；删除会传播', () => {
    const a = `${lineFromPianoEntry(measureEntry({ id: 'r1' }))}\n`;
    const a1 = `${a}${lineFromPianoEntry(measureEntry({ id: 'r2', bpm: 80 }))}\n`;
    const a3 = `${a}${lineFromPianoEntry(measureEntry({ id: 'r3', bpm: 90 }))}\n`;

    const merged = mergePiano(a, a3, a1);
    assert.match(merged, /\[id:: r2\]/);
    assert.match(merged, /\[id:: r3\]/);

    const localEdit = `${lineFromPianoEntry(measureEntry({ id: 'r1', bpm: 75 }))}\n`;
    const remoteEdit = `${lineFromPianoEntry(measureEntry({ id: 'r1', bpm: 95 }))}\n`;
    assert.equal(mergePiano(a, remoteEdit, localEdit), localEdit);

    const localDel = '';
    assert.equal(mergePiano(a, a, localDel), '');
});
