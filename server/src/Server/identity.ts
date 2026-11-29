import { createHash } from 'node:crypto';

/** A player as a table seats them. */
export interface Player {
	id: string;
	name: string;
	photoURL: string;
}

/** How long a client's secret must be, so that nobody can guess another player's. */
const MIN_SECRET = 16;
const MAX_SECRET = 200;

/**
 * The player a client is, from the secret it keeps (in its browser's
 * storage) and the name it goes by. The id is a hash of the secret: only the
 * holder of a secret can act as its player, and the id other players see
 * gives nothing away. Null for a secret that is too short or too long.
 */
export function playerFor(secret: unknown, name: unknown): Player | null {
	if (typeof secret !== 'string' || secret.length < MIN_SECRET || secret.length > MAX_SECRET) return null;
	const id = `p-${createHash('sha256').update(secret).digest('hex').slice(0, 20)}`;
	return { id, name: cleanName(name), photoURL: '' };
}

/** A display name: one line, at most 24 characters, "Player" when empty. */
export function cleanName(name: unknown): string {
	const text = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 24) : '';
	return text || 'Player';
}

/** Room codes use letters and digits that can't be mistaken for each other (no 0/O, 1/I/L). */
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 4;

/** A fresh room code that `taken` doesn't know. */
export function roomCode(taken: (code: string) => boolean, random: () => number = Math.random): string {
	for (;;) {
		let code = '';
		for (let i = 0; i < CODE_LENGTH; i++) code += CODE_CHARS[Math.floor(random() * CODE_CHARS.length)];
		if (!taken(code)) return code;
	}
}
