import { signal } from '@angular/core';
import { Meridian, PlayerSide, Table } from 'axis-models';
import type { Socket } from 'socket.io-client';

const IDENTITY_KEY = 'axis.meridian.player';

/** An event as the server sends it: the engine's event with the store's number. */
export type ServerEvent = Meridian.MeridianEvent & { eventNumber: number };

/** What the controller does with the server's stream. */
export interface OnlineListener {
    /** Caught up with a room: every event of its current game so far (none before it starts). */
    joined(events: ServerEvent[]): void;
    /** New events, in order, continuing the ones already passed on. */
    update(events: ServerEvent[]): void;
    /** The table was cleared: no game any more. */
    reset(): void;
    /** The server refused something we asked. */
    refused(message: string): void;
}

/** Who this browser plays as online: a secret that never leaves the hello, and a name. */
interface Identity {
    secret: string;
    name: string;
}

function readIdentity(): Identity {
    try {
        const saved = JSON.parse(localStorage.getItem(IDENTITY_KEY) ?? 'null') as Partial<Identity> | null;
        if (saved?.secret && saved.secret.length >= 16) return { secret: saved.secret, name: saved.name ?? '' };
    } catch {
        // Unreadable or blocked storage: a new identity for this visit.
    }
    // getRandomValues works on plain http too (a phone on the local network), unlike randomUUID.
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    const identity = { secret: Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''), name: '' };
    writeIdentity(identity);
    return identity;
}

function writeIdentity(identity: Identity): void {
    try {
        localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
    } catch {
        // Private mode or blocked storage: this visit keeps it in memory only.
    }
}

/**
 * The connection to the game server for online play. It says hello as this
 * browser's player, opens or joins a table by its code, sits down, and sends
 * moves; the server answers with its event stream, which goes to the
 * {@link OnlineListener} in order (a gap, after a dropped connection, rejoins
 * the room to catch up). socket.io loads only once online play is used.
 */
export class MeridianOnline {
    readonly status = signal<'off' | 'connecting' | 'online' | 'offline'>('off');
    /** Who the server takes us to be. */
    readonly me = signal<{ id: string; name: string } | null>(null);
    /** The table's code, once we are at one. */
    readonly room = signal<string | null>(null);
    readonly table = signal<Table | null>(null);
    readonly error = signal<string | null>(null);
    readonly name = signal('');

    private identity: Identity | null = null;
    private socket: Promise<Socket> | null = null;
    /** The last event passed on, to spot a gap. */
    private lastEvent = -1;
    /** Sit down as soon as the room arrives (we came by an invite link). */
    private sitOnJoin = false;

    constructor(private readonly listener: OnlineListener) {
        this.identity = readIdentity();
        this.name.set(this.identity.name);
    }

    /** The name others see; saved for next time, and sent again if we're connected. */
    setName(name: string): void {
        const clean = name.replace(/\s+/g, ' ').trim().slice(0, 24);
        this.name.set(clean);
        this.identity = { ...(this.identity ?? readIdentity()), name: clean };
        writeIdentity(this.identity);
        if (this.status() === 'online') void this.connect().then(s => this.hello(s));
    }

    /** Opens a table with these rules and sits us at it (on `side`, when we have a preference). */
    async create(options: Meridian.Options, side: PlayerSide | 'random'): Promise<void> {
        const socket = await this.connect();
        socket.emit('createRoom', { options, side });
    }

    /** Joins the table with this code; with `sit`, takes a free seat as soon as we're in. */
    async join(code: string, sit = true): Promise<void> {
        const roomID = code.trim().toUpperCase();
        if (!roomID) return;
        this.sitOnJoin = sit;
        const socket = await this.connect();
        socket.emit('joinRoom', { roomID });
    }

    /** Takes a free seat, on `side` if we prefer one. */
    sit(side?: PlayerSide): void {
        this.tableAction('JoinTable');
        if (side) this.tableAction('SelectSide', { sidePreference: side });
    }

    /** Seats a server bot in the empty seat. */
    addBot(): void {
        void this.emit('addBot', {});
    }

    act(action: Meridian.Action): void {
        void this.emit('gameAction', { command: { name: 'MeridianAct', params: { action } } });
    }

