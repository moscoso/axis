// Writes screenshots/index.html: every shot of the last run, grouped by
// position and state, with each screen size side by side. It has filters, a
// lightbox, a comparison with the previous run, and notes per shot that are
// kept in the browser and copied out as Markdown for review.
import fs from 'node:fs';
import path from 'node:path';

const ORDER = ['desktop-tilt', 'desktop-top', 'laptop-tilt', 'laptop-top', 'tablet-tilt', 'tablet-top', 'phone-tilt', 'phone-top'];

export function writeGallery(outRoot, { meta, shots }) {
    const data = {
        meta,
        order: ORDER,
        shots: shots.map(s => ({ ...s, src: `latest/${s.file}`, prev: s.previous ? `previous/${s.file}` : null })),
    };
    // `</` can't appear inside the inline script.
    const json = JSON.stringify(data).replace(/</g, '\\u003c');
    const evidence = fs.existsSync(path.join(outRoot, 'evidence', 'index.html')) ? ' · <a href="evidence/index.html">Before-and-after evidence →</a>' : '';
    fs.writeFileSync(path.join(outRoot, 'index.html'), PAGE.replace('/*DATA*/null', json).replace('<!--EVIDENCE-->', evidence));
}

const PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Meridian screenshots</title>
<style>
:root {
    --bg: #070a14; --panel: #0f1426; --panel2: #151b33; --line: rgba(214, 198, 160, 0.18);
    --text: #efe8d8; --dim: rgba(236, 230, 214, 0.6); --gold: #d8b673; --note: #7dffb0;
    --thumb: 360px;
    color-scheme: dark;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 14px/1.45 system-ui, sans-serif; }
