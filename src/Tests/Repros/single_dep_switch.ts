// npx tsx ./src/Tests/Repros/single_dep_switch.ts
//
// Repro for: the single-dependency fast path in Computed._get() only compares
// dependency *counts* (1 before, 1 now), not *which* dependency. A computed that
// switches from signal A to signal B keeps listening to A and never to B.
//
// Realistic shape: a computed that reads "the currently selected item's signal",
// where the selection lives in plain (non-reactive) state, e.g. a router param,
// a Map lookup, or a field set by an event handler before triggering a refresh.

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

const price_a = new NativeSignal(1);
const price_b = new NativeSignal(2);

const selection = { current: price_a };          // non-reactive selection
const shown = new Computed(() => selection.current.get());

check("shows A", shown.get(), 1);

// Switch selection, then nudge the computed through its current dep so it re-runs.
selection.current = price_b;
price_a.set(1.5);
check("after switching to B and re-running", shown.get(), 2);
check("subscribed to B", shown.subscribed_to[0].signal === price_b, true);

// Now B changes. `shown` should follow it...
price_b.set(20);
check("follows B's update", shown.get(), 20);

// ...and A changing should no longer matter (it does: A is still the dep, so
// this re-runs and accidentally "fixes" the value, masking the bug).
price_a.set(99);
console.log(`   (after A changes, shown = ${shown.get()}: only correct because the stale A subscription forced a re-run)`);

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
process.exitCode = failures ? 1 : 0;
