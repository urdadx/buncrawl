import type { RunResult } from "@/lib/playground";

// Results are too big for localStorage, where the list of runs is, so they get a database of
// their own. Everything here is best effort: with storage full or blocked, results last until
// the page closes.
const DATABASE = "buncrawl:playground";
const STORE = "results";
/** The newest results kept; a crawl or a screenshot can be several megabytes. */
const MAX_RESULTS = 50;

let opening: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(STORE, { keyPath: "id" }).createIndex("at", "at");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  opening.catch(() => {
    opening = undefined;
  });
  return opening;
}

/** Runs `work` in one transaction, and resolves once what it did is on disk. */
async function transact<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const database = await open();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

/** IDs of the runs whose results are saved. */
export async function savedResults(): Promise<ReadonlySet<string>> {
  const ids = await transact("readonly", (store) => store.getAllKeys()).catch(() => undefined);
  return new Set((ids ?? []).map(String));
}

export async function saveResult(id: string, at: number, result: RunResult): Promise<void> {
  await transact("readwrite", (store) => {
    store.put({ id, at, result });
    const ids = store.index("at").getAllKeys();
    ids.onsuccess = () => {
      for (const old of ids.result.slice(0, -MAX_RESULTS)) store.delete(old);
    };
  }).catch((error: unknown) => console.warn("Could not save the result", error));
}

export async function readResult(id: string): Promise<RunResult | undefined> {
  const row = await transact<{ result: RunResult } | undefined>("readonly", (store) =>
    store.get(id),
  ).catch(() => undefined);
  return row?.result;
}

export async function deleteResults(ids: string[]): Promise<void> {
  await transact("readwrite", (store) => {
    for (const id of ids) store.delete(id);
  }).catch((error: unknown) => console.warn("Could not delete the results", error));
}

export async function deleteAllResults(): Promise<void> {
  await transact("readwrite", (store) => {
    store.clear();
  }).catch((error: unknown) => console.warn("Could not delete the results", error));
}
