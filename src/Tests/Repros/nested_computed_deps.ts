// npx tsx ./src/Tests/Repros/nested_computed_deps.ts
//
// Repro for: Computed._get() corrupts its dependency list when the computed is
// evaluated *while another computed is being evaluated* (nested evaluation).
//
// _get() iterates the global listener stack from `global_listener_index` (the
// absolute stack position where this computed's deps start) but uses that same
// absolute `i` to index its own `subscribed_to`, and shrinks with the absolute
// stack length. For a top-level computed `global_listener_index` is 0, so the
// bug is invisible. For a nested one it is > 0.

// @ts-ignore Compile-time define; substituted by rollup, provided manually under tsx.
globalThis.$USE_WEAK_REFS$ = false;

import { NativeSignal } from "../../Core/NativeSignal.js";
import { Computed } from "../../Core/Computed.js";

let failures = 0;
function check(name: string, actual: any, expected: any)
{
    const ok = Object.is(actual, expected);
    if (!ok) failures++;
    console.log(`${ok ? "PASS" : "FAIL"} ${name} = ${String(actual)}${ok ? "" : ` (expected ${String(expected)})`}`);
}

function count_dependants(s: NativeSignal<any>)
{
    let n = 0;
    for (let d = s.dependants; d !== undefined && n < 1000; d = d.next) n++;
    return n;
}

const a = new NativeSignal(1);
const b = new NativeSignal(10);
const c = new NativeSignal(100);

// `inner` depends on b and c. It is only ever read from inside `outer`,
// after `outer` has already read `a`, so its deps start at stack position 1.
let inner_runs = 0;
const inner = new Computed(() => { inner_runs++; return b.get() + c.get(); });
const outer = new Computed(() => a.get() + inner.get());

check("initial outer", outer.get(), 111);
check("inner.subscribed_to.length after first run", inner.subscribed_to.length, 2);

for (let round = 1; round <= 4; round++)
{
    b.set(b.get() + 1);
    outer.get();
    console.log(`-- after round ${round}: inner.subscribed_to = [${inner.subscribed_to.map(e => e.signal === b ? "b" : e.signal === c ? "c" : "?").join(", ")}], ` +
        `b.dependants = ${count_dependants(b)}, c.dependants = ${count_dependants(c)}`);
}

check("inner.subscribed_to.length after 4 rounds (should stay 2)", inner.subscribed_to.length, 2);
check("b has exactly 1 dependant (inner)", count_dependants(b), 1);
check("c has exactly 1 dependant (inner)", count_dependants(c), 1);

// Consequence: a stale duplicate entry whose `last` is never refreshed makes
// _validate() always report "changed", so inner re-runs even when nothing
// it depends on changed. `a` is not a dependency of `inner` at all.
const runs_before = inner_runs;
a.set(a.get() + 1);
outer.get();
check("inner re-runs when only `a` (not its dep) changed", inner_runs - runs_before, 0);

check("final outer value", outer.get(), a.get() + b.get() + c.get());

// ---------------------------------------------------------------------------
// Part 2: the stale entries are unsubscribed *again* on every run. Unlinking an
// already-unlinked list node X does `X.prev.next = X.next`. If X's old `next`
// neighbour has since been unsubscribed itself, that write splices the dead
// node back into the signal's dependant list. Required order on `x`'s list
// (newest first): watcher_new -> inner2 -> watcher_old.
console.log("\n-- part 2: double-unsubscribe resurrects dead list nodes");

const x = new NativeSignal(0);
const y = new NativeSignal(0);

function count_dependants_of(s: NativeSignal<any>, target: object)
{
    let n = 0;
    for (let d = s.dependants; d !== undefined; d = d.next)
        if (d.value === target) n++;
    return n;
}

// watcher_old is an eager computed, i.e. an effect: it re-runs on its own when a dep changes.
let watcher_old_runs = 0;
const watcher_old = new Computed(() => { watcher_old_runs++; return x.get() + y.get(); }, undefined, true);
                                                           // subscribes first (oldest node)
const inner2 = new Computed(() => x.get() + y.get());
const outer2 = new Computed(() => a.get() + inner2.get());
outer2.get();                                              // inner2 nested at stack position 2
const watcher_new = new Computed(() => x.get() + y.get());
watcher_new.get();                                         // newest node

x.set(1); outer2.get();        // inner2 run 2: old entries kept as stale, not removed from subscribed_to
x.set(2); watcher_old.get();   // watcher_old re-subscribes: its old node is unlinked (now dead)
x.set(3); outer2.get();        // inner2 run 3: stale entry unlinked again -> dead watcher_old node spliced back in

console.log(`   x.dependants = ${count_dependants(x)} (expected 3)`);
check("watcher_old appears once in x.dependants", count_dependants_of(x, watcher_old), 1);
check("x has exactly 3 dependants", count_dependants(x), 3);

// Practical consequence: nobody holds a reference to the resurrected node, so
// nothing can ever unsubscribe it. destroy() removes only the live node; x keeps
// marking the destroyed effect dirty, and the effect keeps re-running.
await new Promise(r => setTimeout(r, 0));   // flush emits queued before destroy
watcher_old.destroy();
check("watcher_old still in x.dependants after destroy()", count_dependants_of(x, watcher_old), 0);
const runs_before_destroyed = watcher_old_runs;
x.set(100);
await new Promise(r => setTimeout(r, 0));
x.set(101);
await new Promise(r => setTimeout(r, 0));
check("destroyed effect re-runs after x changes twice", watcher_old_runs - runs_before_destroyed, 0);

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
process.exitCode = failures ? 1 : 0;
