// The two large files hand tracking needs. They are fetched the first time the camera is turned on,
// kept in the browser, and read from there after that, with no internet.

/** Their size together, put in by the build: a compressed download does not say how much is coming. */
declare const __CAMERA_BYTES__: number;
const CACHE = `unfold-camera-${__CAMERA_BYTES__}`;

export async function cameraFiles(urls: string[], progress: (share: number) => void): Promise<Uint8Array<ArrayBuffer>[]> {
  // Not there on plain http away from localhost; then the files are simply fetched each time.
  const cache = 'caches' in self ? await caches.open(CACHE) : null;
  if (cache) for (const name of await caches.keys()) if (name.startsWith('unfold-camera-') && name !== CACHE) await caches.delete(name);
  let got = 0, shown = -1;
  const count = (bytes: number) => {
    got += bytes;
    const percent = Math.min(99, Math.floor((got / __CAMERA_BYTES__) * 100));
    if (percent !== shown) progress((shown = percent) / 100);
  };
  const files: Uint8Array<ArrayBuffer>[] = [];
  for (const url of urls) {
    const kept = await cache?.match(url);
    if (kept) {
      const bytes = new Uint8Array(await kept.arrayBuffer());
      got += bytes.length;
      files.push(bytes);
      continue;
    }
    const reply = await fetch(url);
    if (!reply.ok || !reply.body) throw new Error(`${url} answered ${reply.status}`);
    const parts: Uint8Array<ArrayBuffer>[] = [], reader = reply.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value as Uint8Array<ArrayBuffer>);
      count(value.length);
    }
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    // A full disk must not stop the camera: it is only asked for again next time.
    await cache?.put(url, new Response(bytes, { headers: { 'content-type': reply.headers.get('content-type') ?? 'application/octet-stream' } }))
      .catch((error) => console.warn('[Unfold] camera file not kept', error));
    files.push(bytes);
  }
  return files;
}
