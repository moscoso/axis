import { PlayerSide } from '../Player/Player';
import { MeridianEvent, MeridianEventPayload, TargetEffect } from './events';
import { coordName, faceName, sideName } from './rules';
import { CrystalEnding, LogEntry } from './types';

/**
 * The game log as a projection of the event stream: one line per decision, with
 * the effects it caused summarized on the same line. Pass every event since Game
 * Started (or any later suffix) to get the lines for those events.
 *
 * It speaks the players' words: Runes, Gems and Atoms (the engine's Exhausted
 * Runes, Charged Runes and Crystals) are Cast, Evolve up a tier and are
 * Devolved by attacks (a Rune breaks); the Force is the engine's Rift; the
 * wins are Forcebreak and Atommate.
 */
export function logOf(events: MeridianEvent[]): LogEntry[] {
	const out: LogEntry[] = [];
	let round = 0;
	let open: LogEntry | null = null;
	let effects: string[] = [];

	const close = () => {
		if (open && effects.length) open.text += ` ${effects.join('; ')}.`;
		open = null;
		effects = [];
	};
	const line = (player: PlayerSide | null, text: string, collectsEffects = false) => {
		close();
		const entry = { round, player, text };
		out.push(entry);
		if (collectsEffects) open = entry;
	};
	const effect = (text: string) => {
		if (open) effects.push(text);
	};

	for (const e of events) {
		switch (e.type) {
			case 'Round Started':
				round = e.payload.round;
				line(null, `Cycle ${round}: ${sideName(e.payload.lead)} leads.`);
				break;
			case 'Dice Rolled':
				if (out.length) out[out.length - 1].text += ` Rolled ${e.payload.faces.map(faceName).join(', ')}.`;
				break;
			case 'Die Drafted': {
				const { player, face, forced } = e.payload;
				line(player, forced ? `${sideName(player)} takes the last die, ${faceName(face)}.` : `${sideName(player)} drafts ${faceName(face)}.`);
				break;
			}
			case 'Rune Placed': {
				const { player, position, element, wild, state, pairDieId } = e.payload;
				const dice = pairDieId === undefined ? (wild ? 'Wild' : faceName(element)) : wild ? 'two Wilds' : `${/^[aeiou]/i.test(element) ? 'an' : 'a'} ${faceName(element)} pair`;
				line(player, `${sideName(player)} casts a ${state === 'active' ? 'Gem' : 'Rune'} on ${coordName(position)} with ${dice}.`, true);
				break;
			}
			case 'Rune Targeted': {
				const { player, face, position, effect: what } = e.payload;
				line(player, `${sideName(player)} ${TARGET_VERB[what]} ${coordName(position)} with ${faceName(face)}.`, true);
				break;
			}
			case 'Crystal Transmuted': {
				const { player, element, position } = e.payload;
				line(player, `${sideName(player)} warps the Atom at ${coordName(position)} with ${/^[aeiou]/i.test(element) ? 'an' : 'a'} ${faceName(element)} pair.`, true);
				break;
			}
			case 'Dice Passed': {
				const { player, faces, auto } = e.payload;
				const dice = faces.length === 1 ? `the ${faceName(faces[0])} die` : `${faces.length} dice (${faces.map(faceName).join(', ')})`;
				line(player, `${sideName(player)} ${auto ? 'has no move and passes' : 'passes'} ${dice}.`, true);
				break;
			}
			case 'Crystal Cracked':
			case 'Rune Exhausted':
				effect(`Devolved ${coordName(e.payload.position)}`);
				break;
			case 'Rune Shattered':
				effect(`Broke ${coordName(e.payload.position)}`);
				break;
			case 'Rune Charged':
				// A die's Evolve already names its square.
				if (e.payload.cause !== 'direct') effect(`Evolved ${coordName(e.payload.position)}`);
				break;
			case 'Rune Crystallized':
				if (!e.payload.forged) effect(`Evolved ${coordName(e.payload.position)}`);
				break;
			case 'Rift Moved':
				effect(`Force ${laneText(e.payload.to)}`);
				break;
			case 'Game Ended':
				line(e.payload.winner === 'draw' ? null : e.payload.winner, endText(e.payload));
				break;
			case 'Round Ended':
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

const TARGET_VERB: Record<TargetEffect, string> = {
	activate: 'evolves',
	forge: 'evolves',
	crack: 'attacks',
	strike: 'attacks',
	shatter: 'attacks',
};

const ENDING_TEXT: Record<CrystalEnding, string> = {
	supply: 'a supply ran out',
	'full-board': 'the board is full',
	'round-cap': 'the last cycle is over',
	deadlock: 'no one can act',
};

/** A position on the Force track as players say it: "Light 2", "Dark 1" or "even". */
export const laneText = (lane: number): string => (lane > 0 ? `Light ${lane}` : lane < 0 ? `Dark ${-lane}` : 'even');

function endText(p: MeridianEventPayload<'Game Ended'>): string {
	if (p.winner !== 'draw' && p.reason === 'alignment' && p.line) {
		return `${sideName(p.winner)} lines up four Atoms, ${coordName(p.line[0])} to ${coordName(p.line[3])}, and wins by Atommate.`;
	}
	if (p.winner !== 'draw' && p.reason === 'rift-break') {
		return `The Force reaches ${Math.abs(p.rift)} on ${sideName(p.winner)}'s side. ${sideName(p.winner)} wins by Forcebreak.`;
	}
	const why = p.ending ? ` (${ENDING_TEXT[p.ending]})` : '';
	const tally = `Atoms: Light ${p.crystals.light}, Dark ${p.crystals.dark}${why}.`;
	return `${tally} ${p.winner === 'draw' ? 'The game is a draw.' : `${sideName(p.winner)} wins by Atoms.`}`;
}
