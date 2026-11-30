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

	for (const e of events) {
		switch (e.type) {
			case 'Cycle Started':
				cycle = e.payload.cycle;
				line(null, `Cycle ${cycle}: ${sideName(e.payload.lead)} leads.`);
				break;
			case 'Dice Rolled':
				if (out.length) out[out.length - 1].text += ` Rolled ${e.payload.faces.map(faceName).join(', ')}.`;
				break;
			case 'Die Drafted': {
				const { player, face, forced } = e.payload;
				line(player, forced ? `${sideName(player)} takes ${faceName(face)}: no choice left.` : `${sideName(player)} drafts ${faceName(face)}.`);
				break;
			}
			case 'Piece Cast': {
				const { player, position, element, wild, tier, pairDieId } = e.payload;
				const dice = pairDieId === undefined ? (wild ? 'Wild' : faceName(element)) : wild ? 'two Wilds' : `${/^[aeiou]/i.test(element) ? 'an' : 'a'} ${faceName(element)} pair`;
				line(player, `${sideName(player)} casts a ${tier === 'gem' ? 'Gem' : 'Rune'} on ${coordName(position)} with ${dice}.`, true);
				break;
			}
			case 'Die Used': {
				const { player, face, position, use } = e.payload;
				line(player, `${sideName(player)} ${DIE_USE_VERB[use]} ${coordName(position)} with ${faceName(face)}.`, true);
				break;
			}
			case 'Piece Warped': {
				const { player, face, position, tier } = e.payload;
				line(player, `${sideName(player)} warps the ${TIER_NAME[tier]} at ${coordName(position)} with ${faceName(face)}.`, true);
				break;
			}
			case 'Atom Nuked': {
				const { player, faces, position, force } = e.payload;
				const dice = faces.length === 1 ? faceName(faces[0]) : faces[0] === faces[1] ? `two ${faceName(faces[0])} dice` : faces.map(faceName).join(' and ');
				line(player, `${sideName(player)} nukes the Atom at ${coordName(position)} with ${dice} for +${force}.`, true);
				break;
			}
			case 'Energy Drained':
				effect(`Drained ${coordName(e.payload.position)}`);
				break;
			case 'Piece Shifted': {
				const { player, faces, from, to, tier, swapped } = e.payload;
				const swap = swapped ? `, swapping with the ${TIER_NAME[swapped]} there` : '';
				line(player, `${sideName(player)} shifts the ${TIER_NAME[tier]} from ${coordName(from)} to ${coordName(to)}${swap} with ${faces.map(faceName).join(' and ')}.`, true);
				break;
			}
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
			case 'Piece Attacked':
				effect(`${e.payload.to ? 'Devolved' : 'Broke'} ${coordName(e.payload.position)}`);
				break;
			case 'Piece Cracked':
				effect(`Cracked ${coordName(e.payload.position)}`);
				break;
			case 'Piece Healed':
				effect(`Healed ${coordName(e.payload.position)}`);
				break;
			case 'Piece Evolved':
				// A die's Evolve already names its square.
				if (e.payload.cause !== 'direct') effect(`Evolved ${coordName(e.payload.position)}`);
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
			case 'Pulse Fired':
				break;
		}
	}
	close();
	return out;
}

/** What a die does to the piece it is used on, as a verb: "Light evolves B2". */
export const DIE_USE_VERB: Record<DieUse, string> = {
	evolve: 'evolves',
	attack: 'attacks',
	pulse: 'pulses the Atom on',
};

/** Each tier's name as players read it: the second tier is the Spar (the Gem before v3.13). */
export const TIER_NAME: Record<Tier, string> = { rune: 'Rune', gem: 'Spar', core: 'Core', atom: 'Atom' };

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
