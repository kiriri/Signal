import { NativeSignal, ReadonlySignal } from "../../Core/NativeSignal.js";
import { StatefulSubscribable, Subscribable } from "../../Core/Subscribable.js";
import { EMPTY } from "../Collection2.js";
import type { KeyedCollectionConsumer, KeyedCollectionConsumerCore } from "./KeyedCollectionConsumer.js";
/**
 * A permanent per-key signal exposing the live value at `key` in `source`. Unlike
 * `KeyedCollectionEntry` (which is discarded on delete and recreated fresh on the next
 * `set`), this survives delete/re-add: `KeyedCollection.ref()` plants an `EMPTY`-valued
 * placeholder entry to hold it when the key is absent, instead of letting the entry
 * disappear. A change to this exact key updates it directly (see
 * `KeyedCollectionEntry.set`), so depending on it does not over-invalidate on
 * unrelated changes elsewhere in the collection, unlike `collection.get(key)`.
 */
export declare class KeyedCollectionEntrySignal<K, T> extends NativeSignal<T | undefined> {
    readonly source: KeyedCollection<K, T, any>;
    readonly key: K;
    constructor(source: KeyedCollection<K, T, any>, key: K, value: T | undefined);
}
export declare class KeyedCollectionEntry<K, T> {
    source: KeyedCollection<K, T, any>;
    readonly key: K;
    value: T | typeof EMPTY;
    subscribers: KeyedCollectionEntryRef<K, T> | undefined;
    signal: KeyedCollectionEntrySignal<K, T> | undefined;
    constructor(source: KeyedCollection<K, T, any>, key: K, value: T | typeof EMPTY, subscribers: KeyedCollectionEntryRef<K, T> | undefined);
    /**
     * Overwrite this entry's value (or pass EMPTY to mark it deleted) and move every
     * currently-clean consumer ref onto its consumer's dirty list.
     * Consumers which are already dirty for this entry are not in `subscribers` and
     * need no work — their ref picks up the newest value when they poll.
     */
    set(value: T | typeof EMPTY): void;
}
export declare class KeyedCollectionEntryRef<K, T> {
    prev: KeyedCollectionEntryRef<K, T> | undefined;
    next: KeyedCollectionEntryRef<K, T> | undefined;
    old_value: T | typeof EMPTY;
    ref: KeyedCollectionEntry<K, T>;
    consumer: KeyedCollectionConsumerCore<K, T, any>;
    constructor(prev: KeyedCollectionEntryRef<K, T> | undefined, next: KeyedCollectionEntryRef<K, T> | undefined, old_value: T | typeof EMPTY, ref: KeyedCollectionEntry<K, T>, consumer: KeyedCollectionConsumerCore<K, T, any>);
}
export type ConsumerList<K, T, ITERATOR> = {
    next: ConsumerList<K, T, ITERATOR> | undefined;
    prev: ConsumerList<K, T, ITERATOR> | undefined;
    consumer: KeyedCollectionConsumerCore<K, T, any>;
    source: KeyedCollection<K, T, ITERATOR>;
};
export declare abstract class KeyedCollection<K, T, ITERATOR> extends Subscribable<ITERATOR> implements StatefulSubscribable<ITERATOR> {
    consumers?: ConsumerList<K, T, ITERATOR>;
    abstract value: ITERATOR;
    /** Look up the live entry for a key, if any. */
    abstract entry(key: K): KeyedCollectionEntry<K, T> | undefined;
    /** Iterate all live entries. Used for consumer setup/teardown, not on hot paths. */
    abstract entries(): Iterable<KeyedCollectionEntry<K, T>>;
    abstract set(key: K, value: T): void;
    abstract delete(key: K): boolean;
    /**
     * Create a brand-new entry for `key`, insert it into the underlying storage, and
     * announce it to existing consumers via `entry_added`. Shared by `set()` (real
     * value) and `ref()` (an `EMPTY` placeholder, so a signal can be handed out for a
     * key that doesn't exist yet).
     */
    protected abstract create_entry(key: K, value: T | typeof EMPTY): KeyedCollectionEntry<K, T>;
    /**
     * A readonly signal tracking the value at `key`, independent of the rest of the
     * collection: it only updates when this exact key changes (see
     * `KeyedCollectionEntry.set`), so depending on it doesn't over-invalidate the way
     * `get(key)` does. The signal survives delete/re-add of the key.
     *
     * If `key` isn't currently present, this plants an `EMPTY`-valued placeholder entry
     * to hold the signal — the same entry `set()` will find and reuse (via the same
     * lookup it already does), so no extra bookkeeping structure is needed. The
     * placeholder (and the signal) live for as long as the collection does; calling
     * `ref()` again for the same key returns the same signal instance.
     */
    ref(key: K): ReadonlySignal<T | undefined>;
    /**
     * Bump `version` on every invalidation. `Computed._validate()` decides whether to
     * re-run by comparing each dependency's `version` with the one it last saw; without
     * the bump, a Computed depending on this would treat every change after its first
     * re-run as a no-op.
     */
    dirty(source?: any, ref?: any): void;
    /**
     * Bring lazily-computed upstream state up to date (see MappedCollection).
     * A plain source collection is always current, so this is a no-op.
     */
    settle(): void;
    consume(consumer: KeyedCollectionConsumer<K, T, any>): ConsumerList<K, T, ITERATOR>;
    initialize_consumer(consumer: KeyedCollectionConsumerCore<K, T, any>): void;
    /**
     * Register a freshly-created entry with every consumer (dirty directly, with
     * old_value EMPTY so reducers see it as an addition) and dirty the collection.
     */
    protected entry_added(entry: KeyedCollectionEntry<K, T>): void;
    /**
     * Unlink every entry ref belonging to `core` from the entry subscriber lists.
     * Called when a consumer is disposed or finalized. O(entries), but only runs
     * at teardown, never on the set/poll hot paths.
     */
    remove_consumer(core: KeyedCollectionConsumerCore<K, T, any>): void;
    get(): ITERATOR;
    get(key: K): T | undefined;
}