header { padding: 18px 24px 6px; }
h1 { margin: 0; font-size: 1.2rem; letter-spacing: 0.08em; }
h1 b { color: var(--gold); }
h1 a { color: var(--gold); }
.meta { margin: 4px 0 0; color: var(--dim); font-size: 0.82rem; }
.meta .dirty { color: #ffb36b; }
.bar {
    position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: center;
    padding: 10px 24px; background: rgba(7, 10, 20, 0.94); border-bottom: 1px solid var(--line); backdrop-filter: blur(6px);
}
.group { display: flex; gap: 4px; align-items: center; }
.group > span { margin-right: 4px; color: var(--dim); font-size: 0.72rem; letter-spacing: 0.12em; text-transform: uppercase; }
button, select, input[type=search] {
    font: inherit; color: var(--text); background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 5px 10px;
}
button { cursor: pointer; }
button[aria-pressed=true] { border-color: var(--gold); color: var(--gold); background: rgba(216, 182, 115, 0.12); }
button:disabled { opacity: 0.4; cursor: default; }
input[type=search] { width: 220px; }
input[type=range] { width: 120px; }
main { padding: 8px 24px 80px; }
section.position { margin-top: 22px; }
section.position > h2 { margin: 0; font-size: 1rem; }
section.position > h2 small { margin-left: 8px; color: var(--dim); font-weight: 400; font-size: 0.8rem; }
.row { display: grid; grid-template-columns: 220px 1fr; gap: 14px; padding: 14px 0; border-bottom: 1px solid var(--line); }
.row .about b { display: block; }
.row .about code { color: var(--gold); font-size: 0.76rem; }
.row .about p { margin: 6px 0 0; color: var(--dim); font-size: 0.8rem; }
.row .about p i { color: var(--text); font-style: normal; }
.cells { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; }
figure { margin: 0; position: relative; }
figure .imgs { display: flex; gap: 4px; }
figure img { display: block; width: var(--thumb); height: auto; border-radius: 8px; border: 1px solid var(--line); cursor: zoom-in; background: #000; }
figure.tall img { width: calc(var(--thumb) * 0.5); }
figure .tag { position: absolute; left: 6px; top: 6px; padding: 1px 6px; border-radius: 6px; background: rgba(0, 0, 0, 0.6); font-size: 0.7rem; }
figcaption { display: flex; justify-content: space-between; gap: 8px; margin-top: 4px; color: var(--dim); font-size: 0.76rem; }
figcaption .has-note { color: var(--note); }
figcaption button { padding: 0 6px; font-size: 0.72rem; }
.note-text { max-width: var(--thumb); margin: 3px 0 0; color: var(--note); font-size: 0.76rem; white-space: pre-wrap; }
.empty { padding: 40px; color: var(--dim); text-align: center; }

dialog { width: 100vw; height: 100vh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: rgba(3, 5, 12, 0.96); color: var(--text); }
dialog[open] { display: grid; grid-template-rows: 1fr auto; outline: none; }
.stage { display: flex; gap: 8px; align-items: center; justify-content: center; min-height: 0; padding: 14px; }
.stage img { max-width: 100%; max-height: calc(100vh - 170px); object-fit: contain; border-radius: 6px; }
.stage.two img { max-width: 49%; }
.stage figure { margin: 0; text-align: center; }
.stage figcaption { justify-content: center; }
.foot { display: grid; grid-template-columns: 1fr 380px; gap: 16px; padding: 10px 18px 16px; border-top: 1px solid var(--line); }
.foot h3 { margin: 0; font-size: 0.95rem; }
.foot p { margin: 3px 0 0; color: var(--dim); font-size: 0.82rem; }
.foot textarea { width: 100%; height: 74px; resize: vertical; font: inherit; color: var(--text); background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; }
.foot .keys { color: var(--dim); font-size: 0.74rem; }
.toast { position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%); padding: 8px 14px; border-radius: 8px; background: var(--panel2); border: 1px solid var(--gold); opacity: 0; transition: opacity 0.2s; pointer-events: none; }
.toast.on { opacity: 1; }
</style>
</head>
<body>
<header>
    <h1><b>MERIDIAN</b> screenshots<small style="font-size:0.8rem;font-weight:400"><!--EVIDENCE--></small></h1>
    <p class="meta" id="meta"></p>
</header>
<div class="bar">
    <div class="group" id="viewports"><span>Size</span></div>
    <div class="group" id="views"><span>View</span></div>
    <div class="group"><span>Position</span><select id="position"><option value="">All</option></select></div>
    <div class="group"><input type="search" id="search" placeholder="Filter states or prompts"></div>
    <div class="group" id="compare"><span>Compare</span></div>
    <div class="group"><span>Thumbs</span><input type="range" id="thumb" min="200" max="760" step="20" value="360"></div>
    <div class="group"><button type="button" id="copy">Copy notes</button><button type="button" id="clear">Clear notes</button></div>
</div>
<main id="main"></main>
<dialog id="box" tabindex="-1">
    <div class="stage" id="boxStage"></div>
    <div class="foot">
        <div>
            <h3 id="boxTitle"></h3>
            <p id="boxPrompt"></p>
            <p class="keys">← → next and previous · C compares with the last run · N writes a note · Esc closes</p>
        </div>
        <div><textarea id="boxNote" placeholder="A note on this shot (kept in this browser)"></textarea></div>
    </div>
</dialog>
<div class="toast" id="toast"></div>
<script>
const DATA = /*DATA*/null;
const NOTE_KEY = 'meridian-shot-notes';
const notes = JSON.parse(localStorage.getItem(NOTE_KEY) || '{}');
const saveNotes = () => localStorage.setItem(NOTE_KEY, JSON.stringify(notes));
const keyOf = s => [s.position, s.state, s.viewport, s.view].join('|');
const combo = s => s.viewport + '-' + s.view;
const hasPrev = DATA.shots.some(s => s.prev);
const state = { viewports: new Set(), views: new Set(), position: '', search: '', compare: 'latest' };
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n; };

// Header.
const m = DATA.meta;
$('meta').innerHTML = '';
$('meta').append(
    DATA.shots.length + ' shots · ' + new Date(m.takenAt).toLocaleString() + ' · commit ' + (m.commit || '?'),
    m.dirty ? el('span', { className: 'dirty', textContent: ' + uncommitted changes' }) : '',
    ' · ' + m.suite + ' suite · ' + m.url + ' · ' + m.seconds + 's'
);

