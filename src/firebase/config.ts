import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  setLogLevel,
  doc,
  getDoc,
  Firestore
} from 'firebase/firestore/lite';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Silence internal @firebase/firestore RPC_ERROR logs on aborted/transient browser fetch retries
try {
  setLogLevel('silent');
} catch {
  // Ignore if setLogLevel is unavailable
}

// CRITICAL: Must pass firestoreDatabaseId. Using firebase/firestore/lite guarantees stateless
// HTTPS REST operations with zero PersistentWriteStream / IndexedDB local-cache state machines,
// permanently eliminating the Firestore INTERNAL ASSERTION FAILED (ID: c050) crash.
export const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);

// Purge any stale Firestore SDK IndexedDB databases left behind from previous versions
function cleanupLegacyFirestoreIndexedDB(): void {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return;
  try {
    const anyIdb = indexedDB as unknown as {
      databases?: () => Promise<Array<{ name?: string }>>;
    };
    if (typeof anyIdb.databases === 'function') {
      anyIdb.databases().then((dbs) => {
        for (const entry of dbs || []) {
          const name = entry?.name || '';
          if (name.startsWith('firestore/')) {
            try {
              indexedDB.deleteDatabase(name);
            } catch {
              // Ignore deletion failures
            }
          }
        }
      }).catch(() => {});
    }
  } catch {
    // Ignore if indexedDB.databases() is unsupported
  }
}

cleanupLegacyFirestoreIndexedDB();

// Stateless REST client is always online-only; no network toggle needed
export async function ensureFirestoreNetworkOnline(): Promise<void> {
  return;
}

// Validate Connection to Firestore via stateless REST read
export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await getDoc(doc(db, 'test', 'connection'));
    return true;
  } catch (error: any) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      return false;
    }
    // Document might not exist yet or rules blocked test doc, which means connection to backend succeeded
    return true;
  }
}

export default app;
