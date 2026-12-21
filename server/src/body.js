export const MAX_BODY = 64 * 1024;

// 본문을 정한 크기까지만 읽는다. 넘으면 null (AC-51)
export async function readBody(request) {
  if (Number(request.headers.get("content-length")) > MAX_BODY) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(all);
}
