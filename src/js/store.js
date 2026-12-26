// History lives in this browser only. Demo data gets its own database.
let current;

const wrap = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error);
});

export function useStore(demo) {
  const request = indexedDB.open(demo ? 'obd-demo' : 'obd', 3);
  request.onupgradeneeded = () => {
    const db = request.result;
    const add = (name, keyPath) => {
      if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });
    };
    ['scans', 'trips', 'cars', 'repairs', 'reminders'].forEach((name) => add(name, 'id'));
    add('samples', ['trip', 't']);
  };
  current = wrap(request);
  return current;
}

async function open(stores, mode) {
  const db = await current;
  return db.transaction(stores, mode);
}

const byTrip = (id) => IDBKeyRange.bound([id, 0], [id, Infinity]);

export async function list(store) {
  const tx = await open(store, 'readonly');
  return wrap(tx.objectStore(store).getAll());
}

export async function get(store, id) {
  const tx = await open(store, 'readonly');
  return wrap(tx.objectStore(store).get(id));
}

export async function put(store, item) {
  const tx = await open(store, 'readwrite');
  tx.objectStore(store).put(item);
  return done(tx);
}

export async function putTrip(trip, samples) {
  const tx = await open(['trips', 'samples'], 'readwrite');
  tx.objectStore('trips').put(trip);
  samples.forEach((s) => tx.objectStore('samples').put({ trip: trip.id, ...s }));
  return done(tx);
}

export async function samplesFor(id) {
  const tx = await open('samples', 'readonly');
  return wrap(tx.objectStore('samples').getAll(byTrip(id)));
}

export async function remove(store, id) {
  const tx = await open(store === 'trips' ? ['trips', 'samples'] : [store], 'readwrite');
  tx.objectStore(store).delete(id);
  if (store === 'trips') tx.objectStore('samples').delete(byTrip(id));
  return done(tx);
}

// Several stores in one go. Samples come only for the trips pickTrips returns.
export async function dump(kinds, pickTrips) {
  const tx = await open([...kinds, 'samples'], 'readonly');
  const lists = await Promise.all(kinds.map((kind) => wrap(tx.objectStore(kind).getAll())));
  const data = {};
  kinds.forEach((kind, i) => { data[kind] = lists[i]; });
  const samples = await Promise.all(pickTrips(data.trips).map((id) => wrap(tx.objectStore('samples').getAll(byTrip(id)))));
  return { ...data, samples: samples.flat() };
}

export async function putAll(lists) {
  const tx = await open(Object.keys(lists), 'readwrite');
  Object.entries(lists).forEach(([kind, items]) => items.forEach((item) => tx.objectStore(kind).put(item)));
  return done(tx);
}