// Toggles.
const present = (field) => [...new Set(DATA.shots.map(s => s[field]))];
function toggles(container, field, values) {
    for (const v of values) {
        state[field].add(v);
        const b = el('button', { type: 'button', textContent: v });
        b.setAttribute('aria-pressed', 'true');
        b.onclick = () => { state[field].has(v) ? state[field].delete(v) : state[field].add(v); b.setAttribute('aria-pressed', String(state[field].has(v))); render(); };
        $(container).append(b);
    }
}
toggles('viewports', 'viewports', ['desktop', 'laptop', 'tablet', 'phone'].filter(v => present('viewport').includes(v)));
toggles('views', 'views', ['tilt', 'top'].filter(v => present('view').includes(v)));
for (const p of m.positions) $('position').append(el('option', { value: p.id, textContent: p.label }));
$('position').onchange = e => { state.position = e.target.value; render(); };
$('search').oninput = e => { state.search = e.target.value.toLowerCase(); render(); };
$('thumb').oninput = e => document.documentElement.style.setProperty('--thumb', e.target.value + 'px');
for (const [v, label] of [['latest', 'Latest'], ['previous', 'Previous'], ['both', 'Side by side']]) {
    const b = el('button', { type: 'button', textContent: label, disabled: !hasPrev && v !== 'latest' });
    b.setAttribute('aria-pressed', String(v === state.compare));
    b.onclick = () => { state.compare = v; for (const x of $('compare').querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b)); render(); };
    $('compare').append(b);
}
if (!hasPrev) $('compare').title = 'No previous run to compare with yet';

function visible() {
    return DATA.shots.filter(s =>
        state.viewports.has(s.viewport) && state.views.has(s.view) && (!state.position || s.position === state.position) &&
        (!state.search || (s.state + ' ' + s.stateLabel + ' ' + (s.prompt || '') + ' ' + (s.button || '')).toLowerCase().includes(state.search)));
}

function imgsFor(s, onClick) {
    const wrap = el('div', { className: 'imgs' });
    const add = (src, tag) => {
        const img = el('img', { src, loading: 'lazy', alt: s.stateLabel + ', ' + s.viewport + ' ' + s.view });
        img.onclick = onClick;
        const f = el('div', { style: 'position:relative' }, img, tag ? el('span', { className: 'tag', textContent: tag }) : null);
        wrap.append(f);
    };
    if (state.compare === 'previous' && s.prev) add(s.prev, 'previous');
    else if (state.compare === 'both' && s.prev) { add(s.prev, 'previous'); add(s.src, 'latest'); }
    else add(s.src, state.compare !== 'latest' && !s.prev ? 'new' : null);
    return wrap;
}

let shown = [];
function render() {
    const main = $('main');
    main.replaceChildren();
    shown = visible();
    if (!shown.length) { main.append(el('p', { className: 'empty', textContent: 'No shots match.' })); return; }
    for (const p of m.positions) {
        const mine = shown.filter(s => s.position === p.id);
        if (!mine.length) continue;
        const f = p.facts;
        const facts = 'seed ' + p.seed + ' · ' + p.actions + ' actions · cycle ' + (f.cycle ?? f.round) + ' · Force ' + f.force + (f.held.length ? ' · dice ' + f.held.join(', ') : '') + (f.moves.length ? ' · moves ' + f.moves.join(', ') : '') + ' · you play ' + p.human;
        const sec = el('section', { className: 'position' }, el('h2', {}, p.label, el('small', { textContent: facts })));
        const states = [...new Set(mine.map(s => s.state))];
        for (const st of states) {
            const cells = mine.filter(s => s.state === st).sort((a, b) => DATA.order.indexOf(combo(a)) - DATA.order.indexOf(combo(b)));
            const first = cells[0];
            const about = el('div', { className: 'about' }, el('b', { textContent: first.stateLabel }), el('code', { textContent: p.id + ' / ' + st }));
            const prompts = [...new Set(cells.map(c => c.prompt).filter(Boolean))];
            for (const pr of prompts.slice(0, 2)) about.append(el('p', {}, 'Prompt: ', el('i', { textContent: pr })));
            const buttons = [...new Set(cells.map(c => c.button).filter(Boolean))];
            if (buttons.length) about.append(el('p', {}, 'Button: ', el('i', { textContent: buttons[0] })));
            const row = el('div', { className: 'row' }, about);
            const box = el('div', { className: 'cells' });
            for (const s of cells) {
                const fig = el('figure', { className: DATA.meta.viewports[s.viewport].width < 900 ? 'tall' : '' });
                fig.append(imgsFor(s, () => openBox(shown.indexOf(s))));
                const note = notes[keyOf(s)];
                const noteBtn = el('button', { type: 'button', textContent: note ? '✎ note' : '+ note', className: note ? 'has-note' : '' });
                noteBtn.onclick = () => openBox(shown.indexOf(s), true);
                fig.append(el('figcaption', {}, el('span', { textContent: s.viewport + ' · ' + s.view }), noteBtn));
                if (note) fig.append(el('p', { className: 'note-text', textContent: note }));
                box.append(fig);
            }
            row.append(box);
            sec.append(row);
        }
        main.append(sec);
    }
}

