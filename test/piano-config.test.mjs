import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    addMeasure,
    addPiece,
    addSystem,
    deleteMeasure,
    deletePiece,
    deleteSystem,
    duplicateSystem,
    emptyPianoConfig,
    findMeasure,
    findPiece,
    findSystem,
    nextMeasureLabel,
    normalizePianoConfig,
    parsePianoConfig,
    pianoConfigText,
    renameMeasure,
    renamePiece,
    renameSystem,
} from '../web/core/piano-config.mjs';

const rawCfg = () => ({
    version: 1,
    pieces: [
        {
            id: 'p1',
            name: '曲一',
            systems: [
                {
                    id: 's1',
                    name: '系统 1',
                    measures: [
                        { id: 'm1', label: '1' },
                        { id: 'm2', label: '2' },
                    ],
                },
            ],
        },
    ],
});

test('parsePianoConfig：空文本 / 坏 JSON → 空配置', () => {
    assert.deepEqual(parsePianoConfig(''), emptyPianoConfig());
    assert.deepEqual(parsePianoConfig('   '), emptyPianoConfig());
    assert.deepEqual(parsePianoConfig('not json'), emptyPianoConfig());
    assert.deepEqual(parsePianoConfig(null), emptyPianoConfig());
});

test('normalizePianoConfig：缺 ID 补上，坏条目丢掉', () => {
    const cfg = normalizePianoConfig({
        pieces: [
            { name: '有名字', systems: [{ name: '系统', measures: [{ label: '1' }, { label: '' }] }] },
            { name: '' },
            null,
        ],
    });
    assert.equal(cfg.version, 1);
    assert.equal(cfg.pieces.length, 1);
    const piece = cfg.pieces[0];
    assert.match(piece.id, /^p_/);
    assert.equal(piece.systems.length, 1);
    const system = piece.systems[0];
    assert.match(system.id, /^s_/);
    assert.equal(system.measures.length, 1);
    assert.match(system.measures[0].id, /^m_/);
    assert.equal(system.measures[0].label, '1');
});

test('normalizePianoConfig：重复 ID 会换成新 ID', () => {
    const cfg = normalizePianoConfig({
        pieces: [
            {
                id: 'dup',
                name: 'A',
                systems: [{ id: 'dup', name: 'S', measures: [{ id: 'dup', label: '1' }] }],
            },
        ],
    });
    const ids = [cfg.pieces[0].id, cfg.pieces[0].systems[0].id, cfg.pieces[0].systems[0].measures[0].id];
    assert.equal(new Set(ids).size, 3);
});

test('parsePianoConfig / pianoConfigText：往返', () => {
    const text = JSON.stringify(rawCfg());
    const parsed = parsePianoConfig(text);
    assert.deepEqual(parsed, rawCfg());
    assert.deepEqual(JSON.parse(pianoConfigText(parsed)), rawCfg());
    assert.ok(pianoConfigText(parsed).endsWith('\n'));
});

test('查找：findPiece / findSystem / findMeasure', () => {
    const cfg = rawCfg();
    assert.equal(findPiece(cfg, 'p1').name, '曲一');
    assert.equal(findPiece(cfg, 'nope'), null);
    assert.equal(findSystem(cfg, 's1').piece.id, 'p1');
    assert.equal(findSystem(cfg, 's1').system.name, '系统 1');
    assert.equal(findMeasure(cfg, 'm2').measure.label, '2');
    assert.equal(findMeasure(cfg, 'nope'), null);
});

test('曲目 CRUD：新增 / 改名 / 删除', () => {
    const added = addPiece(emptyPianoConfig(), '新曲');
    assert.equal(added.pieces.length, 1);
    assert.match(added.pieces[0].id, /^p_/);
    assert.equal(addPiece(emptyPianoConfig(), '  '), null);

    const renamed = renamePiece(added, added.pieces[0].id, '改名后');
    assert.equal(renamed.pieces[0].name, '改名后');
    assert.equal(renamed.pieces[0].id, added.pieces[0].id);
    assert.equal(renamePiece(added, 'nope', 'x'), null);

    const removed = deletePiece(renamed, renamed.pieces[0].id);
    assert.deepEqual(removed.pieces, []);
    assert.equal(deletePiece(added, 'nope'), null);
});

test('系统 CRUD：新增 / 改名 / 删除', () => {
    const base = rawCfg();
    const added = addSystem(base, 'p1', '系统 2');
    assert.equal(added.pieces[0].systems.length, 2);
    const sid = added.pieces[0].systems[1].id;
    assert.match(sid, /^s_/);

    const renamed = renameSystem(added, 's1', '第一行');
    assert.equal(renamed.pieces[0].systems[0].name, '第一行');
    assert.equal(renameSystem(added, 'nope', 'x'), null);
    assert.equal(addSystem(base, 'nope', 'x'), null);

    const removed = deleteSystem(added, sid);
    assert.deepEqual(removed.pieces[0].systems.map((s) => s.id), ['s1']);
    assert.equal(deleteSystem(added, 'nope'), null);
});

test('小节 CRUD：新增 / 改名 / 删除，默认编号自动递增', () => {
    const base = rawCfg();
    const added = addMeasure(base, 's1', '3');
    assert.equal(added.pieces[0].systems[0].measures.length, 3);
    const mid = added.pieces[0].systems[0].measures[2].id;
    assert.match(mid, /^m_/);
    assert.match(added.pieces[0].systems[0].measures[2].label, /^3$/);
    assert.equal(addMeasure(base, 's1', ''), null);
    assert.equal(addMeasure(base, 'nope', '1'), null);

    const renamed = renameMeasure(added, mid, '3-4');
    assert.equal(renamed.pieces[0].systems[0].measures[2].label, '3-4');
    assert.equal(renameMeasure(added, 'nope', 'x'), null);

    const removed = deleteMeasure(added, mid);
    assert.deepEqual(removed.pieces[0].systems[0].measures.map((m) => m.id), ['m1', 'm2']);
    assert.equal(deleteMeasure(added, 'nope'), null);
});

test('duplicateSystem：复制到下一个位置，小节标签保留、ID 全新', () => {
    const base = addSystem(rawCfg(), 'p1', '系统 2');
    const copied = duplicateSystem(base, 's1', { name: '系统 3' });
    assert.ok(copied);
    const systems = copied.pieces[0].systems;
    assert.equal(systems.length, 3);
    assert.deepEqual(
        systems.map((s) => s.name),
        ['系统 1', '系统 3', '系统 2'],
    );
    assert.notEqual(systems[1].id, systems[0].id);
    assert.match(systems[1].id, /^s_/);
    assert.deepEqual(
        systems[1].measures.map((m) => m.label),
        ['1', '2'],
    );
    const oldIds = new Set(systems[0].measures.map((m) => m.id));
    for (const measure of systems[1].measures) {
        assert.match(measure.id, /^m_/);
        assert.equal(oldIds.has(measure.id), false);
    }
    // 原系统与其余系统不受影响
    assert.deepEqual(systems[0], rawCfg().pieces[0].systems[0]);
    assert.equal(systems[2].name, '系统 2');
    assert.equal(duplicateSystem(base, 'nope'), null);
});

test('nextMeasureLabel：取纯数字最大值 +1，非数字忽略', () => {
    assert.equal(nextMeasureLabel({ measures: [] }), '1');
    assert.equal(
        nextMeasureLabel({ measures: [{ label: '1' }, { label: '4' }, { label: 'A' }] }),
        '5',
    );
    assert.equal(nextMeasureLabel(null), '1');
});
