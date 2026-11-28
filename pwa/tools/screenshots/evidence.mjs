// Before-and-after evidence for a UI change, kept in screenshots/evidence/.
//
// A set is one change, named by a slug: `before/` holds the shots taken
// before it, `after/` the same shots taken after, and `compare/` each pair
// stitched into one labelled image. The set has its own page, and
// evidence/index.html lists every set, newest first. Sets stay until you delete
// them; a new run of one phase replaces only that phase.
import fs from 'node:fs';
import path from 'node:path';

/** Reads a phase's manifest, or null if that phase hasn't been shot. */
const readPhase = dir => {
    const file = path.join(dir, 'manifest.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
};

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const when = iso => new Date(iso).toLocaleString();
const commitText = m => `commit ${m.commit || '?'}${m.dirty ? ' + uncommitted app changes' : ''}`;

/**
 * Updates the set `slug` after a phase was shot: its info (title and note,
 * kept from earlier runs unless given again), its compare images when both
 * phases exist (stitched in `browser`), its page, and the index of sets.
 */
export async function writeEvidence({ outRoot, slug, browser, title, note }) {
    const root = path.join(outRoot, 'evidence');
    const dir = path.join(root, slug);
    const infoFile = path.join(dir, 'evidence.json');
    const old = fs.existsSync(infoFile) ? JSON.parse(fs.readFileSync(infoFile, 'utf8')) : {};
    const info = { slug, title: title ?? old.title ?? slug, note: note ?? old.note ?? '', created: old.created ?? new Date().toISOString(), updated: new Date().toISOString() };
    fs.writeFileSync(infoFile, JSON.stringify(info, null, 2));

    const before = readPhase(path.join(dir, 'before'));
    const after = readPhase(path.join(dir, 'after'));
    const pairs = before && after ? after.shots.filter(s => before.shots.some(b => b.file === s.file)).map(s => ({ after: s, before: before.shots.find(b => b.file === s.file) })) : [];

    const compareDir = path.join(dir, 'compare');
    fs.rmSync(compareDir, { recursive: true, force: true });
    if (pairs.length) {
        fs.mkdirSync(compareDir, { recursive: true });
        const page = await browser.newPage();
        for (const p of pairs) await stitch(page, dir, p, before.meta, after.meta, info.title);
        await page.close();
    }

    fs.writeFileSync(path.join(dir, 'index.html'), setPage(info, before, after, pairs));
    writeIndex(root);
    return { dir, pairs: pairs.length, compare: pairs.map(p => path.join(compareDir, p.after.file)) };
}

/**
 * One before/after pair as a single labelled JPEG, drawn in the browser: both
 * shots side by side and, when the shot has a move's square (`focus`, from the
 * page's 3D camera), a close-up of the squares around it under each.
 */
async function stitch(page, dir, pair, beforeMeta, afterMeta, title) {
    const data = phase => `data:image/jpeg;base64,${fs.readFileSync(path.join(dir, phase, pair[phase].file)).toString('base64')}`;
    const s = pair.after;
    const vp = afterMeta.viewports?.[s.viewport] ?? { width: 1920, deviceScaleFactor: 1 };
    const dsf = vp.deviceScaleFactor ?? 1;
    // Desktop shots are halved so the pair stays a sensible width; phone shots are already narrow.
    const width = s.viewport === 'desktop' || s.viewport === 'laptop' ? 960 : 390;
    // The close-up: about three squares across, centred on the move's square
    // as measured in each shot (image pixels).
    const zoom = s.focus || pair.before.focus ? Math.min(width, 460) : 0;
    const closeUp = (src, focus) => {
        if (!focus) return '';
        const side = Math.max(120, focus.pitch * 3.2) * dsf;
        const k = zoom / side;
        const left = -(focus.x * dsf - side / 2) * k;
        const top = -(focus.y * dsf - side / 2) * k;
        return `<div style="margin-top:10px;font-size:13px;color:rgba(236,230,214,.6)">Close-up</div>
            <div style="position:relative;width:${zoom}px;height:${zoom}px;overflow:hidden;border-radius:6px;border:1px solid rgba(214,198,160,.25);background:#000">
            <img src="${src}" style="position:absolute;left:${left}px;top:${top}px;width:${vp.width * dsf * k}px;max-width:none"></div>`;
    };
    await page.setViewportSize({ width: width * 2 + 72, height: 400 });
    await page.setContent(`<!doctype html><html><body style="margin:0;background:#070a14;color:#efe8d8;font:15px system-ui,sans-serif">
        <div style="padding:14px 24px 0"><b style="color:#d8b673;letter-spacing:.06em">${esc(title)}</b>
        <span style="color:rgba(236,230,214,.6)"> · ${esc(s.stateLabel)} · ${esc(s.position)} / ${esc(s.state)} · ${esc(s.viewport)} ${esc(s.view)}</span></div>
        <div style="display:flex;gap:24px;padding:12px 24px 20px">
            ${['before', 'after']
                .map(phase => {
                    const src = data(phase);
                    return `<figure style="margin:0">
                <figcaption style="margin-bottom:6px"><b style="color:${phase === 'before' ? '#ff8a7a' : '#7dffb0'}">${phase.toUpperCase()}</b>
                <span style="color:rgba(236,230,214,.6)"> · ${esc(commitText(phase === 'before' ? beforeMeta : afterMeta))}</span></figcaption>
                <img src="${src}" style="display:block;width:${width}px;border-radius:6px;border:1px solid rgba(214,198,160,.25)">${closeUp(src, pair[phase].focus ?? s.focus ?? pair.before.focus)}</figure>`;
                })
                .join('')}
        </div></body></html>`);
    await page.waitForFunction(() => [...document.images].every(i => i.complete));
    await page.screenshot({ path: path.join(dir, 'compare', s.file), type: 'jpeg', quality: 86, fullPage: true });
}

const STYLE = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; padding: 20px 28px 60px; background: #070a14; color: #efe8d8; font: 14px/1.5 system-ui, sans-serif; }
a { color: #d8b673; }
h1 { margin: 0; font-size: 1.25rem; }
.dim { color: rgba(236, 230, 214, 0.6); }
.note { max-width: 900px; margin: 8px 0 0; white-space: pre-wrap; }
.phases { display: flex; gap: 28px; margin: 10px 0 18px; font-size: 0.85rem; }
.phases b.before { color: #ff8a7a; } .phases b.after { color: #7dffb0; }
.pair { margin: 22px 0; padding-top: 14px; border-top: 1px solid rgba(214, 198, 160, 0.18); }
.pair h2 { margin: 0 0 8px; font-size: 0.95rem; }
.pair h2 code { color: #d8b673; font-weight: 400; font-size: 0.8rem; }
.sides { display: flex; gap: 14px; flex-wrap: wrap; align-items: flex-start; }
.sides figure { margin: 0; }
.sides figcaption { margin-bottom: 4px; font-size: 0.8rem; }
.sides img { display: block; max-width: min(46vw, 960px); max-height: 80vh; border-radius: 6px; border: 1px solid rgba(214, 198, 160, 0.25); }
.prompt { margin: 6px 0 0; font-size: 0.8rem; }
h2.section { margin: 34px 0 0; color: #d8b673; font-size: 1rem; letter-spacing: 0.06em; }
img.compare { display: block; max-width: 100%; border-radius: 8px; border: 1px solid rgba(214, 198, 160, 0.18); }
.sets { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 16px; margin-top: 16px; }
.set { display: block; padding: 12px; border-radius: 10px; border: 1px solid rgba(214, 198, 160, 0.18); background: #0f1426; color: inherit; text-decoration: none; }
.set:hover { border-color: #d8b673; }
.set img { display: block; width: 100%; margin-top: 8px; border-radius: 6px; }
.set b { color: #d8b673; }
`;

function setPage(info, before, after, pairs) {
    const phase = (name, m) => (m ? `<span><b class="${name}">${name.toUpperCase()}</b> ${esc(when(m.meta.takenAt))} · ${esc(commitText(m.meta))} · ${m.shots.length} shots</span>` : `<span><b class="${name}">${name.toUpperCase()}</b> not taken yet</span>`);
    const missing = !pairs.length
        ? `<p class="dim">${before && after ? 'The before and after runs share no shots: take both with the same filters.' : `Take the ${before ? 'after' : 'before'} shots with <code>npm run shots -- --evidence ${esc(info.slug)} --${before ? 'after' : 'before'}</code> and the same filters.`}</p>`
        : '';
    // Shots in only one half: states the change added (only after) or removed (only before).
    const only = (mine, other, name) => (mine && other ? mine.shots.filter(s => !other.shots.some(o => o.file === s.file)).map(s => ({ [name]: s })) : []);
    const onlyAfter = only(after, before, 'after');
    const onlyBefore = only(before, after, 'before');
    const render = list => list
        .map(p => {
            const s = p.after ?? p.before;
            const side = name => (p[name] ? `<figure><figcaption><b style="color:${name === 'before' ? '#ff8a7a' : '#7dffb0'}">${name.toUpperCase()}</b></figcaption><a href="${name}/${esc(s.file)}"><img src="${name}/${esc(s.file)}" loading="lazy" alt="${name}"></a>${p[name].prompt ? `<p class="prompt dim">Prompt: ${esc(p[name].prompt)}</p>` : ''}</figure>` : '');
            const title = `<h2>${esc(s.stateLabel)} · ${esc(s.viewport)} ${esc(s.view)} <code>${esc(s.position)} / ${esc(s.state)}</code></h2>`;
            // With both halves, the stitched image (with its close-ups) is the evidence; the full shots are a click away.
            if (p.before && p.after)
                return `<div class="pair">${title}<a href="compare/${esc(s.file)}"><img class="compare" src="compare/${esc(s.file)}" loading="lazy" alt="Before and after"></a>
                    <p class="dim" style="font-size:.8rem">Full size: <a href="before/${esc(s.file)}">before</a> · <a href="after/${esc(s.file)}">after</a>${s.prompt ? ` · Prompt: ${esc(s.prompt)}` : ''}</p></div>`;
            return `<div class="pair">${title}<div class="sides">${side('before')}${side('after')}</div></div>`;
        })
        .join('');
    const single = !(before && after) ? ((before ?? after)?.shots.map(s => ({ [before ? 'before' : 'after']: s })) ?? []) : [];
    const shots =
        render(pairs.length ? pairs : single) +
        (onlyAfter.length ? `<h2 class="section">New in after (${onlyAfter.length})</h2>${render(onlyAfter)}` : '') +
        (onlyBefore.length ? `<h2 class="section">Only in before (${onlyBefore.length})</h2>${render(onlyBefore)}` : '');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(info.title)} · evidence</title><style>${STYLE}</style></head><body>
        <p><a href="../index.html">← All evidence</a> · <a href="../../index.html">Screenshot gallery</a></p>
        <h1>${esc(info.title)}</h1>
        ${info.note ? `<p class="note">${esc(info.note)}</p>` : ''}
        <div class="phases">${phase('before', before)}${phase('after', after)}</div>
        ${missing}${shots}</body></html>`;
}

/** evidence/index.html: every set, newest first, with its first compare image. */
function writeIndex(root) {
    const sets = fs
        .readdirSync(root, { withFileTypes: true })
        .filter(d => d.isDirectory() && fs.existsSync(path.join(root, d.name, 'evidence.json')))
        .map(d => {
            const info = JSON.parse(fs.readFileSync(path.join(root, d.name, 'evidence.json'), 'utf8'));
            const compare = path.join(root, d.name, 'compare');
            const first = fs.existsSync(compare) ? fs.readdirSync(compare)[0] : null;
            const count = first ? fs.readdirSync(compare).length : 0;
            return { ...info, first, count };
        })
        .sort((a, b) => b.updated.localeCompare(a.updated));
    const cards = sets
        .map(s => `<a class="set" href="${esc(s.slug)}/index.html"><b>${esc(s.title)}</b><div class="dim" style="font-size:.8rem">${esc(when(s.updated))} · ${s.count ? `${s.count} before/after pairs` : 'waiting for its other half'}</div>${s.note ? `<div style="font-size:.85rem;margin-top:4px">${esc(s.note)}</div>` : ''}${s.first ? `<img src="${esc(s.slug)}/compare/${esc(s.first)}" loading="lazy" alt="">` : ''}</a>`)
        .join('');
    fs.writeFileSync(
        path.join(root, 'index.html'),
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Meridian UI evidence</title><style>${STYLE}</style></head><body>
        <p><a href="../index.html">← Screenshot gallery</a></p>
        <h1>Meridian UI evidence</h1>
        <p class="dim">Before-and-after shots of UI changes, newest first. Make a set with <code>npm run shots -- --evidence &lt;name&gt; --before</code>, change the code, then the same command with <code>--after</code>.</p>
        <div class="sets">${cards || '<p class="dim">No evidence yet.</p>'}</div></body></html>`
    );
}
