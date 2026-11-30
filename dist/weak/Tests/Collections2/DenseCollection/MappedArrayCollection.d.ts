import type { DenseCollection } from "./DenseCollection.js";
import { ArrayCollection } from "./ArrayCollection.js";
/**
 * The 1:1 mapper: consumes a source `DenseCollection<S>` and exposes the result as a
 * `DenseCollection<T>` whose slot `i` is `fn(source[i], i)`. Source push/set/pop
 * propagate as push/set/pop here. Because the output *is* an `ArrayCollection`, it can be
 * consumed, mapped again, or read per-index — mappers chain. Mapping stays lazy: source
 * changes only invalidate; `fn` runs when someone reads `get()` / `get(i)` / `length` or
 * a downstream consumer settles.
 *
 * Do not `push`/`pop`/`set` the mapped collection directly — the mapper owns its slots and
 * will clobber such writes on the next source change.
 *
 * ## Why settle reconciles by length instead of replaying the dirty list
 *
 * The keyed mapper can apply each dirty change independently because keyed set/delete are
 * order-independent. Dense structure is *not*: `push`/`pop` only touch the tail, but the
 * dirty queue is coalesced and unordered, so replaying it could try to pop a non-tail slot
 * or push out of order. Instead we take structure straight from the source: it is
 * contiguous, so its `_length` fully determines which slots must exist. We pop/​push to
 * match that length (both tail-only, hence order-safe) and use the dirty queue *only* to
 * learn which already-existing slots changed value (a positional `set`, order-independent).
 */
export declare class MappedArrayCollection<S, T> extends ArrayCollection<T> {
    private consumer;
    private src;
    private fn;
    private changed;
    constructor(source: DenseCollection<S>, fn: (value: S, index: number) => T);
    settle(): void;
    /** Immediately detach from the source instead of waiting for GC. */
    dispose(): void;
}
