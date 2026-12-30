// Pure client-side Compose serializer. Quote scalars and escape Compose interpolation.
export function generateCompose({version, port, bind, baseUrl, timezone, upload, storage, path}) {
  const invalid = field => { throw new Error(field); };
  if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version)) invalid('version');
  if (!/^\d+$/.test(port) || Number(port)<1 || Number(port)>65535) invalid('port');
  if (!['127.0.0.1','0.0.0.0'].includes(bind)) invalid('bind');
  let origin;
  try {
    const u = new URL(baseUrl || `http://localhost:${Number(port)}`);
    if (!['http:','https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash || u.pathname !== '/' || /[\s\x00-\x1f]/.test(baseUrl)) throw Error();
    origin = u.origin;
  } catch { invalid('baseUrl'); }
  if (!/^\d+$/.test(upload) || Number(upload)<1 || Number(upload)>1024) invalid('upload');
  if (!timezone || /[\s\x00-\x1f]/.test(timezone)) invalid('timezone');
  try { new Intl.DateTimeFormat('en',{timeZone:timezone}); } catch { invalid('timezone'); }
  if (!['volume','bind'].includes(storage)) invalid('storage');
  if (storage==='bind' && (!path.startsWith('/') || path==='/' || /[\x00-\x1f\x7f]/.test(path))) invalid('path');
  const q = s => JSON.stringify(String(s).replace(/\$/g,'$$$$'));
  return `services:\n  spdnote:\n    image: ghcr.io/spdpcbuild-dev/spdnote:${version}\n    container_name: spdnote\n    hostname: spdnote\n    restart: unless-stopped\n    ports:\n      - ${q(`${bind}:${Number(port)}:8080`)}\n    environment:\n      TZ: ${q(timezone)}\n      BASE_URL: ${q(origin)}\n      MAX_UPLOAD_MB: ${q(Number(upload))}\n    volumes:\n${storage==='volume'?'      - spdnote-data:/data\nvolumes:\n  spdnote-data:\n':`      - type: bind\n        source: ${q(path)}\n        target: /data\n`}`;
}
