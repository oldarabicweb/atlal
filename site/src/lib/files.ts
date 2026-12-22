import { env } from "cloudflare:workers";

import { imageType, MAX_IMAGE, checkAvatar } from "./images";

export { imageType, MAX_IMAGE };

const CHUNK = 1_500_000;

export type FileHead = { key: string; contentType: string; size: number; uploaded: Date; etag: string };
export type StoredFile = FileHead & { body: Uint8Array<ArrayBuffer> };

type Row = { key: string; content_type: string; size: number; chunks: number; etag: string; uploaded: string };

const store = (db?: D1Database) => db ?? env.FILES;

function toHead(r: Row): FileHead {
  return { key: r.key, contentType: r.content_type, size: r.size, uploaded: new Date(r.uploaded), etag: r.etag };
}

function toBytes(v: unknown): Uint8Array {
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (Array.isArray(v)) return Uint8Array.from(v as number[]);
  throw new Error("unexpected blob value");
}

async function digest(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function putFile(key: string, data: ArrayBuffer | Uint8Array | string, contentType: string, db?: D1Database) {
  const bytes: Uint8Array<ArrayBuffer> = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data instanceof Uint8Array ? data : new Uint8Array(data));
  const d = store(db);
  const chunks = Math.max(1, Math.ceil(bytes.byteLength / CHUNK));
  const etag = await digest(bytes);
  const stmts = [
    d.prepare("DELETE FROM file_chunks WHERE key = ?").bind(key),
    d.prepare(
      "INSERT INTO files (key, content_type, size, chunks, etag, uploaded) VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET content_type = excluded.content_type, size = excluded.size, chunks = excluded.chunks, etag = excluded.etag, uploaded = excluded.uploaded"
    ).bind(key, contentType, bytes.byteLength, chunks, etag),
  ];
  for (let i = 0; i < chunks; i++) {
    stmts.push(d.prepare("INSERT INTO file_chunks (key, idx, data) VALUES (?, ?, ?)").bind(key, i, bytes.slice(i * CHUNK, (i + 1) * CHUNK)));
  }
  await d.batch(stmts);
}

export async function headFile(key: string, db?: D1Database): Promise<FileHead | null> {
  const r = await store(db).prepare("SELECT key, content_type, size, chunks, etag, uploaded FROM files WHERE key = ?").bind(key).first<Row>();
  return r ? toHead(r) : null;
}

export async function getFile(key: string, db?: D1Database): Promise<StoredFile | null> {
  const d = store(db);
  const r = await d.prepare("SELECT key, content_type, size, chunks, etag, uploaded FROM files WHERE key = ?").bind(key).first<Row>();
  if (!r) return null;
  const body = new Uint8Array(r.size);
  let offset = 0;
  for (let i = 0; i < r.chunks; i++) {
    const c = await d.prepare("SELECT data FROM file_chunks WHERE key = ? AND idx = ?").bind(key, i).first<{ data: unknown }>();
    if (!c) {
      console.error(`missing chunk ${i} of ${key}`);
      return null;
    }
    const part = toBytes(c.data);
    body.set(part, offset);
    offset += part.byteLength;
  }
  return { ...toHead(r), body };
}

export async function deleteFile(key: string, db?: D1Database) {
  const d = store(db);
  await d.batch([d.prepare("DELETE FROM file_chunks WHERE key = ?").bind(key), d.prepare("DELETE FROM files WHERE key = ?").bind(key)]);
}


export async function storeShot(entryId: number, data: ArrayBuffer): Promise<{ key: string } | { error: "type" | "size" }> {
  if (data.byteLength > MAX_IMAGE) return { error: "size" };
  const bytes = new Uint8Array(data);
  const type = imageType(bytes);
  if (!type) return { error: "type" };
  const key = `shots/${entryId}/${crypto.randomUUID()}.${type.split("/")[1].replace("jpeg", "jpg")}`;
  await putFile(key, bytes, type);
  return { key };
}

export async function storeAvatar(userId: number, data: ArrayBuffer): Promise<{ key: string } | { error: "type" | "size" }> {
  const bytes = new Uint8Array(data);
  const checked = checkAvatar(bytes);
  if ("error" in checked) return checked;
  const key = `avatars/${userId}/${crypto.randomUUID()}.${checked.type.split("/")[1].replace("jpeg", "jpg")}`;
  await putFile(key, bytes, checked.type);
  return { key };
}
