// Screenshots of the Meridian 3D board in every state worth reviewing, and a
// gallery to look through them. See README.md in this folder.
//
//   npm run shots                          the core set (builds a dev bundle first)
//   npm run shots -- --url http://localhost:4200   use a running `ng serve` instead
//   npm run shots -- --suite full          every state, viewport and view
//   npm run shots -- --theme abyss         in another of the table's themes
//   npm run shots -- --viewports phone --states staged
//   npm run shots:view                     serve the gallery at http://localhost:4420
//   node tools/screenshots/shots.mjs gallery   rewrite the gallery from the last run
//   npm run shots -- --evidence gem-ghost --before --states staged:gem   evidence for a change:
//   npm run shots -- --evidence gem-ghost --after  --states staged:gem   (same filters both times)
import { spawn } from 'node:child_process';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeEvidence } from './evidence.mjs';
import { writeGallery } from './gallery.mjs';
import { findPositions } from './positions.mjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const pwa = path.resolve(here, '../..');
const outRoot = path.join(pwa, 'screenshots');
const buildDir = path.join(pwa, 'dist', 'screenshots');

// ─── Options ────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
const flag = name => argv.includes(`--${name}`);
const value = (name, fallback) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};
const list = name => value(name, '')?.split(',').filter(Boolean) ?? [];

