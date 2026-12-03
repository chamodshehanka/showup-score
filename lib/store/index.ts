import { MemoryStore } from "./memory";
import type { Store } from "./types";

export type { Store } from "./types";

// One store per process. Kept on globalThis so dev hot reloads reuse it.
const g = globalThis as unknown as { __showupStore?: Store };

export async function getStore(): Promise<Store> {
  if (g.__showupStore) return g.__showupStore;
  const kind = process.env.SHOWUP_STORE ?? "firestore";
  if (kind === "memory") {
    g.__showupStore = new MemoryStore();
  } else if (kind === "firestore") {
    const { FirestoreStore } = await import("./firestore");
    g.__showupStore = new FirestoreStore();
  } else {
    throw new Error("SHOWUP_STORE must be 'firestore' or 'memory'");
  }
  return g.__showupStore;
}
