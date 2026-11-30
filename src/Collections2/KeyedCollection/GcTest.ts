// npx tsx --expose-gc ./src/Collections2/KeyedCollection/GcTest.ts
//
// Checks that dropped consumers / mappers / computeds over a keyed collection get
// garbage collected and unlinked from a source that is still alive.

// @ts-ignore Compile-time define; substituted by rollup, provided manually under tsx.
globalThis.$USE_WEAK_REFS$ = true;

import { Computed } from "../../Core/Computed.js";
import { EMPTY } from "../Collection2.js";
import type { KeyedCollection, KeyedCollectionEntryRef } from "./KeyedCollection.js";
import { KeyedCollectionConsumer } from "./KeyedCollectionConsumer.js";
import { MapCollection } from "./MapCollection.js";
import { MappedCollection } from "./MappedCollection.js";

const gc = (globalThis as any).gc as () => void;
if (typeof gc !== "function")
    throw new Error("run with --expose-gc");

let failures = 0;
function check(name: string, ok: boolean, detail = "")
{
    if (!ok) failures++;
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`);
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** gc + wait repeatedly (FinalizationRegistry callbacks run on later ticks) until `cond` holds. */
async function collect_until(cond: () => boolean, rounds = 20): Promise<number>
{
    // Order matters: `WeakRef.deref()` (inside `cond`) keeps its target alive until
    // the end of the current job, so never gc() in the same job as a check.
    for (let i = 0; i < rounds; i++)
    {
        await sleep(0);
        gc();
        await sleep(20);
        if (cond()) return i;
    }
    return -1;
}

function consumer_count(c: KeyedCollection<any, any, any>)
{
    let n = 0;
    for (let l = c.consumers; l; l = l.next) n++;
    return n;
}

function entry_subscriber_count(c: KeyedCollection<any, any, any>)
{
    let n = 0;
    for (const e of c.entries())
        for (let r = e.subscribers; r; r = r.next) n++;
    return n;
}

function live_dependants(c: { dependants: any })
{
    let n = 0;
    for (let d = c.dependants; d; d = d.next)
        if (d.value.deref() !== undefined) n++;
    return n;
}

const sum = (ref: KeyedCollectionEntryRef<any, number>, cur: number) =>
    cur + (ref.ref.value !== EMPTY ? ref.ref.value : 0) - (ref.old_value !== EMPTY ? ref.old_value : 0);

const make_source = () => new MapCollection<string, number>([["a", 1], ["b", 2], ["c", 3]]);

async function main()
{
    // ── 1. plain consumer dropped ───────────────────────────────────────────
    {
        const src = make_source();
        (() =>
        {
            const c = new KeyedCollectionConsumer(0, sum, src);
            c.get(); // poll → refs move onto the entries' subscriber lists
        })();
        check("1 consumer attached", consumer_count(src) === 1 && entry_subscriber_count(src) === 3);
        const rounds = await collect_until(() => consumer_count(src) === 0);
        check("1 dropped consumer unlinked from source", rounds >= 0, `rounds=${rounds}`);
        check("1 entry subscriber refs released", entry_subscriber_count(src) === 0, `left=${entry_subscriber_count(src)}`);
        src.set("a", 5); // must not throw / touch the dead consumer
    }

    // ── 2. consumer never polled (refs still on its dirty list) dropped ─────
    {
        const src = make_source();
        (() => { new KeyedCollectionConsumer(0, sum, src); })();
        const rounds = await collect_until(() => consumer_count(src) === 0);
        check("2 unpolled dropped consumer unlinked", rounds >= 0, `rounds=${rounds}`);
    }

    // ── 3. Computed over the collection dropped ──────────────────────────────
    {
        const src = make_source();
        (() =>
        {
            const comp = new Computed(() => src.get().size);
            comp.get();
        })();
        check("3 computed registered as dependant", live_dependants(src) === 1);
        const rounds = await collect_until(() => live_dependants(src) === 0);
        check("3 dropped computed collected", rounds >= 0, `rounds=${rounds}`);
        src.set("z", 1); // dirty walk prunes the dead weakref
        let total = 0;
        for (let d = src.dependants; d; d = d.next) total++;
        check("3 dead dependant link pruned on next change", total === 0, `links=${total}`);
    }

    // ── 4. Computed over a consumer dropped (consumer kept) ─────────────────
    {
        const src = make_source();
        const cons = new KeyedCollectionConsumer(0, sum, src);
        (() => { const comp = new Computed(() => cons.get() * 2); comp.get(); })();
        const rounds = await collect_until(() => live_dependants(cons.core) === 0);
        check("4 computed over consumer collected", rounds >= 0, `rounds=${rounds}`);
        src.set("a", 10);
        check("4 kept consumer still correct", cons.get() === 15, `got ${cons.get()}`);
    }

    // ── 5. MappedCollection dropped while its source stays alive ────────────
    {
        const src = make_source();
        let mapped_ref!: WeakRef<object>;
        (() =>
        {
            const mapped = new MappedCollection(src, v => v * 2);
            mapped.get();
            mapped_ref = new WeakRef(mapped);
        })();
        check("5 mapper attached to source", consumer_count(src) === 1);
        const rounds = await collect_until(() => mapped_ref.deref() === undefined);
        check("5 dropped MappedCollection collected", rounds >= 0, `rounds=${rounds}`);
        const r2 = await collect_until(() => consumer_count(src) === 0);
        check("5 dropped MappedCollection unlinked from source", r2 >= 0, `consumers=${consumer_count(src)}`);
    }

    // ── 6. consumer owned by an object its reducer writes into ─────────────
    // (the MappedCollection pattern: the owner goes in `context`, held weakly —
    // never in `value` or the reducer's closure)
    {
        const src = make_source();
        let owner_ref!: WeakRef<object>;
        (() =>
        {
            const owner: { seen: number, consumer?: KeyedCollectionConsumer<string, number, null, any> } = { seen: 0 };
            owner.consumer = new KeyedCollectionConsumer(null, (_r, cur, o: typeof owner) => { o.seen++; return cur; }, src, owner);
            owner.consumer.get();
            owner_ref = new WeakRef(owner);
        })();
        const rounds = await collect_until(() => owner_ref.deref() === undefined);
        check("6 consumer owner (via context) collected", rounds >= 0, `rounds=${rounds}`);
        const r2 = await collect_until(() => consumer_count(src) === 0);
        check("6 its consumer unlinked from source", r2 >= 0, `consumers=${consumer_count(src)}`);
    }

    // ── 6b. a live context-owner still receives every change ────────────────
    {
        const src = make_source();
        const owner = { seen: 0, consumer: undefined as any };
        owner.consumer = new KeyedCollectionConsumer(null, (_r, cur, o: typeof owner) => { o.seen++; return cur; }, src, owner);
        owner.consumer.get();
        for (let i = 0; i < 5; i++) { await sleep(0); gc(); await sleep(5); }
        src.set("a", 9); src.set("z", 1);
        owner.consumer.get();
        check("6b live owner sees changes after GC", owner.seen === 5, `seen=${owner.seen}`);
    }

    // ── 7. whole chain dropped: source → mapped → consumer + computed ───────
    {
        const refs: WeakRef<object>[] = [];
        (() =>
        {
            const src = make_source();
            const mapped = new MappedCollection(src, v => v + 1);
            const cons = new KeyedCollectionConsumer(0, sum, mapped);
            const comp = new Computed(() => cons.get());
            comp.get();
            src.set("d", 4);
            comp.get();
            refs.push(new WeakRef(src), new WeakRef(mapped), new WeakRef(cons), new WeakRef(comp));
        })();
        const rounds = await collect_until(() => refs.every(r => r.deref() === undefined));
        check("7 entire unreferenced chain collected", rounds >= 0,
            `alive=${refs.map(r => r.deref() !== undefined ? 1 : 0).join("")}`);
    }

    // ── 8. many churned consumers don't accumulate on a long-lived source ───
    {
        const src = make_source();
        // In a sync IIFE: a suspended async function keeps its saved registers,
        // which would pin the loop's last `c`.
        (() =>
        {
            for (let i = 0; i < 2000; i++)
            {
                const c = new KeyedCollectionConsumer(0, sum, src);
                c.get();
                if (i % 100 === 0) src.set("a", i);
            }
        })();
        const rounds = await collect_until(() => consumer_count(src) === 0, 40);
        check("8 2000 churned consumers all unlinked", rounds >= 0,
            `consumers=${consumer_count(src)} subs=${entry_subscriber_count(src)}`);
    }

    console.log(failures === 0 ? "\nAll GC tests passed." : `\n${failures} GC test(s) FAILED.`);
    (globalThis as any).process.exitCode = failures === 0 ? 0 : 1;
}

main();