// Lightbox.
let at = -1;
let boxCompare = false;
function openBox(i, focusNote) {
    at = i;
    fillBox();
    if (!$('box').open) $('box').showModal();
    // showModal focuses the note box; keep the keys for stepping unless a note is wanted.
    if (focusNote) $('boxNote').focus();
    else $('box').focus();
}
function fillBox() {
    const s = shown[at];
    const stage = $('boxStage');
    stage.replaceChildren();
    const fig = (src, label) => el('figure', {}, el('img', { src }), el('figcaption', { textContent: label }));
    if (boxCompare && s.prev) { stage.className = 'stage two'; stage.append(fig(s.prev, 'previous'), fig(s.src, 'latest')); }
    else { stage.className = 'stage'; stage.append(el('img', { src: s.src })); }
    $('boxTitle').textContent = s.stateLabel + '  ·  ' + s.position + ' / ' + s.state + '  ·  ' + s.viewport + ' ' + s.view + '  (' + (at + 1) + ' of ' + shown.length + ')';
    $('boxPrompt').textContent = (s.prompt ? 'Prompt: ' + s.prompt : '') + (s.button ? '   ·   Button: ' + s.button : '');
    $('boxNote').value = notes[keyOf(s)] || '';
}
$('boxNote').oninput = e => {
    const k = keyOf(shown[at]);
    if (e.target.value.trim()) notes[k] = e.target.value; else delete notes[k];
    saveNotes();
};
$('box').addEventListener('close', render);
$('box').addEventListener('click', e => { if (e.target.id === 'boxStage') $('box').close(); });
document.addEventListener('keydown', e => {
    if (!$('box').open || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowRight') { at = (at + 1) % shown.length; fillBox(); }
    else if (e.key === 'ArrowLeft') { at = (at - 1 + shown.length) % shown.length; fillBox(); }
    else if (e.key.toLowerCase() === 'c') { boxCompare = !boxCompare; fillBox(); }
    else if (e.key.toLowerCase() === 'n') { e.preventDefault(); $('boxNote').focus(); }
});

// Notes out, as Markdown to paste into a review.
function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 1800); }
$('copy').onclick = async () => {
    const lines = DATA.shots.filter(s => notes[keyOf(s)]).map(s => '- **' + s.position + ' / ' + s.state + ' · ' + s.viewport + ' ' + s.view + '** (' + s.file + '): ' + notes[keyOf(s)].trim().replace(/\n+/g, ' '));
    const extra = Object.keys(notes).filter(k => !DATA.shots.some(s => keyOf(s) === k)).map(k => '- **' + k.replace(/\|/g, ' / ') + '** (not in this run): ' + notes[k].trim().replace(/\n+/g, ' '));
    if (!lines.length && !extra.length) { toast('No notes yet'); return; }
    const md = '## Screenshot notes\nRun ' + DATA.meta.takenAt + ', commit ' + DATA.meta.commit + (DATA.meta.dirty ? ' (uncommitted changes)' : '') + '\n\n' + lines.concat(extra).join('\n') + '\n';
    try { await navigator.clipboard.writeText(md); toast('Copied ' + (lines.length + extra.length) + ' notes'); }
    catch { prompt('Copy the notes:', md); }
};
$('clear').onclick = () => { if (confirm('Delete every note?')) { for (const k of Object.keys(notes)) delete notes[k]; saveNotes(); render(); } };

render();
</script>
</body>
</html>
`;
