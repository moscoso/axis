import { PlayerSide } from '../Player/Player';
import { MeridianEvent, MeridianEventPayload } from './events';
import { coordName, faceName, sideName } from './rules';
import { LogEntry } from './types';

/**
 * The game log as a projection of the event stream: one line per decision, with
 * the effects it caused summarized on the same line. Pass every event since Game
 * Started (or any later suffix) to get the lines for those events.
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
				line(null, `Round ${round}: ${sideName(e.payload.lead)} leads.`);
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
				const { player, position, element, override, resonant } = e.payload;
				const how = override ? ` with Override from ${coordName(override)}` : '';
				const tone = resonant === undefined ? '' : resonant ? ', resonant' : ', not resonant';
				line(player, `${sideName(player)} places at ${coordName(position)} with ${faceName(element)}${how}${tone}.`, true);
				break;
			}
			case 'Rune Aimed':
				line(e.payload.player, `${sideName(e.payload.player)} aims ${faceName(e.payload.face)} at ${coordName(e.payload.position)}.`, true);
				break;
			case 'Rift Pushed':
				line(e.payload.player, `${sideName(e.payload.player)} pushes the Rift with ${faceName(e.payload.face)}.`, true);
				break;
			case 'Lane Pushed': {
				const { player, face, element } = e.payload;
				line(player, `${sideName(player)} moves ${faceName(element)} toward ${sideName(face)} with ${faceName(face)}.`, true);
				break;
			}
			case 'Rallied': {
				const { player, element, flipped } = e.payload;
				line(player, `${sideName(player)} rallies ${faceName(element)}: ${flipped} Rune${flipped === 1 ? '' : 's'} flip to Active.`);
				break;
			}
			case 'Die Skipped':
				line(e.payload.player, `${sideName(e.payload.player)}'s ${faceName(e.payload.face)} die has no legal use and is skipped.`);
				break;
			case 'Rune Charged':
				effect(`Charged ${coordName(e.payload.position)}`);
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
				if (e.payload.cause !== 'override') effect(`Exhausted ${coordName(e.payload.position)}`);
				break;
			case 'Rune Shattered':
				effect(`Shattered ${coordName(e.payload.position)}`);
				break;
			case 'Rift Moved':
				if (e.payload.cause === 'push') effect(`Rift ${e.payload.to}`);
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

/** A lane position as players say it: "Light 2", "Dark 1" or "even". */
export const laneText = (lane: number): string => (lane > 0 ? `Light ${lane}` : lane < 0 ? `Dark ${-lane}` : 'even');

function endText(p: MeridianEventPayload<'Game Ended'>): string {
	if (p.axis) {
		const { claims, leaning, lean } = p.axis;
		if (p.winner !== 'draw' && p.reason === 'dominion') {
			return `${sideName(p.winner)} claims ${claims[p.winner]} elements and wins by Dominion.`;
		}
		const tally = `Lanes leaning: Light ${leaning.light}, Dark ${leaning.dark} (total lean ${laneText(lean)}).`;
		return `${tally} ${p.winner === 'draw' ? 'The game is a draw.' : `${sideName(p.winner)} wins by Attrition.`}`;
	}
	if (p.winner !== 'draw' && p.reason === 'rift-break') {
		return `The Rift reaches ${Math.abs(p.rift)} on ${sideName(p.winner)}'s side. ${sideName(p.winner)} wins by Rift Break.`;
	}
	if (p.winner !== 'draw' && p.reason === 'crux-lock') {
		return `${sideName(p.winner)} still holds ${p.cruxes[p.winner]} Cruxes and wins by Crux Lock.`;
	}
	const tally = p.score
		? `Score: Light ${p.score.light}, Dark ${p.score.dark}.`
		: `Active Runes: Light ${p.active.light}, Dark ${p.active.dark}.`;
	return `${tally} ${p.winner === 'draw' ? 'The game is a draw.' : `${sideName(p.winner)} wins by Attrition.`}`;
}
