import { DenseCollection } from "./DenseCollection.js";
/**
 * The concrete, user-facing dense collection: a flat-array-backed `DenseCollection`.
 *
 * All the reactive machinery (push/pop/set/get/ref/consumers) lives on the base; this
 * subclass only adds a bulk-load constructor. Kept as its own class (rather than folding
 * it into the base) to mirror the KeyedCollection / MapCollection split and to leave room
 * for alternative dense backings (e.g. a TypedArray-specialized numeric variant) later.
 */
export declare class ArrayCollection<T> extends DenseCollection<T> {
    constructor(init?: ArrayLike<T> | Iterable<T>);
}
