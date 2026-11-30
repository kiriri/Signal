import { StatefulSubscribable, Subscribable } from "../../Core/Subscribable.js";
import type { KeyedCollection, KeyedCollectionEntryRef, ConsumerList } from "./KeyedCollection.js";
/**
 * Folds one dirty entry into the consumer's running value. `context` is the consumer's
 * optional owner object (see `KeyedCollectionConsumer`), already dereferenced for this
 * poll — `undefined` when the consumer was created without one.
 */
export type KeyedReducer<K, T, O, C = undefined> = (ref: KeyedCollectionEntryRef<K, T>, current: O, context: C) => O;
export declare class KeyedCollectionConsumerCore<K, T, O, C = undefined> extends Subscribable<O> implements StatefulSubscribable<O> {
    is_dirty?: KeyedCollectionEntryRef<K, T>;
    _value: O;
    refs2: ConsumerList<K, T, any>[];
    reducer: KeyedReducer<K, T, O, C>;
    /** Weakly held owner passed to the reducer; see the GC invariant above. */
    context: WeakRef<C & object> | undefined;
    constructor(value: O, reducer: KeyedReducer<K, T, O, C>, context?: C & object);
    /**
     * Bump `version` on every invalidation. `Computed._validate()` decides whether to
     * re-run by comparing each dependency's `version` with the one it last saw; without
     * the bump, a Computed depending on this would treat every change after its first
     * re-run as a no-op.
     */
    dirty(source?: any, ref?: any): void;
    /**
     * Bring `_value` up to date: settle upstream sources first (a source may itself be
     * a lazy MappedCollection), then reduce all pending dirty entries.
     */
    settle(): void;
    get(): O;
    poll(): void;
}
export declare const finalizer: FinalizationRegistry<WeakRef<KeyedCollectionConsumerCore<any, any, any, any>>>;
/**
 * Reduces a keyed collection's changes into a value, polling lazily.
 *
 * `context` (optional): an owner object handed to every reducer call, held weakly.
 * Use it for whatever the reducer writes into when that object (directly or
 * indirectly) holds this consumer — e.g. a derived collection storing its consumer
 * as a field. Passing such an object as `value`, or capturing it in the reducer's
 * closure, would keep the consumer reachable from its source forever (a leak). The
 * reducer should then be a top-level function capturing nothing strong. Something
 * else must keep `context` alive (normally whatever keeps this consumer alive); once
 * it is collected the consumer detaches on its next poll.
 */
export declare class KeyedCollectionConsumer<K, T, O, C = undefined> {
    source: KeyedCollection<K, T, any>;
    core: KeyedCollectionConsumerCore<K, T, O, C>;
    constructor(value: O, reducer: KeyedReducer<K, T, O, C>, source: KeyedCollection<K, T, any>, context?: C & object);
    get(): O;
    /** Immediately detach from all sources instead of waiting for GC. */
    dispose(): void;
}