    /** A new game at the same table, with the same players. */
    restart(): void {
        void this.emit('restartGame', {});
    }

    /** Gets up and leaves the table. */
    leave(): void {
        const roomID = this.room();
        if (!roomID) return;
        if (this.mySeat() !== null) this.tableAction('LeaveTable');
        void this.emit('leaveRoom', {});
        this.room.set(null);
        this.table.set(null);
        this.lastEvent = -1;
    }

    /** Our seat at the table (0 or 1), or null when we're watching. */
    mySeat(): number | null {
        const me = this.me()?.id;
        const i = this.table()?.seats.findIndex(s => s?.user.id === me) ?? -1;
        return me && i >= 0 ? i : null;
    }

    /** The name of whoever plays `userId` here. */
    nameOf(userId: string | undefined): string | null {
        return this.table()?.seats.find(s => s?.user.id === userId)?.user.name ?? null;
    }

    dispose(): void {
        void this.socket?.then(s => s.close());
        this.socket = null;
    }

    private tableAction(name: string, params: object = {}): void {
        void this.emit('tableAction', { command: { name, params } });
    }

    private async emit(event: string, payload: object): Promise<void> {
        const roomID = this.room();
        if (!roomID) return;
        const socket = await this.connect();
        socket.emit(event, { roomID, ...payload });
    }

    private hello(socket: Socket): void {
        socket.emit('hello', { secret: this.identity!.secret, name: this.name() });
    }

    /** The socket, connected and greeted (on a reconnect it greets again and rejoins the room). */
    private connect(): Promise<Socket> {
        this.socket ??= this.open();
        return this.socket;
    }

    private async open(): Promise<Socket> {
        this.status.set('connecting');
        const { io } = await import('socket.io-client');
        // Same origin: the dev server (and any host in front of it) forwards /socket.io to the game server.
        const socket = io();
        socket.on('connect', () => {
            this.status.set('online');
            this.error.set(null);
            this.hello(socket);
            const roomID = this.room();
            if (roomID) socket.emit('joinRoom', { roomID });
        });
        socket.on('disconnect', () => this.status.set('offline'));
        socket.on('connect_error', () => {
            this.status.set('offline');
            this.error.set('Can’t reach the game server.');
        });
        socket.on('Welcome', ({ player }: { player: { id: string; name: string } }) => this.me.set(player));
        socket.on('ServerError', (message: string) => {
            this.error.set(message);
            this.listener.refused(message);
        });
        socket.on('RoomJoined', (room: { roomID: string; table: Table; events: ServerEvent[] }) => {
            this.room.set(room.roomID);
            this.table.set(room.table);
            this.lastEvent = room.events.at(-1)?.eventNumber ?? -1;
            this.listener.joined(room.events);
            const free = room.table.seats.some(s => !s);
            if (this.sitOnJoin && free && this.mySeat() === null) this.sit(this.otherSide(room.table));
            this.sitOnJoin = false;
        });
        socket.on('GameUpdate', ({ events }: { events: ServerEvent[] }) => {
            if (!events.length) return;
            // A new game numbers its events from 0; anything else must follow on, or we missed some.
            const fresh = events[0].type === 'Game Started';
            if (!fresh && events[0].eventNumber !== this.lastEvent + 1) {
                socket.emit('joinRoom', { roomID: this.room() });
                return;
            }
            this.lastEvent = events.at(-1)!.eventNumber;
            this.listener.update(events);
        });
        socket.on('TableUpdate', ({ table }: { table: Table }) => this.table.set(table));
        socket.on('DeltaUpdate', ({ table }: { table?: Table }) => {
            if (table) this.table.set(table);
            this.lastEvent = -1;
            this.listener.reset();
        });
        if (!socket.connected) await new Promise<void>(resolve => socket.once('connect', () => resolve()));
        return socket;
    }

    /** The side the player already seated asked for, the other one: so both get what they want. */
    private otherSide(table: Table): PlayerSide | undefined {
        const wanted = table.seats.find(Boolean)?.sidePreference;
        return wanted === 'light' ? 'dark' : wanted === 'dark' ? 'light' : undefined;
    }
}
