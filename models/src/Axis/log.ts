import { PlayerSide } from '../Player/Player';
import { DieUse, GameEvent, GameEventPayload } from './events';
import { coordName, faceName, sideName } from './rules';
import { Ending, LogEntry, Tier } from './types';

/**
 * The game log as a projection of the event stream: one line per decision, with
 * the effects it caused summarized on the same line. Pass every event since Game
 * Started (or any later suffix) to get the lines for those events.
 */
export function logOf(events: GameEvent[]): LogEntry[] {
	const out: LogEntry[] = [];
	let cycle = 0;
	let open: LogEntry | null = null;
	let effects: string[] = [];

	const close = () => {
		if (open && effects.length) open.text += ` ${effects.join('; ')}.`;
		open = null;
		effects = [];
	};
	const line = (player: PlayerSide | null, text: string, collectsEffects = false) => {
		close();
		const entry = { cycle, player, text };
		out.push(entry);
		if (collectsEffects) open = entry;
	};
	const effect = (text: string) => {
		if (open) effects.push(text);
	};

	for (const [i, e] of events.entries()) {
		switch (e.type) {
			case 'Cycle Started':
				cycle = e.payload.cycle;
				line(null, `Cycle ${cycle}: ${sideName(e.payload.lead)} leads.`);
				break;
			case 'Dice Rolled':
				if (out.length) out[out.length - 1].text += ` Rolled ${e.payload.faces.map(faceName).join(', ')}.`;
				break;
			case 'Die Picked': {
				const { player, face, forced } = e.payload;
				line(player, forced ? `${sideName(player)} takes ${faceName(face)}: no choice left.` : `${sideName(player)} picks ${faceName(face)}.`);
				break;
			}
			case 'Piece Seeded': {
				const { player, position, element, wild, tier, pairDieId, grow, allies, enemies } = e.payload;
				const dice = pairDieId === undefined ? (wild ? 'Wild' : faceName(element)) : wild ? 'two Wilds' : `${/^[aeiou]/i.test(element) ? 'an' : 'a'} ${faceName(element)} pair`;
				// v3.16: a Seed's tier comes from the allies around it.
				const against = enemies ? `, ${enemies.length} ${enemies.length === 1 ? 'enemy' : 'enemies'}` : '';
				const from = allies ? ` (${allies.length} ${allies.length === 1 ? 'ally' : 'allies'}${against})` : '';
				line(player, `${sideName(player)} ${grow ? 'grows' : 'seeds'} ${/^[aeiou]/i.test(tier) ? 'an' : 'a'} ${TIER_NAME[tier]} on ${coordName(position)} with ${dice}${from}.`, true);
				break;
			}
			case 'Die Used': {
				const { player, face, position, use, from, tier } = e.payload;
				// v3.15: an Atom can't rise, so a Grow on one only sends its + rays; Grown by tier (`growByTier`), it bursts.
				const bursts = use === 'grow' && events.slice(i + 1).some(x => x.type === 'Atom Burst' && x.payload.position.row === position.row && x.payload.position.col === position.col);
				if (bursts) line(player, `${sideName(player)} sets off the Atom on ${coordName(position)} with ${faceName(face)}: + and × rays.`, true);
				else if (use === 'grow' && tier === 'atom') line(player, `${sideName(player)} sends + rays from the Atom on ${coordName(position)} with ${faceName(face)}.`, true);
				else line(player, `${sideName(player)} ${DIE_USE_VERB[use]}${from ? ' from' : ''} ${coordName(position)} with ${faceName(face)}.`, true);
				break;
			}
			case 'Square Warped': {
				const { player, face, position, from, to } = e.payload;
				line(player, `${sideName(player)} warps ${coordName(position)} from ${faceName(from)} to ${faceName(to)} with ${faceName(face)}.`, true);
				break;
			}
			case 'Storm Raged': {
				const { player, faces, element } = e.payload;
				const dice = faces[0] === 'wild' ? 'two Wilds' : `two ${faceName(faces[0])} dice`;
				line(player, `${sideName(player)} raises a ${faceName(element)} Storm with ${dice}.`, true);
				break;
			}
			case 'Ring Orbited': {
				const n = e.payload.moves.length;
				const pieces = n === 1 ? 'one piece' : `${n} pieces`;
				line(null, e.payload.squares ? `The ring turns a square clockwise, carrying ${pieces}.` : `The ring turns: ${pieces} ${n === 1 ? 'moves' : 'move'} a square clockwise.`);
				break;
			}
			case 'Force Step Broken': {
				const { player, target } = e.payload;
				line(player, `${sideName(player)} breaks a step off the Force: ${sideName(player)} now wins at ${target}.`);
				break;
			}
			case 'Pieces Swapped': {
				const { player, face, from, to, tier, other } = e.payload;
				const mine = `the ${TIER_NAME[tier]} on ${coordName(from)}`;
				if (!other) line(player, `${sideName(player)} moves the ${TIER_NAME[tier]} from ${coordName(from)} to ${coordName(to)} with ${faceName(face)}.`, true);
				else {
					const theirs = other.owner === player ? `its ${TIER_NAME[other.tier]}` : `${sideName(other.owner)}'s ${TIER_NAME[other.tier]}`;
					line(player, `${sideName(player)} swaps ${mine} with ${theirs} on ${coordName(to)}, with ${faceName(face)}.`, true);
				}
				break;
			}
			case 'Atom Warped': {
				const { player, face, from, to } = e.payload;
				line(player, `${sideName(player)} warps the Atom from ${coordName(from)} to ${coordName(to)} with ${faceName(face)}.`, true);
				break;
			}
			case 'Atom Nuked': {
				const { player, faces, position, force, tier } = e.payload;
				const dice = faces.length === 1 ? faceName(faces[0]) : faces[0] === faces[1] ? `two ${faceName(faces[0])} dice` : faces.map(faceName).join(' and ');
				line(player, `${sideName(player)} nukes the ${TIER_NAME[tier ?? 'atom']} at ${coordName(position)} with ${dice} for +${force}.`, true);
				break;
			}
			case 'Atom Burst': {
				const { player, position, force } = e.payload;
				line(player, `${sideName(player)}'s Atom on ${coordName(position)} bursts: +${force}.`, true);
				break;
			}
			case 'Energy Drained':
				effect(`Drained ${coordName(e.payload.position)}`);
				break;
			case 'Dice Pulled': {
				const { player, faces, force, element } = e.payload;
				// A Wild's Pull names the element it counted.
				const from = element && faces.length === 1 && faces[0] === 'wild' ? ` (${faceName(element)})` : '';
				line(player, `${sideName(player)} pulls +${force} with ${faces.map(faceName).join(' and ')}${from}.`, true);
				break;
			}
			case 'Turn Passed':
				line(e.payload.player, `${sideName(e.payload.player)} has no move and passes.`);
				break;
			case 'Piece Hacked':
				effect(`${e.payload.to ? 'Hacked' : 'Voided'} ${coordName(e.payload.position)}`);
				break;
			case 'Piece Chipped':
				effect(`Chipped ${coordName(e.payload.position)}`);
				break;
			case 'Piece Healed':
				effect(`Healed ${coordName(e.payload.position)}`);
				break;
			case 'Piece Grown':
				// A die's Grow already names its square.
				if (e.payload.cause !== 'direct') effect(`Grew ${coordName(e.payload.position)}`);
				break;
			case 'Force Moved':
				// The board's drift, at a cycle's end, is no one's move: its own line.
				if (e.payload.cause === 'drift') line(null, `The board draws the Force toward ${sideName(e.payload.player)}: more Atoms. Force ${forceText(e.payload.to)}.`);
				else effect(`Force ${forceText(e.payload.to)}`);
				break;
			case 'Game Ended':
				line(e.payload.winner === 'draw' ? null : e.payload.winner, endText(e.payload));
				break;
			case 'Cycle Ended':
				close();
				break;
			case 'Game Started':
			case 'Turn Started':
			case 'Wave Fired':
				break;
		}
	}
	close();
	return out;
}

