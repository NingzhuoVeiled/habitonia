import { test } from 'node:test';
import assert from 'node:assert/strict';

import { SETUP_GUIDES } from '../web/core/setup-guides.mjs';

const HOSTS = ['github', 'gitee'];
const LANGS = ['en', 'zh'];

test('两家的教程都存在，标题和介绍两种语言齐全', () => {
    for (const host of HOSTS) {
        const guide = SETUP_GUIDES[host];
        assert.ok(guide, `${host} guide missing`);
        assert.equal(guide.title, host === 'github' ? 'GitHub' : 'Gitee');
        for (const lang of LANGS) {
            assert.ok(guide.intro[lang].length > 20, `${host} intro.${lang}`);
        }
    }
});

test('每一步都有双语标题和正文，链接只指向 https', () => {
    for (const host of HOSTS) {
        const guide = SETUP_GUIDES[host];
        assert.ok(guide.steps.length >= 5, `${host} needs the full flow`);
        for (const step of guide.steps) {
            for (const lang of LANGS) {
                assert.ok(step.title[lang].length > 0, `${host} step title.${lang}`);
                assert.ok(step.body[lang].length > 30, `${host} step body.${lang}`);
            }
            if (step.link) {
                assert.match(step.link.href, /^https:\/\//);
                for (const lang of LANGS) {
                    assert.ok(step.link[lang].length > 0);
                }
            }
        }
    }
});

test('注意事项两种语言条数一致，没有空条目', () => {
    for (const host of HOSTS) {
        const guide = SETUP_GUIDES[host];
        assert.equal(guide.notes.en.length, guide.notes.zh.length);
        assert.ok(guide.notes.en.length >= 4);
        for (const lang of LANGS) {
            for (const note of guide.notes[lang]) {
                assert.ok(note.trim().length > 0, `${host} empty note.${lang}`);
                // 成对的反引号 / 双星号，避免设置页把它们原样显示出来
                assert.equal((note.match(/`/g) ?? []).length % 2, 0, `${host} backtick`);
                assert.equal((note.match(/\*\*/g) ?? []).length % 2, 0, `${host} bold`);
            }
        }
    }
});
