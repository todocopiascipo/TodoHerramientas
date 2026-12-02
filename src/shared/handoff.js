// Pase de archivos entre herramientas de la suite (mismo origen) vía IndexedDB.
// Registro: { id, target, origen, fecha, files: [{ name, type, blob }] }.
// public/apps/autofigu/app.js tiene una copia mínima de takeHandoff (no puede importar de src).

const DB_NAME = 'todocopias';
const STORE = 'handoff';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function done(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function putHandoff(target, files, origen) {
  const db = await openDb();
  const transaction = db.transaction(STORE, 'readwrite');
  const record = {
    id: `${target}-${Date.now()}`, target, origen, fecha: new Date().toISOString(),
    files: files.map((file) => ({ name: file.name, type: file.type, blob: file }))
  };
  transaction.objectStore(STORE).put(record);
  await done(transaction);
  db.close();
  return record.id;
}

// Devuelve y borra los archivos pendientes para una herramienta.
export async function takeHandoff(target) {
  const db = await openDb();
  const transaction = db.transaction(STORE, 'readwrite');
  const store = transaction.objectStore(STORE);
  const records = await new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result.filter((record) => record.target === target));
    request.onerror = () => reject(request.error);
  });
  records.forEach((record) => store.delete(record.id));
  await done(transaction);
  db.close();
  return records;
}
