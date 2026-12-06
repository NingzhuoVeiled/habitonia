import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CORE_GUIDE, XP_GUIDE } from '../web/core/guides.mjs';

const LANGS = ['en', 'zh'];

function assertPair(pair, label) {
    for (const lang of LANGS) {
        assert.equal(typeof pair?.[lang], 'string', `${label}.${lang} missing`);
        assert.ok(pair[lang].trim().length > 0, `${label}.${lang} empty`);
    }
}

function assertFormatted(text, label) {
    // 设置页会把成对的反引号 / 双星号转成标签；落单会原样显示
    assert.equal((text.match(/`/g) ?? []).length % 2, 0, `${label} backtick`);
    assert.equal((text.match(/\*\*/g) ?? []).length % 2, 0, `${label} bold`);
}

test('核心玩法攻略：方向齐全、id 不重复', () => {
    assertPair(CORE_GUIDE.intro, 'core.intro');
    assert.ok(CORE_GUIDE.topics.length >= 6);
    const ids = CORE_GUIDE.topics.map((topic) => topic.id);
    assert.equal(new Set(ids).size, ids.length, 'duplicate topic id');
});

test('核心玩法每个方向都有双语标题、说明和步骤', () => {
    for (const topic of CORE_GUIDE.topics) {
        assert.ok(/^[a-z-]+$/.test(topic.id), `bad id ${topic.id}`);
        assertPair(topic.title, `${topic.id}.title`);
        assertPair(topic.desc, `${topic.id}.desc`);
        assert.ok(topic.steps.length >= 3, `${topic.id} needs 3+ steps`);
        for (const step of topic.steps) {
            assertPair(step.title, `${topic.id}.step.title`);
            assertPair(step.body, `${topic.id}.step.body`);
            for (const lang of LANGS) {
                assert.ok(
                    step.body[lang].length > (lang === 'zh' ? 12 : 30),
                    `${topic.id} step body.${lang} too short`,
                );
                assertFormatted(step.body[lang], `${topic.id}.${lang}`);
            }
        }
    }
});

test('核心玩法的注意事项双语条数一致', () => {
    for (const topic of CORE_GUIDE.topics) {
        assert.equal(
            topic.notes.en.length,
            topic.notes.zh.length,
            `${topic.id} notes length`,
        );
        assert.ok(topic.notes.en.length >= 1, `${topic.id} needs notes`);
        for (const lang of LANGS) {
            for (const note of topic.notes[lang]) {
                assert.ok(note.trim().length > 0, `${topic.id} empty note`);
                assertFormatted(note, `${topic.id}.note.${lang}`);
            }
        }
    }
});

test('升级攻略：步骤和注意事项双语完整', () => {
    assertPair(XP_GUIDE.intro, 'xp.intro');
    assert.ok(XP_GUIDE.steps.length >= 5);
    for (const step of XP_GUIDE.steps) {
        assertPair(step.title, 'xp.step.title');
        assertPair(step.body, 'xp.step.body');
        for (const lang of LANGS) {
            assert.ok(
                step.body[lang].length > (lang === 'zh' ? 12 : 30),
                `xp step.${lang} too short`,
            );
            assertFormatted(step.body[lang], `xp.${lang}`);
        }
    }
    assert.equal(XP_GUIDE.notes.en.length, XP_GUIDE.notes.zh.length);
    assert.ok(XP_GUIDE.notes.en.length >= 4);
    for (const lang of LANGS) {
        for (const note of XP_GUIDE.notes[lang]) {
            assert.ok(note.trim().length > 0);
            assertFormatted(note, `xp.note.${lang}`);
        }
    }
});