/** The screen sizes shots are taken at. Phones and tablets report touch, so the HUD shows its touch wording. */
export const VIEWPORTS = {
    desktop: { width: 1920, height: 1080, deviceScaleFactor: 1 },
    laptop: { width: 1366, height: 768, deviceScaleFactor: 1 },
    tablet: { width: 820, height: 1180, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

/** What each state shows, for captions. */
const STATE_LABEL = {
    idle: 'Nothing chosen',
    'peek:evolve': 'Pointing at the Evolve chip',
    'peek:attack': 'Pointing at the Attack chip',
    'peek:rune': 'Pointing at the Rune chip',
    'peek:gem': 'Pointing at the Gem chip',
    'peek:warp': 'Pointing at the Warp chip',
    'peek:pull': 'Pointing at Pull (Force preview)',
    'kind:evolve': 'Evolve chosen',
    'kind:attack': 'Attack chosen',
    'kind:rune': 'Rune chosen',
    'kind:gem': 'Gem chosen',
    'kind:warp': 'Warp chosen',
    'hover:evolve': 'Hovering an Evolve target (preview, not locked in)',
    'hover:attack': 'Hovering an Attack target (preview, not locked in)',
    'hover:rune': 'Hovering a Rune target (preview, not locked in)',
    'staged:evolve': 'Evolve locked in, waiting for Confirm',
    'staged:attack': 'Attack locked in, waiting for Confirm',
    'staged:rune': 'Rune locked in, waiting for Confirm',
    'staged:gem': 'Gem locked in, waiting for Confirm',
    'staged:warp': 'Warp locked in, waiting for Confirm',
    'staged:pull': 'Pull locked in, waiting for Confirm',
    'peek:die': 'Pointing at a pool die (its squares lit)',
    pick: 'A pool die picked, waiting for Confirm',
    drag: 'Dragging a die',
    die: 'One die chosen',
    pair: 'Both dice chosen as a pair',
    alternatives: 'Locked in on a square with other moves',
    setup: 'Setup dialog',
    rules: 'Rules dialog',
    playtests: 'Playtests dialog',
    log: 'Log open',
    victory: 'Result dialog',
    'victory-dismissed': 'Result dialog closed',
};

const MOVE_ORDER = ['evolve', 'attack', 'rune', 'gem', 'warp'];

/**
 * The states to shoot in one position, from what is open there (`info`, read
 * from the page). `full` takes every state; `core` keeps the full set for the
 * richest position and a few telling states for the others.
 */
function statesFor(position, info, suite) {
    if (position.id === 'draft') return ['idle', 'peek:die', 'pick', 'drag'];
    if (position.id === 'bot-turn') return ['idle'];
    if (position.id.startsWith('win-')) return ['victory', 'victory-dismissed'];
    const kinds = MOVE_ORDER.filter(k => info.kinds.includes(k));
    const all = [
        'idle',
        ...kinds.slice(0, 1).map(k => `peek:${k}`),
        ...kinds.map(k => `kind:${k}`),
        ...kinds.filter(k => ['evolve', 'attack', 'rune'].includes(k)).slice(0, 1).map(k => `hover:${k}`),
        ...kinds.map(k => `staged:${k}`),
        ...(info.kinds.includes('pull') ? ['peek:pull', 'staged:pull'] : []),
        ...(info.held >= 1 ? ['die'] : []),
        ...(info.pairable ? ['pair'] : []),
        ...(info.alternatives ? ['alternatives'] : []),
        ...(info.held >= 1 ? ['drag'] : []),
    ];
    if (suite === 'full' || position.id === 'act-rich') return position.id === 'act-rich' ? [...all, 'log', 'setup', 'rules', 'playtests'] : all;
    return ['idle', 'die', ...(info.pairable ? ['pair'] : []), ...kinds.slice(0, 1).map(k => `staged:${k}`)];
}

/** Which viewports and views each position and state is shot in. */
function combosFor(suite, positionId, state) {
    if (suite === 'full') return Object.keys(VIEWPORTS).flatMap(v => ['tilt', 'top'].map(view => [v, view]));
    const combos = [['desktop', 'tilt'], ['phone', 'tilt']];
    if (positionId === 'act-rich' && ['idle', 'staged:evolve', 'kind:attack'].includes(state)) combos.push(['desktop', 'top'], ['phone', 'top']);
    if (positionId === 'act-rich' && state === 'idle') combos.push(['laptop', 'tilt'], ['tablet', 'tilt']);
    return combos;
}

// ─── Run ────────────────────────────────────────────────────────────────────

async function run() {
    const started = Date.now();
    // The commit, and whether the app or the engine had uncommitted changes (the tools themselves don't count).
    const source = { commit: git('rev-parse --short HEAD'), dirty: !!git('status --porcelain -- src ../models/src') };
    const suite = value('suite', 'core');
    const only = { viewports: list('viewports'), views: list('views'), positions: list('positions'), states: list('states') };
    // The table's look (`celestial`, `abyss`); the page's own default when not given.
    const theme = value('theme', '');
    const png = flag('png');
    // Evidence: the shots go to evidence/<slug>/before or /after instead of latest/.
    const evidence = value('evidence', null)?.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || null;
    const phase = flag('before') ? 'before' : flag('after') ? 'after' : null;
    if (evidence && !phase) throw new Error('--evidence needs --before or --after.');
    if (evidence && png) throw new Error('Evidence is kept as JPEG: leave out --png.');

    // The app: a running dev server, or a development build served here (the
    // shots need Angular's dev-mode `ng` hooks, which production builds drop).
    let url = value('url', null);
    let server = null;
    if (!url) {
        if (!flag('no-build') || !fs.existsSync(path.join(buildDir, 'browser', 'index.html'))) await build();
        server = await serveDir(path.join(buildDir, 'browser'), 0, true);
        url = `http://localhost:${server.address().port}`;
    }
    url = url.replace(/\/$/, '');

    console.log('Finding positions…');
    const positions = findPositions().filter(p => !only.positions.length || only.positions.some(f => p.id.includes(f)));

    // Keep the last run to compare against (evidence runs leave latest/ alone).
    const latest = evidence ? path.join(outRoot, 'evidence', evidence, phase) : path.join(outRoot, 'latest');
    const previous = path.join(outRoot, 'previous');
    if (evidence) fs.rmSync(latest, { recursive: true, force: true });
    else if (fs.existsSync(latest)) {
        fs.rmSync(previous, { recursive: true, force: true });
        fs.renameSync(latest, previous);
    }
    fs.mkdirSync(latest, { recursive: true });

    const { chromium } = require('playwright-core');
    const browser = await launch(chromium);
    const shots = [];
    const wantViewports = Object.keys(VIEWPORTS).filter(v => !only.viewports.length || only.viewports.includes(v));
    try {
        for (const viewport of wantViewports) {
            const context = await browser.newContext({ viewport: { width: VIEWPORTS[viewport].width, height: VIEWPORTS[viewport].height }, ...VIEWPORTS[viewport] });
            const page = await context.newPage();
            page.on('pageerror', e => console.warn(`  page error: ${e.message}`));
            await page.goto(`${url}/meridian-3d${theme ? `?theme=${theme}` : ''}`, { waitUntil: 'load' });
            await page.waitForFunction(() => window.ng && document.querySelector('app-meridian-stage'), null, { timeout: 30000 });
            await page.evaluate(inPage, { cmd: 'init' });

            for (const view of ['tilt', 'top']) {
                if (only.views.length && !only.views.includes(view)) continue;
                let viewSet = false;
                for (const position of positions) {
                    // Load a position only if some shot of it is taken at this viewport and view.
                    const wanted = ['idle', 'staged:evolve', 'kind:attack', 'victory'].some(s => combosFor(suite, position.id, s).some(([v, w]) => v === viewport && w === view));
                    if (!wanted) continue;
                    if (!viewSet) {
                        await page.evaluate(inPage, { cmd: 'view', top: view === 'top' });
                        viewSet = true;
                    }
                    // The states come from what the position offers, read from the page.
                    const info = await page.evaluate(inPage, { cmd: 'load', position });
                    for (const state of statesFor(position, info, suite)) {
                        if (only.states.length && !only.states.some(f => state.includes(f))) continue;
                        if (!combosFor(suite, position.id, state).some(([v, w]) => v === viewport && w === view)) continue;
                        const caption = await page.evaluate(inPage, { cmd: 'state', state });
                        const name = `${position.id}__${state.replace(':', '-')}__${viewport}-${view}.${png ? 'png' : 'jpg'}`;
                        await page.screenshot({ path: path.join(latest, name), type: png ? 'png' : 'jpeg', ...(png ? {} : { quality: 86 }) });
                        shots.push({
                            file: name,
                            previous: !evidence && fs.existsSync(path.join(previous, name)) ? `../previous/${name}` : null,
                            position: position.id,
                            state,
                            stateLabel: STATE_LABEL[state] ?? state,
                            viewport,
                            view,
                            ...caption,
                        });
                        process.stdout.write(`\r  ${shots.length} shots · ${viewport} · ${view} · ${position.id} · ${state}`.padEnd(90));
                    }
                }
            }
            await context.close();
        }
        process.stdout.write('\n');

        const meta = {
            takenAt: new Date().toISOString(),
            // The code as it was built, read before the build (a commit made during a long run doesn't relabel it).
            ...source,
            url: value('url', null) ?? 'development build',
            suite,
            seconds: Math.round((Date.now() - started) / 1000),
            positions: positions.map(p => ({ id: p.id, label: p.label, seed: p.seed, actions: p.actions.length, human: p.human, facts: p.facts })),
            viewports: VIEWPORTS,
        };
        fs.writeFileSync(path.join(latest, 'manifest.json'), JSON.stringify({ meta, shots }, null, 2));
        if (evidence) {
            // The browser stays open to stitch each before/after pair into one image.
            const set = await writeEvidence({ outRoot, slug: evidence, browser, title: value('title', null), note: value('note', null) });
            console.log(`${shots.length} ${phase} shots in ${meta.seconds}s → ${set.dir}`);
            if (set.pairs) console.log(`${set.pairs} before/after pairs: http://localhost:4420/evidence/${evidence}/  (npm run shots:view)`);
            else console.log(`Now change the code and take the ${phase === 'before' ? 'after' : 'before'} shots with the same filters.`);
            // The gallery links to the evidence once there is some.
            const last = path.join(outRoot, 'latest', 'manifest.json');
            if (fs.existsSync(last)) writeGallery(outRoot, JSON.parse(fs.readFileSync(last, 'utf8')));
        } else {
            writeGallery(outRoot, { meta, shots });
            console.log(`${shots.length} shots in ${meta.seconds}s → ${path.join(outRoot, 'index.html')}`);
            console.log('View them with: npm run shots:view  (http://localhost:4420)');
        }
    } finally {
        await browser.close();
        server?.close();
    }
}

/** Chrome if it is installed, else Edge; both use the real GPU for WebGL. */
async function launch(chromium) {
    for (const channel of ['chrome', 'msedge']) {
        try {
            return await chromium.launch({ channel, headless: !flag('headed') });
        } catch {
            // Try the next browser.
        }
    }
    throw new Error('Neither Chrome nor Edge could be started. Install one, or set up a Playwright browser.');
}

function build() {
    console.log('Building a development bundle…');
    return new Promise((resolve, reject) => {
        const child = spawn(`npx ng build --configuration development --output-path "${buildDir}"`, { cwd: pwa, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
        let log = '';
        child.stdout.on('data', d => (log += d));
        child.stderr.on('data', d => (log += d));
        child.on('close', code => (code === 0 ? resolve() : reject(new Error(`ng build failed:\n${log}`))));
    });
}

function git(args) {
    try {
        return execSync(`git ${args}`, { cwd: pwa, encoding: 'utf8' }).trim();
    } catch {
        return '';
    }
}

// ─── Static server ──────────────────────────────────────────────────────────

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

/** Serves `dir`; with `spa`, unknown paths get index.html. Resolves once listening. */
function serveDir(dir, port, spa) {
    const root = path.resolve(dir);
    const server = http.createServer((req, res) => {
        const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        let file = path.normalize(path.join(root, rel));
        if (!file.startsWith(root)) {
            res.writeHead(403).end();
            return;
        }
        if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
            const index = path.join(file, 'index.html');
            if (fs.existsSync(index)) file = index;
            else if (spa) file = path.join(root, 'index.html');
            else {
                res.writeHead(404).end('Not found');
                return;
            }
        }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
        fs.createReadStream(file).pipe(res);
    });
    return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve(server)));
}

async function serveGallery(port) {
    if (!fs.existsSync(path.join(outRoot, 'index.html'))) {
        console.error('No shots yet: run `npm run shots` first.');
        process.exit(1);
    }
    await serveDir(outRoot, port, false);
    console.log(`Gallery at http://localhost:${port}  (Ctrl+C to stop)`);
}

// ─── In the page ────────────────────────────────────────────────────────────
// Runs inside the browser (Playwright serializes it), so it can't use anything
// from this module: every helper lives in its body. It drives the page's own
// MeridianController through Angular's dev-mode `ng` hooks.

async function inPage({ cmd, position, state, top }) {
    const stage = document.querySelector('app-meridian-stage');
    const g = window.ng.getComponent(stage).game;
    const page = window.ng.getComponent(document.querySelector('app-meridian-3d-page'));
    const wait = ms => new Promise(r => setTimeout(r, ms));
    // Waits for the scene's animations to finish, `ms` more for fades, then
    // until the camera has stopped easing (framing, the top view, the intro),
    // so a shot and the square measured in it line up.
    const settle = async ms => {
        for (let i = 0; i < 400 && g.busy(); i++) await wait(50);
        await wait(ms);
        const camera = window.ng.getComponent(stage).world?.camera;
        if (!camera) return;
        let still = 0;
        for (let i = 0; i < 60 && still < 3; i++) {
            const at = camera.position.clone();
            const facing = camera.quaternion.clone();
            await wait(100);
            // The tabletop camera drifts slowly forever (about 0.002 a tenth of a second); the framing ease is far faster.
            still = camera.position.distanceTo(at) < 4e-3 && camera.quaternion.angleTo(facing) < 5e-4 ? still + 1 : 0;
        }
    };
    const reset = () => {
        window.ng.getComponent(stage).world?.dice.setDrag(null);
        g.dragDie.set(null);
        g.peekDie.set(null);
        g.chosenDice.set([]);
        g.moveKind.set(null);
        g.peekKind.set(null);
        g.staged.set(null);
        g.hovered.set(null);
        g.hoveredMove.set(null);
        g.setupOpen.set(false);
        g.rulesOpen.set(false);
        g.playtestsOpen.set(false);
        g.victoryDismissed.set(false);
        page.setLog(false);
    };
    const firstOf = kind => [...g.squareMoves().values()].flat().find(m => m.kind === kind) ?? g.moves().find(m => m.kind === kind);

    if (cmd === 'init') {
        // The bot never moves on its own here, and nothing plays sound.
        g.botDelayMs = 1e9;
        if (page.soundOn()) page.toggleSound();
        return null;
    }
    if (cmd === 'view') {
        page.setTopView(top);
        await wait(1800);
        return null;
    }
    if (cmd === 'load') {
        reset();
        g.setMode('bot');
        g.setHumanSide(position.human);
        g.openPlaytest({
            id: `shot-${position.id}`,
            playedAt: '',
            rules: 'v3.8',
            options: position.options,
            seed: position.seed,
            mode: 'bot',
            humanSide: position.human,
            actions: position.actions,
            note: '',
        });
        await settle(2600);
        const s = g.state();
        const held = g.heldNow();
        const faces = new Map(s.dice.map(d => [d.id, d.face]));
        // A square whose moves differ by more than which of two same-faced dice they spend.
        const alternatives = [...g.squareMoves().values()].some(list => new Set(g.moves().filter(m => m.target && list.some(x => x.target.row === m.target.row && x.target.col === m.target.col)).map(m => m.kind + m.dice.map(id => faces.get(id)).sort().join())).size > 1);
        // Whether the two dice in hand pair: choose both and see.
        let pairable = false;
        if (held.length === 2) {
            g.onHandDie(held[0]);
            g.onHandDie(held[1]);
            pairable = !!g.selectedPair();
            reset();
        }
        return { kinds: g.moveMenu().map(k => k.kind), held: held.length, pairable, alternatives };
    }
    if (cmd === 'state') {
        reset();
        const [kind, arg] = state.split(':');
        const held = g.heldNow();
        switch (kind) {
            case 'peek':
                if (arg === 'pull') g.hoveredMove.set(g.pullMove()?.action ?? null);
                else if (arg === 'die') g.peekDie.set(g.pool()[0]?.id ?? null);
                else g.peekKind.set(arg);
                break;
            case 'pick': {
                const die = g.pool()[0];
                if (die) g.onPoolDie(die);
                break;
            }
            case 'drag': {
                // A drag as a pointer makes it: the die held where the ray to the
                // pointer meets the drag height, over a target square (or, in the
                // draft, off the tray toward the rack).
                const world = window.ng.getComponent(stage).world;
                const y = -world.dragPlane.constant;
                const along = ground => {
                    const cam = world.camera.position;
                    const t = (y - ground.y) / (cam.y - ground.y);
                    return ground.clone().lerp(cam, t);
                };
                const s = g.state();
                if (s.phase === 'draft') {
                    const die = g.pool()[0];
                    if (!die || !g.startDrag(die.id)) break;
                    const spot = world.layout.rack[s.turn].clone().lerp(world.layout.tray.center, 0.35);
                    world.dice.setDrag(die.id, along(spot));
                } else {
                    const die = held[0];
                    if (!die || !g.startDrag(die.id)) break;
                    const first = [...g.squareMoves().values()][0]?.[0];
                    const tile = first?.target && world.board.tiles.find(t => t.userData.position?.row === first.target.row && t.userData.position?.col === first.target.col);
                    if (tile) {
                        g.hovered.set(first.target);
                        world.dice.setDrag(die.id, along(tile.getWorldPosition(tile.position.clone())));
                    }
                }
                break;
            }
            case 'kind':
                g.chooseKind(arg);
                break;
            case 'hover': {
                const m = firstOf(arg);
                if (m?.target) g.hovered.set(m.target);
                break;
            }
            case 'staged': {
                if (arg === 'pull') {
                    g.chooseKind('pull');
                    break;
                }
                g.chooseKind(arg);
                if (!g.stagedMove()) {
                    const m = firstOf(arg);
                    if (m) g.stage(m.action);
                }
                break;
            }
            case 'die':
                if (held[0]) g.onHandDie(held[0]);
                break;
            case 'pair':
                if (held.length === 2) {
                    g.onHandDie(held[0]);
                    g.onHandDie(held[1]);
                }
                break;
            case 'alternatives': {
                const faces = new Map(g.state().dice.map(d => [d.id, d.face]));
                const key = m => m.kind + m.dice.map(id => faces.get(id)).sort().join();
                for (const list of g.squareMoves().values()) {
                    const at = list[0].target;
                    const here = g.moves().filter(m => m.target && m.target.row === at.row && m.target.col === at.col);
                    if (new Set(here.map(key)).size > 1) {
                        g.onCell(at);
                        break;
                    }
                }
                break;
            }
            case 'setup':
                g.setupOpen.set(true);
                break;
            case 'rules':
                g.rulesOpen.set(true);
                break;
            case 'playtests':
                g.playtestsOpen.set(true);
                break;
            case 'log':
                page.setLog(true);
                break;
            case 'victory-dismissed':
                g.victoryDismissed.set(true);
                break;
        }
        await settle(900);
        // An element's words, without its icons (Material symbols are words drawn as glyphs).
        const text = sel => {
            const node = document.querySelector(sel)?.cloneNode(true);
            if (!node) return '';
            node.querySelectorAll('.material-symbols-outlined').forEach(icon => icon.remove());
            return node.textContent.replace(/\s+/g, ' ').trim();
        };
        // Where the move's square is on screen (CSS px), for close-ups: the
        // staged or hovered square's tile, projected through the 3D camera.
        // `pitch` is the distance to the next tile, so a close-up can take a
        // few squares around it.
        const focusOf = () => {
            const target = g.stagedMove()?.target ?? g.hovered();
            const world = window.ng.getComponent(stage).world;
            if (!target || !world) return null;
            const tileAt = (row, col) => world.board.tiles.find(t => t.userData.position?.row === row && t.userData.position?.col === col);
            const tile = tileAt(target.row, target.col);
            const next = tileAt(target.row, target.col === 0 ? 1 : target.col - 1);
            if (!tile || !next) return null;
            const box = stage.querySelector('canvas').getBoundingClientRect();
            const screen = mesh => {
                const p = mesh.getWorldPosition(mesh.position.clone()).project(world.camera);
                return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height };
            };
            const a = screen(tile);
            const b = screen(next);
            return { x: Math.round(a.x), y: Math.round(a.y), pitch: Math.round(Math.hypot(a.x - b.x, a.y - b.y)) };
        };
        // The action button names the staged move; otherwise the bar's Pull button.
        return { prompt: text('app-hud-action-bar .prompt'), button: text('app-hud-primary-action .pab') || text('app-hud-action-bar .context'), focus: focusOf() };
    }
    return null;
}

// ─── Start ──────────────────────────────────────────────────────────────────

if (argv[0] === 'serve') await serveGallery(Number(value('port', 4420)));
else if (argv[0] === 'gallery') writeGallery(outRoot, JSON.parse(fs.readFileSync(path.join(outRoot, 'latest', 'manifest.json'), 'utf8')));
else await run();