/** What a die does to the piece it is used on, as a verb: "Light grows B2". */
export const DIE_USE_VERB: Record<DieUse, string> = {
	grow: 'grows',
	hack: 'hacks',
};

/** Each tier's name as players read it: the second tier is the Spar (the Gem before v3.13). */
export const TIER_NAME: Record<Tier, string> = { rune: 'Rune', spar: 'Spar', core: 'Core', atom: 'Atom' };

const ENDING_TEXT: Record<Ending, string> = {
	'full-board': 'the board is full',
	'cycle-cap': 'the last cycle is over',
	'deadlock': 'no one can act',
};

/** A position on the Force track as players say it: "Light 2", "Dark 1" or "even". */
export const forceText = (force: number): string => (force > 0 ? `Light ${force}` : force < 0 ? `Dark ${-force}` : 'even');

function endText(p: GameEventPayload<'Game Ended'>): string {
	if (p.winner !== 'draw' && p.reason === 'atommate' && p.line) {
		return `${sideName(p.winner)} lines up four Atoms, ${coordName(p.line[0])} to ${coordName(p.line[3])}, and wins by Atommate.`;
	}
	if (p.winner !== 'draw' && p.reason === 'forcebreak') {
		return `The Force reaches ${Math.abs(p.force)} on ${sideName(p.winner)}'s side. ${sideName(p.winner)} wins by Forcebreak.`;
	}
	const why = p.ending ? ` (${ENDING_TEXT[p.ending]})` : '';
	const tally = `Atoms: Light ${p.atoms.light}, Dark ${p.atoms.dark}${why}.`;
	return `${tally} ${p.winner === 'draw' ? 'The game is a draw.' : `${sideName(p.winner)} wins by Atoms.`}`;
}
