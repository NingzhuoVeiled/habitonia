/**
 * markdown.mjs — 笔记页的极简 Markdown 渲染（纯函数，可单测）。
 *
 * 只认笔记里真会用到的那几种：标题 / 列表 / 任务 / 引用 / 代码块 /
 * 分隔线 / 粗体 / 斜体 / 行内代码 / 链接，外加 Obsidian 的 ==高亮==。
 */

export function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
    })[c]);
}

/** 极简 Markdown：标题 / 列表 / 任务 / 引用 / 代码 / 分隔线 / 粗斜体 / 行内代码 / 链接 */
export function mdToHtml(md) {
    const lines = String(md).replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let list = null;

    const closeList = () => {
        if (list) {
            out.push(`</${list}>`);
            list = null;
        }
    };
    const openList = (tag) => {
        if (list !== tag) {
            closeList();
            out.push(`<${tag}>`);
            list = tag;
        }
    };
    const inline = (s) => {
        // 先把行内代码挖出来，剩下的才做排版，最后把代码原样放回 ——
        // 否则 `a==b==c` 里的 == 会被当成高亮，`**x**` 也会把代码加粗
        const codes = [];
        let t = esc(s).replace(/`([^`]+)`/g, (_, code) => {
            codes.push(code);
            return `\u0000${codes.length - 1}\u0000`;
        });

        // Obsidian 的 ==高亮==。两头都要求紧贴非空格字符、前面不是 =，
        // 于是 a===b 与 `a == b` 这种散文里的等号不会被误当成高亮
        t = t.replace(/(^|[^=])==([^\s=](?:[^=\n]*[^\s=])?)==/g, '$1<mark>$2</mark>');
        t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
        t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => {
            // 只允许 http(s) / mailto / 相对路径；javascript:、data: 这类
            // 会在 App 源里执行，能读走 localStorage 里的 token，直接降级成纯文本
            const raw = String(href).trim();
            const scheme = raw.match(/^([a-z][a-z0-9+.-]*):/i);
            if (scheme && !/^(https?|mailto)$/i.test(scheme[1])) return text;
            const external = /^(https?:|\/\/)/i.test(raw);
            return `<a href="${raw}" rel="noopener noreferrer"${
                external ? ' target="_blank"' : ''
            }>${text}</a>`;
        });
        // 代码占位符换回来
        return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
    };

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        if (/^```/.test(line)) {
            closeList();
            const buf = [];
            i++;
            while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
            out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
            continue;
        }

        if (!line.trim()) {
            closeList();
            continue;
        }

        const h = line.match(/^(#{1,6})\s+(.*)$/);
        if (h) {
            closeList();
            const n = h[1].length;
            out.push(`<h${n}>${inline(h[2])}</h${n}>`);
            continue;
        }

        if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) {
            closeList();
            out.push('<hr>');
            continue;
        }

        if (/^>\s?/.test(line)) {
            closeList();
            out.push(`<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`);
            continue;
        }

        const task = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
        if (task) {
            openList('ul');
            const done = task[1].toLowerCase() === 'x';
            out.push(
                `<li class="task"><span class="box">${done ? '✓' : '○'}</span>${inline(task[2])}</li>`,
            );
            continue;
        }

        const ul = line.match(/^\s*[-*]\s+(.*)$/);
        if (ul) {
            openList('ul');
            out.push(`<li>${inline(ul[1])}</li>`);
            continue;
        }

        const ol = line.match(/^\s*\d+\.\s+(.*)$/);
        if (ol) {
            openList('ol');
            out.push(`<li>${inline(ol[1])}</li>`);
            continue;
        }

        closeList();
        out.push(`<p>${inline(line)}</p>`);
    }

    closeList();
    return out.join('\n');
}
