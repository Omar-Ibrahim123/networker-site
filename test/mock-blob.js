// In-memory stand-in for @vercel/blob, for local tests only. Never touches the real store.
// Copies the behaviour the API relies on: allowOverwrite, ifMatch (ETags), get -> null when missing,
// list with prefix and paging, del of one or many paths. Also counts operations the way Vercel bills them.
const store = new Map();
const ops = { simple: 0, advanced: 0 };
let n = 0;
let delayMs = 0;
const wait = () => (delayMs ? new Promise((r) => setTimeout(r, Math.random() * delayMs)) : Promise.resolve());

class BlobError extends Error {}
class BlobPreconditionFailedError extends BlobError { constructor() { super('Precondition failed: ETag mismatch.'); } }

async function put(pathname, body, opts = {}) {
  ops.advanced++;
  await wait();
  const cur = store.get(pathname);
  if (opts.ifMatch) {
    if (!cur || cur.etag !== opts.ifMatch) throw new BlobPreconditionFailedError();
  } else if (cur && !opts.allowOverwrite) {
    throw new BlobError('This blob already exists.');
  }
  const etag = '"e' + (++n) + '"';
  store.set(pathname, { body: String(body), etag, uploadedAt: new Date() });
  return { pathname, url: 'mock://' + pathname, etag };
}
async function get(pathname) {
  ops.simple++;
  await wait();
  const cur = store.get(pathname);
  if (!cur) return null;
  return { statusCode: 200, stream: new Response(cur.body).body, headers: new Headers(), blob: { pathname, etag: cur.etag } };
}
async function list({ prefix = '', cursor, limit = 1000 } = {}) {
  ops.advanced++;
  const keys = [...store.keys()].filter((k) => k.startsWith(prefix)).sort();
  const start = cursor ? Number(cursor) : 0;
  const page = keys.slice(start, start + limit);
  const hasMore = start + limit < keys.length;
  return { blobs: page.map((pathname) => ({ pathname })), hasMore, cursor: hasMore ? String(start + limit) : undefined };
}
async function del(paths) {
  (Array.isArray(paths) ? paths : [paths]).forEach((p) => store.delete(p));
}

module.exports = {
  put, get, list, del, BlobError, BlobPreconditionFailedError,
  __store: store, __ops: ops,
  __setDelay(ms) { delayMs = ms; },
  __reset() { store.clear(); ops.simple = 0; ops.advanced = 0; },
};
