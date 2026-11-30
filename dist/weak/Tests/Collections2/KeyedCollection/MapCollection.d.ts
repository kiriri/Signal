import { EMPTY } from "../Collection2.js";
import { KeyedCollection, KeyedCollectionEntry } from "./KeyedCollection.js";
export declare class MapCollection<K, T> extends KeyedCollection<K, T, Map<K, KeyedCollectionEntry<K, T>>> {
    value: Map<K, KeyedCollectionEntry<K, T>>;
    constructor(init?: Map<K, T> | Iterable<readonly [K, T]>);
    entry(key: K): KeyedCollectionEntry<K, T>;
    entries(): MapIterator<KeyedCollectionEntry<K, T>>;
    protected create_entry(key: K, value: T | typeof EMPTY): any;
    set(key: K, value: T): void;
    delete(key: K): boolean;
}
