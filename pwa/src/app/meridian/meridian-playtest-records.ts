import { computed, signal } from '@angular/core';
import { Meridian } from 'axis-models';
import { downloadText, keepRecent, PlaytestRecord, playtestsCsv, readPlaytests, RuleSet, STORAGE, summarizePlaytests, withDefaults } from './meridian-playtests';
import { readJson, writeJson } from './meridian-storage';

/**
 * This browser's playtest records: every finished game played on this screen
 * (its rules, seed, moves and outcome, with a note), the rule sets saved by
 * name, and their statistics and exports. The controller records each game as
 * it ends.
 */
export class PlaytestRecords {
    /** Named rule sets saved for playtesting. */
    readonly ruleSets = signal<RuleSet[]>(readJson<RuleSet[]>(STORAGE.ruleSets, []).map(r => ({ ...r, options: withDefaults(r.options) })));
    /** Every finished game, oldest first. */
    readonly games = signal<PlaytestRecord[]>(readPlaytests());
    /** The Playtests dialog is open. */
    readonly open = signal(false);
    readonly summary = computed(() => summarizePlaytests(this.games()));

    /** Saves `options` under `name` (replacing a set of that name). */
    saveRuleSet(name: string, options: Meridian.Options): void {
        const trimmed = name.trim();
        if (!trimmed) return;
        const set: RuleSet = { name: trimmed, options: { ...options }, savedAt: new Date().toISOString() };
        this.ruleSets.update(list => [...list.filter(r => r.name !== trimmed), set]);
        writeJson(STORAGE.ruleSets, this.ruleSets());
    }

    deleteRuleSet(name: string): void {
        this.ruleSets.update(list => list.filter(r => r.name !== name));
        writeJson(STORAGE.ruleSets, this.ruleSets());
    }

    /** The record with this id, if any. */
    find(id: string | undefined): PlaytestRecord | null {
        return this.games().find(r => r.id === id) ?? null;
    }

    /** Keeps a finished game (replacing its earlier record, if it ended before an undo). */
    save(record: PlaytestRecord): void {
        this.games.update(list => keepRecent([...list.filter(r => r.id !== record.id), record]));
        this.store();
    }

    /** Sets the note on a recorded game. */
    setNote(id: string, note: string): void {
        this.games.update(list => list.map(r => (r.id === id ? { ...r, note } : r)));
        this.store();
    }

    delete(id: string): void {
        this.games.update(list => list.filter(r => r.id !== id));
        this.store();
    }

    clear(): void {
        this.games.set([]);
        this.store();
    }

    export(format: 'csv' | 'json'): void {
        const stamp = new Date().toISOString().slice(0, 10);
        if (format === 'csv') downloadText(`axis-playtests-${stamp}.csv`, playtestsCsv(this.games()), 'text/csv');
        else downloadText(`axis-playtests-${stamp}.json`, JSON.stringify(this.games(), null, 2), 'application/json');
    }

    private store(): void {
        writeJson(STORAGE.playtests, this.games());
    }
}
