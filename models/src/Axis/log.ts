import { PlayerSide } from '../Player/Player';
import { GameEvent, GameEventPayload } from './events';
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

	for (const e of events) {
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
				const { player, position, element, wild, tier, allies } = e.payload;
				// Its tier comes from the allies around it.
				const from = ` (${allies.length} ${allies.length === 1 ? 'ally' : 'allies'})`;
				line(player, `${sideName(player)} seeds ${/^[aeiou]/i.test(tier) ? 'an' : 'a'} ${TIER_NAME[tier]} on ${coordName(position)} with ${wild ? 'Wild' : faceName(element)}${from}.`, true);
				break;
			}
			case 'Die Used': {
				const { player, face, position, tier } = e.payload;
				// An Atom can't rise: a Grow on one sends it nova.
				if (tier === 'atom') line(player, `${sideName(player)} sends the Atom on ${coordName(position)} nova with ${faceName(face)}: all eight squares around.`, true);
				else line(player, `${sideName(player)} grows ${coordName(position)} with ${faceName(face)}.`, true);
				break;
			}
			case 'Ring Orbited': {
				const n = e.payload.moves.length;
				line(null, `The ring turns a square clockwise, carrying ${n === 1 ? 'one piece' : `${n} pieces`}.`);
				break;
			}
			case 'Force Step Broken': {
				const { player, target } = e.payload;
				line(player, `${sideName(player)} breaks a step off the Force: ${sideName(player)} now wins at ${target}.`);
				break;
			}
			case 'Atom Nuked': {
				const { player, faces, position, force, tier } = e.payload;
				const dice = faces.length === 1 ? faceName(faces[0]) : faces[0] === faces[1] ? `two ${faceName(faces[0])} dice` : faces.map(faceName).join(' and ');
				line(player, `${sideName(player)} nukes the ${TIER_NAME[tier ?? 'atom']} at ${coordName(position)} with ${dice} for +${force}.`, true);
				break;
			}
			case 'Atom Pulled':
				effect(`${coordName(e.payload.position)} pulls`);
				break;
			case 'Dice Pulled': {
				const { player, faces, force } = e.payload;
				line(player, `${sideName(player)} pulls +${force} with ${faces.map(faceName).join(' and ')}.`, true);
				break;
			}
			case 'Turn Passed':
				line(e.payload.player, `${sideName(e.payload.player)} has no move and passes.`);
				break;
			case 'Piece Hacked':
				effect(`${e.payload.to ? 'Hacked' : 'Voided'} ${coordName(e.payload.position)}`);
				break;
			case 'Piece Grown':
				// A die's Grow already names its square.
				if (e.payload.cause !== 'direct') effect(`Grew ${coordName(e.payload.position)}`);
				break;
			case 'Force Moved':
				effect(`Force ${forceText(e.payload.to)}`);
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

/** Each tier's name as players read it. */
export const TIER_NAME: Record<Tier, string> = { rune: 'Rune', spar: 'Spar', core: 'Core', atom: 'Atom' };

const ENDING_TEXT: Record<Ending, string> = {
	'cycle-cap': 'the last cycle is over',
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
