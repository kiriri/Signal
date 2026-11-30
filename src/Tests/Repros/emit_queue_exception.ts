// npx tsx ./src/Tests/Repros/emit_queue_exception.ts
//
// Repro for: EventManager.#process_queue has no try/catch. It swaps in a fresh
// queue, then runs the old one. If one subscriber throws, every emit queued
// after it is dropped. Those signals keep their negative ("emit queued")
// version, so dirty() takes the "already queued" branch forever and they never
// emit again.
//
// Node crashes on an uncaught microtask exception by default; browsers log it
// and carry on. We install a handler to mimic the browser behaviour.

// @ts-ignore Compile-time define; substituted by rollup, provided manually under tsx.
globalThis.$USE_WEAK_REFS$ = false;

import { NativeSignal } from "../../Core/NativeSignal.js";

process.on("uncaughtException", e => console.log(`   (uncaught, as a browser would log it: ${(e as Error).message})`));

let failures = 0;
function check(name: string, actual: any, expected: any)
{
    const ok = Object.is(actual, expected);
    if (!ok) failures++;
    console.log(`${ok ? "PASS" : "FAIL"} ${name} = ${String(actual)}${ok ? "" : ` (expected ${String(expected)})`}`);
}

const tick = () => new Promise<void>(r => setTimeout(r, 0));

const buggy = new NativeSignal(0);
const healthy = new NativeSignal("hello");

const buggy_sub = (_: any, v: number) => { if (v === 1) throw new Error("subscriber bug on value 1"); };
const seen: string[] = [];
const healthy_sub = (_: any, v: string) => { seen.push(v); };
buggy.subscribe(buggy_sub);
healthy.subscribe(healthy_sub);

// Same synchronous batch: buggy is queued first, healthy second.
buggy.set(1);
healthy.set("world");
await tick();

check("healthy subscriber saw 'world' (same batch as the throw)", seen.includes("world"), true);
check("healthy.version is positive (not stuck as 'queued')", healthy.version > 0, true);

// A later, completely unrelated update to `healthy`.
healthy.set("again");
await tick();
check("healthy subscriber saw 'again' (next batch, nothing throws)", seen.includes("again"), true);

console.log(`   seen = ${JSON.stringify(seen)}, healthy.get() = ${JSON.stringify(healthy.get())}`);

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
process.exitCode = failures ? 1 : 0;
