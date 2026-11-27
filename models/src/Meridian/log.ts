import { PlayerSide } from '../Player/Player';
import { MeridianEvent, MeridianEventPayload, TargetEffect } from './events';
import { coordName, faceName, sideName } from './rules';
import { CrystalEnding, LogEntry } from './types';

/**
 * The game log as a projection of the event stream: one line per decision, with
 * the effects it caused summarized on the same line. Pass every event since Game
 * Started (or any later suffix) to get the lines for those events.
 *
 * It speaks the v3.8 terms in every rule set: the pieces are Runes, Gems and
 * Atoms (the engine's Exhausted Runes, Charged Runes and Crystals). Pieces
 * are Cast and Evolve up a tier; attacks Devolve them a tier (a Rune is
 * broken); every knock-down is Force on the tug-of-war track (the engine's
 * Rift). The wins are Forcebreak (the Force reaching its end) and Atommate
 * (four Atoms in a line). Older rules' moves keep their names: Atoms are Built
 * and Warped, a pulse reaching your Atoms Connects them to the Force.
 */
export function logOf(events: MeridianEvent[]): LogEntry[] {
	const out: LogEntry[] = [];
	let round = 0;
	let open: LogEntry | null = null;
	let effects: string[] = [];
	/** The last Rift push was a Wild's (v3.6), so its Rift Moved reads as a side and steps. */
	let wildPush = false;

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
				const { player, position, element, override, resonant, wild, state, pairDieId } = e.payload;
				const how = override ? ` with Override from ${coordName(override)}` : '';
				const tone = resonant === undefined ? '' : resonant ? ', resonant' : wild ? '' : ', not resonant';
				// v3.8: a pair Casts a Gem.
				const dice = pairDieId === undefined ? (wild ? 'Wild' : faceName(element)) : wild ? 'two Wilds' : `${/^[aeiou]/i.test(element) ? 'an' : 'a'} ${faceName(element)} pair`;
				line(player, `${sideName(player)} casts a ${state === 'active' ? 'Gem' : 'Rune'} on ${coordName(position)} with ${dice}${how}${tone}.`, true);
				break;
			}
			case 'Rune Aimed':
				line(e.payload.player, `${sideName(e.payload.player)} aims ${faceName(e.payload.face)} at ${coordName(e.payload.position)}.`, true);
				break;
			case 'Rift Pushed':
				wildPush = e.payload.face === 'wild';
				line(e.payload.player, `${sideName(e.payload.player)} pushes the Force with ${faceName(e.payload.face)}.`, true);
				break;
			case 'Lane Pushed': {
				const { player, face, element } = e.payload;
				line(player, `${sideName(player)} moves ${faceName(element)} toward ${sideName(face)} with ${faceName(face)}.`, true);
				break;
			}
			case 'Rallied': {
				const { player, element, flipped } = e.payload;
				line(player, `${sideName(player)} rallies ${faceName(element)}: ${flipped} Rune${flipped === 1 ? '' : 's'} become Gems.`);
				break;
			}
			case 'Rune Targeted': {
				const { player, face, position, effect: what } = e.payload;
				line(player, `${sideName(player)} ${TARGET_VERB[what]} ${coordName(position)} with ${faceName(face)}.`, true);
				break;
			}
			case 'Crystal Transmuted': {
				const { player, element, position } = e.payload;
				line(player, `${sideName(player)} warps the Atom at ${coordName(position)} with ${/^[aeiou]/i.test(element) ? "an" : "a"} ${faceName(element)} pair.`, true);
				break;
			}
			case 'Crystal Built': {
				const { player, element, position } = e.payload;
				line(player, `${sideName(player)} builds an Atom on ${coordName(position)} with ${/^[aeiou]/i.test(element) ? 'an' : 'a'} ${faceName(element)} pair.`, true);
				break;
			}
			case 'Crystal Cracked':
				effect(`Devolved ${coordName(e.payload.position)}`);
				break;
			case 'Rune Detonated':
			case 'Rune Crystallized':
				// A Forge's line already says what happened to its square.
				if (e.type === 'Rune Crystallized' && !e.payload.forged) effect(`Evolved ${coordName(e.payload.position)}`);
				break;
			case 'Die Skipped':
				line(e.payload.player, `${sideName(e.payload.player)}'s ${faceName(e.payload.face)} die has no legal use and is skipped.`);
				break;
			case 'Dice Passed': {
				const { player, faces } = e.payload;
				const dice = faces.length === 1 ? `the ${faceName(faces[0])} die` : `${faces.length} dice (${faces.map(faceName).join(', ')})`;
				line(player, `${sideName(player)} has no move and passes ${dice}.`, true);
				break;
			}
			case 'Rune Charged':
				if (e.payload.cause !== 'direct') effect(`Evolved ${coordName(e.payload.position)}`);
				break;
			case 'Overflow':
				effect(`Overflow ${coordName(e.payload.position)}`);
				break;
			case 'Crux Charged': {
				const { element, to } = e.payload;
				effect(`${faceName(element)} Crux ${to > 0 ? `Light ${to}` : to < 0 ? `Dark ${-to}` : 'neutral'}`);
				break;
			}
			case 'Rune Exhausted':
				if (e.payload.cause !== 'override') effect(`Devolved ${coordName(e.payload.position)}`);
				break;
			case 'Rune Shattered':
				effect(`Broke ${coordName(e.payload.position)}`);
				break;
			case 'Rift Moved':
				if (e.payload.cause === 'push' && !wildPush) effect(`Force ${e.payload.to}`);
				else if (e.payload.cause === 'crystal') effect(`Connect: Force ${laneText(e.payload.to)}`);
				else if (e.payload.cause !== 'overflow') effect(`Force ${laneText(e.payload.to)}`);
				break;
			case 'Lane Moved':
				effect(`${faceName(e.payload.element)} ${laneText(e.payload.to)}`);
				break;
			case 'Element Claimed':
				effect(`${sideName(e.payload.player)} claims ${faceName(e.payload.element)}`);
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
	detonate: 'bursts',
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

