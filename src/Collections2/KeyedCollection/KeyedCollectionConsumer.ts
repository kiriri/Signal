import { StatefulSubscribable, Subscribable } from "../../Core/Subscribable.js";
import { push_subscribable } from "../../Core/_events.js";
import { EMPTY } from "../Collection2.js";
import type { KeyedCollection, KeyedCollectionEntryRef, ConsumerList } from "./KeyedCollection.js";



/**
 * Folds one dirty entry into the consumer's running value. `context` is the consumer's
 * optional owner object (see `KeyedCollectionConsumer`), already dereferenced for this
 * poll — `undefined` when the consumer was created without one.
 */
export type KeyedReducer<K, T, O, C = undefined> = (ref: KeyedCollectionEntryRef<K, T>, current: O, context: C) => O;

// The core is used in all strong references. It gets manually cleaned up when its
// corresponding handler class gets GCed.
//
// GC invariant: sources hold the core strongly (and so does the finalizer, as its held
// value). So nothing the core holds strongly — `_value`, the reducer's closure — may
// reach the consumer wrapper, or the wrapper can never be finalized and the consumer
// (plus everything it reaches) leaks for as long as the source lives. Anything a
// reducer must write into that does reach the wrapper (e.g. the collection that owns
// it) goes in `context`, which is held weakly and dereferenced once per poll.
export class KeyedCollectionConsumerCore<K, T, O, C = undefined> extends Subscribable<O> implements StatefulSubscribable<O>
{

    // Linked list of any unprocessed dirty entries in the source.
    // Each ref contains the old value, and a fast way to retrieve the newest value.
    is_dirty?: KeyedCollectionEntryRef<K, T>; // truthy if something exists.

    _value: O; // To map, this would be another MapCollection. But it can also be just a number if we're summing, etc.

    refs2: ConsumerList<K, T, any>[] = [];



    // TODO : 1:1 mapping (see MappedCollection) could be optimized further:
    // polling could happen on a per-entry basis instead of settling the whole list.
    reducer: KeyedReducer<K, T, O, C>;

    /** Weakly held owner passed to the reducer; see the GC invariant above. */
    context: WeakRef<C & object> | undefined;

    constructor(
        value: O,
        reducer: KeyedReducer<K, T, O, C>,
        context?: C & object,
    )
    {
        super();

        this._value = value;
        this.reducer = reducer;
        this.context = context === undefined ? undefined : new WeakRef(context);
    }

    // NOTE : refs are prepended to `is_dirty` inline at the call sites for speed —
    // see KeyedCollectionEntry.set, KeyedCollection.entry_added and
    // KeyedCollection.initialize_consumer. On the clean→dirty transition the call
    // sites invoke `this.dirty()` exactly once so dependants get invalidated while
    // polling stays lazy.

    /**
     * Bump `version` on every invalidation. `Computed._validate()` decides whether to
     * re-run by comparing each dependency's `version` with the one it last saw; without
     * the bump, a Computed depending on this would treat every change after its first
     * re-run as a no-op.
     */
    override dirty(source?: any, ref?: any)
    {
        this.version++;
        super.dirty(source, ref);
    }

    /**
     * Bring `_value` up to date: settle upstream sources first (a source may itself be
     * a lazy MappedCollection), then reduce all pending dirty entries.
     */
    settle()
    {
        const sources = this.refs2;
        for (let i = 0; i < sources.length; i++)
            sources[i].source.settle();

        if (this.is_dirty)
            this.poll();
    }

    get()
    {
        // settle(), inlined.
        const sources = this.refs2;
        for (let i = 0; i < sources.length; i++)
            sources[i].source.settle();

        if (this.is_dirty)
            this.poll();

        push_subscribable(this);
        return this._value;
    }

    poll()
    {
        // One deref per poll (not per entry): a batch of N changes pays it once.
        let context: C = undefined as C;
        if (this.context !== undefined)
        {
            const deref = this.context.deref();
            if (deref === undefined)
            {
                // The owner is gone, so nobody can observe the result. Detach now
                // rather than keep collecting refs until the finalizer runs.
                release_core(this);
                return;
            }
            context = deref;
        }

        let dirty = this.is_dirty;
        // Clear the dirty list now so side effects can add new ones.
        this.is_dirty = undefined;
        while (dirty)
        {
            const next = dirty.next;

            this._value = this.reducer(dirty, this._value, context);

            const entry = dirty.ref;
            // Remember what we reduced so the next change diffs against it.
            dirty.old_value = entry.value;

            if (entry.value === EMPTY && entry.signal === undefined)
            {
                // The entry was deleted (and nothing is ref()ing it, so it's gone from
                // storage too): drop the ref so entry+ref can be GCed. Re-adding the
                // key creates a fresh entry with fresh refs.
                dirty.prev = dirty.next = undefined;
            }
            else
            {
                // Move the ref back to the entry's subscriber list so it can receive
                // the next changes.
                const existing_subscribers = entry.subscribers;
                entry.subscribers = dirty;
                dirty.prev = undefined;
                dirty.next = existing_subscribers;
                if (existing_subscribers !== undefined)
                    existing_subscribers.prev = dirty;
            }

            // Proceed to the next dirty entry in this loop
            dirty = next;
        }
    }
}

/**
 * Detach a core from everything that references it: pending dirty refs, per-entry
 * subscriber lists, and the source collections' consumer lists.
 */
function release_core(core: KeyedCollectionConsumerCore<any, any, any, any>)
{
    core.is_dirty = undefined;
    const refs = core.refs2;
    for (let i = 0; i < refs.length; i++)
    {
        const subscriber = refs[i];
        subscriber.source.remove_consumer(core);

        if (subscriber.source.consumers === subscriber)
            subscriber.source.consumers = subscriber.next;
        if (subscriber.next)
            subscriber.next.prev = subscriber.prev;
        if (subscriber.prev)
            subscriber.prev.next = subscriber.next;
    }
    refs.length = 0;
}

// This gets called whenever a KeyedCollectionConsumer gets GCed.
// It cleans up all underlying subscriptions referencing the core object.
//
// The held value is a WeakRef, not the core: a registry holds its held values
// strongly, so holding the core would root core → sources → (user closures such as a
// mapper's `fn`, which may share a V8 closure context with code that references this
// consumer) → wrapper, and the wrapper would never be finalized. With a WeakRef, an
// unrooted cycle is plain garbage. If the core is still alive, some live source holds
// it, and it gets detached from there. Only dereferenced here, never on a hot path.
export const finalizer = new FinalizationRegistry((core: WeakRef<KeyedCollectionConsumerCore<any, any, any, any>>) =>
{
    const live = core.deref();
    if (live !== undefined)
        release_core(live);
});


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
export class KeyedCollectionConsumer<K, T, O, C = undefined>
{
    source: KeyedCollection<K, T, any>;

    core: KeyedCollectionConsumerCore<K, T, O, C>;

    constructor(
        value: O,
        reducer: KeyedReducer<K, T, O, C>,
        source: KeyedCollection<K, T, any>,
        context?: C & object,
    )
    {
        this.core = new KeyedCollectionConsumerCore(value, reducer, context);

        this.source = source;

        source.consume(this);

        finalizer.register(this, new WeakRef(this.core), this);
    }

    get() { return this.core.get(); } // this causes reactivity!

    /** Immediately detach from all sources instead of waiting for GC. */
    dispose()
    {
        finalizer.unregister(this);
        release_core(this.core);
    }
}
