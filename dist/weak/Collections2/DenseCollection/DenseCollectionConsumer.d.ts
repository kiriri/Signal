import { Subscribable, StatefulSubscribable } from "../../Core/Subscribable.js";
import { EMPTY } from "../Collection2.js";
import type { DenseCollection } from "./DenseCollection.js";
/**
 * The reducer folds one per-index change into the running aggregate. It receives values
 * directly (not a ref wrapper), so it is representation-agnostic — the identical shape
 * works for the keyed side. `value`/`old_value` are `EMPTY` when the slot is absent
 * (a removal has `value === EMPTY`; a fresh addition has `old_value === EMPTY`).
 */
export type DenseReducer<T, O> = (value: T | typeof EMPTY, old_value: T | typeof EMPTY, index: number, current: O) => O;
/**
 * The reactive consumer, Tier-2 style: *no* per-(slot, consumer) ref objects. All state
 * is flat, index-keyed, and grown geometrically (never shrunk):
 *
 *   - `flags[i]`   — DIRTY | PRESENT bits for slot `i`.
 *   - `oldValues[i]` — what this consumer last folded in for slot `i` (valid iff PRESENT).
 *   - `queue`      — the list of dirty indices to visit on the next poll (deduped by DIRTY).
 *
 * A removal carries no explicit marker: on poll, a dirty index that now sits at/beyond
 * the source's live `_length` is a removal (`value = EMPTY`), and its old contribution is
 * subtracted out via the PRESENT bit.
 *
 * Single-source by construction: the parallel arrays are indexed by the source's slot,
 * so a consumer folds exactly one dense collection.
 */
export declare class DenseCollectionConsumerCore<T, O> extends Subscribable<O> implements StatefulSubscribable<O> {
    source?: DenseCollection<T>;
    consumerIndex: number;
    _value: O;
    reducer: DenseReducer<T, O>;
    flags: Uint8Array;
    queue: Uint32Array;
    oldValues: T[];
    queueLength: number;
    capacity: number;
    constructor(value: O, reducer: DenseReducer<T, O>, source: DenseCollection<T>);
    /** Ensure `flags`/`queue` cover `index`, doubling (and copying) as needed. Never shrinks. */
    ensure_capacity(index: number): void;
    /**
     * Record that slot `index` changed (or was added/removed). Deduped by the DIRTY bit
     * so repeated writes to the same slot in a batch coalesce. On the clean→dirty
     * transition, propagate invalidation to dependants once so polling stays lazy.
     */
    mark_dirty(index: number): void;
    /**
     * Bump `version` on every invalidation. `Computed._validate()` decides whether to
     * re-run by comparing each dependency's `version` with the one it last saw; without
     * the bump, a Computed depending on this would treat every change after its first
     * re-run as a no-op.
     */
    dirty(source?: any, ref?: any): void;
    /**
     * Bring `_value` up to date: settle the source first (it may be a lazy mapper), then
     * reduce every queued index.
     */
    settle(): void;
    get(): O;
    /**
     * Fold every queued slot into `_value`. A slot now at/beyond the source length is a
     * removal (`value = EMPTY`); its previously-counted contribution is subtracted via the
     * PRESENT bit. Reducers must be pure w.r.t. their own source (they may not mutate the
     * collection they are folding during a poll).
     */
    poll(): void;
}
export declare const finalizer: FinalizationRegistry<DenseCollectionConsumerCore<any, any>>;
export declare class DenseCollectionConsumer<T, O> {
    source: DenseCollection<T>;
    core: DenseCollectionConsumerCore<T, O>;
    constructor(value: O, reducer: DenseReducer<T, O>, source: DenseCollection<T>);
    get(): O;
    /** Immediately detach from the source instead of waiting for GC. */
    dispose(): void;
}
