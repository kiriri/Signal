import { EMPTY } from "../Collection2.js";
import type { KeyedCollection } from "./KeyedCollection.js";
import { MapCollection } from "./MapCollection.js";
/**
 * The 1:1 mapper: consumes a source KeyedCollection<K, S> and exposes the result as a
 * KeyedCollection<K, T> whose entries are `fn(value, key)` of the source entries.
 * Adds/sets/deletes on the source propagate as adds/sets/deletes on this collection.
 *
 * Because the output *is* a MapCollection, it can itself be consumed, mapped again, or
 * read per-key — mappers chain. Mapping stays lazy: source changes only invalidate
 * (marking this collection and its consumers dirty); `fn` runs when someone reads via
 * `get()` / `get(key)` or a downstream consumer settles.
 *
 * Do not `set`/`delete` on the mapped collection directly — the mapper owns its
 * entries, and will clobber such writes the next time the source key changes.
 *
 * TODO : per-entry polling — `get(key)` currently settles the whole dirty list; a 1:1
 * mapping could remap just the requested entry.
 */
export declare class MappedCollection<K, S, T> extends MapCollection<K, T> {
    private consumer;
    fn: (value: S, key: K) => T | typeof EMPTY;
    constructor(source: KeyedCollection<K, S, any>, fn: (value: S, key: K) => T | typeof EMPTY);
    settle(): void;
    /** Immediately detach from the source instead of waiting for GC. */
    dispose(): void;
}
