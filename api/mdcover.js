// Funzione di Vercel: passa all'app la miniatura (256 px) di una copertina di MangaDex.
// GET /api/mdcover?m=<id serie MangaDex>&f=<nome file>[&s=512]
const { allow } = require('./_limit.js');
const UA = 'Cardinal/1.0 (+https://cardinal-system.vercel.app)';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FILE = /^[0-9a-f-]{36}\.(jpg|jpeg|png|gif|webp)$/i;

module.exports = async (req, res) => {
  if (!allow(req, res, 'mdcover', 600)) return; // una serie lunga aperta la prima volta chiede 100 copertine e più insieme
  const { m = '', f = '', s = '256' } = req.query || {};
  const size = s === '512' ? '512' : '256'; // 256 per le miniature, 512 per vederla grande
  if (!UUID.test(m) || !FILE.test(f)) { res.status(400).end('richiesta non valida'); return; }
  try {
    const r = await fetch(`https://uploads.mangadex.org/covers/${m}/${f}.${size}.jpg`, { headers: { 'User-Agent': UA } });
    if (!r.ok) { res.status(r.status === 404 ? 404 : 502).end(); return; }
    res.setHeader('Content-Type', r.headers.get('content-type') || 'image/jpeg');
    // le copertine non cambiano (il nome del file è unico): cache lunga sia sul telefono sia su Vercel
    res.setHeader('Cache-Control', 'public, max-age=2592000, s-maxage=31536000, immutable');
    res.status(200).send(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.status(502).end();
  }
};
