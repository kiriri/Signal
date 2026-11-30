import { EMPTY } from "../Collection2.js";
import type { KeyedCollection, KeyedCollectionEntryRef } from "./KeyedCollection.js";
import { MapCollection } from "./MapCollection.js";
import { KeyedCollectionConsumer } from "./KeyedCollectionConsumer.js";


// Top-level on purpose: it must not capture the MappedCollection (see the GC invariant
// on KeyedCollectionConsumerCore). The collection arrives as the consumer's weakly
// held `context`, dereferenced once per poll.
function apply<K, S, T>(ref: KeyedCollectionEntryRef<K, S>, current: null, self: MappedCollection<K, S, T>): null
{
    const value = ref.ref.value;
    const key = ref.ref.key;
    // `fn` may return EMPTY to filter a key out. That must be a real delete,
    // not `set(key, EMPTY)`: an EMPTY entry left in storage has its consumer
    // refs dropped by `poll()` (which treats EMPTY + no signal as "removed"),
    // so downstream consumers would never hear about it becoming non-EMPTY.
    const mapped = value === EMPTY ? EMPTY : self.fn(value, key);
    if (mapped === EMPTY)
        self.delete(key);
    else
        self.set(key, mapped);
    return current;
}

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
export class MappedCollection<K, S, T> extends MapCollection<K, T>
{
    // Held strongly so the mapper's subscriptions live exactly as long as this
    // collection (the consumer's finalizer cleans up the source side on GC).
    private consumer: KeyedCollectionConsumer<K, S, null, MappedCollection<K, S, T>>;

    fn: (value: S, key: K) => T | typeof EMPTY;

    constructor(source: KeyedCollection<K, S, any>, fn: (value: S, key: K) => T | typeof EMPTY)
    {
        super();
        this.fn = fn;

        this.consumer = new KeyedCollectionConsumer<K, S, null, MappedCollection<K, S, T>>(null, apply, source, this);

        // A source change dirties the consumer core; registering this
        // collection as a dependant forwards that invalidation to computeds depending
        // on the mapped collection. Downstream *consumers* are instead reached through
        // the settle() chain when they poll.
        this.consumer.core.depend(this);
    }

    override settle()
    {
        this.consumer.core.settle();
    }

    /** Immediately detach from the source instead of waiting for GC. */
    dispose()
    {
        this.consumer.dispose();
    }
}
