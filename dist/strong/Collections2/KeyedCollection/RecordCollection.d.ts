import { EMPTY } from "../Collection2.js";
import { KeyedCollection, KeyedCollectionEntry } from "./KeyedCollection.js";
export declare class RecordCollection<K extends string, T> extends KeyedCollection<K, T, Record<K, KeyedCollectionEntry<K, T>>> {
    value: Record<K, KeyedCollectionEntry<K, T>>;
    constructor(init?: Record<K, T>);
    entry(key: K): Record<K, KeyedCollectionEntry<K, T>>[K];
    entries(): KeyedCollectionEntry<K, T>[];
    protected create_entry(key: K, value: T | typeof EMPTY): any;
    set(key: K, value: T): void;
    delete(key: K): boolean;
}