/** A lane position as players say it: "Light 2", "Dark 1" or "even". */
export const laneText = (lane: number): string => (lane > 0 ? `Light ${lane}` : lane < 0 ? `Dark ${-lane}` : 'even');

function endText(p: MeridianEventPayload<'Game Ended'>): string {
	if (p.winner !== 'draw' && p.reason === 'alignment' && p.line) {
		return `${sideName(p.winner)} lines up four Atoms, ${coordName(p.line[0])} to ${coordName(p.line[3])}, and wins by Atommate.`;
	}
	if (p.crystals && p.reason === 'crystals') {
		const why = p.ending ? ` (${ENDING_TEXT[p.ending]})` : '';
		const tally = `Atoms: Light ${p.crystals.light}, Dark ${p.crystals.dark}${why}.`;
		return `${tally} ${p.winner === 'draw' ? 'The game is a draw.' : `${sideName(p.winner)} wins by Atoms.`}`;
	}
	if (p.axis) {
		const { claims, leaning, lean } = p.axis;
		if (p.winner !== 'draw' && p.reason === 'dominion') {
			return `${sideName(p.winner)} claims ${claims[p.winner]} elements and wins by Dominion.`;
		}
		const tally = `Lanes leaning: Light ${leaning.light}, Dark ${leaning.dark} (total lean ${laneText(lean)}).`;
		return `${tally} ${p.winner === 'draw' ? 'The game is a draw.' : `${sideName(p.winner)} wins by Attrition.`}`;
	}
	if (p.winner !== 'draw' && p.reason === 'rift-break') {
		return `The Force reaches ${Math.abs(p.rift)} on ${sideName(p.winner)}'s side. ${sideName(p.winner)} wins by Forcebreak.`;
	}
	if (p.winner !== 'draw' && p.reason === 'crux-lock') {
		return `${sideName(p.winner)} still holds ${p.cruxes[p.winner]} Cruxes and wins by Crux Lock.`;
	}
	const tally = p.score
		? `Score: Light ${p.score.light}, Dark ${p.score.dark}.`
		: `Gems: Light ${p.active.light}, Dark ${p.active.dark}.`;
	return `${tally} ${p.winner === 'draw' ? 'The game is a draw.' : `${sideName(p.winner)} wins by Attrition.`}`;
}
