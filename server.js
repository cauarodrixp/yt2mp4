const express = require('express');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const TMP = path.join(__dirname, 'tmp');
const MAX_CONCURRENT = 2;
const MAX_DURATION = 60 * 60;
const QUALITIES = [360, 480, 720, 1080];
const HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'];

fs.mkdirSync(TMP, { recursive: true });
const app = express();
app.set('trust proxy', 1);
app.use(express.static(path.join(__dirname, 'public')));

let active = 0;
const hits = new Map();

function rateLimit(req, res, next) {
  const now = Date.now();
  const arr = (hits.get(req.ip) || []).filter(t => now - t < 60000);
  if (arr.length >= 10) return res.status(429).json({ error: 'Muitas requisições. Aguarde 1 minuto.' });
  arr.push(now); hits.set(req.ip, arr); next();
}

function validUrl(raw) {
  try {
    const u = new URL(raw);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    if (!HOSTS.includes(u.hostname.toLowerCase()) || u.username || u.password || u.port) return null;
    return u.toString();
  } catch { return null; }
}

function runYtDlp(args) {
  return new Promise((resolve, reject) => {
    const p = spawn('yt-dlp', args);
    let out = '', err = '';
    p.stdout.on('data', d => out += d);
    p.stderr.on('data', d => err += d);
    p.on('error', e => reject(new Error('yt-dlp não encontrado. Instale: https://github.com/yt-dlp/yt-dlp')));
    p.on('close', code => code === 0 ? resolve(out) : reject(new Error((console.error(err.slice(-4000)), err.split('\n').filter(Boolean).pop()) || 'Falha no yt-dlp')));
  });
}

app.get('/api/info', rateLimit, async (req, res) => {
  const url = validUrl(req.query.url);
  if (!url) return res.status(400).json({ error: 'Link inválido. Use um link do YouTube.' });
  try {
    const out = await runYtDlp(['--no-playlist', '--no-warnings', '-J', '--', url]);
    const j = JSON.parse(out);
    const heights = new Set((j.formats || []).map(f => f.height).filter(Boolean));
    const qualities = QUALITIES.filter(q => [...heights].some(h => h >= q * 0.9));
    res.json({
      title: j.title, channel: j.uploader, duration: j.duration,
      thumbnail: j.thumbnail, qualities: qualities.length ? qualities : [360],
      isLive: !!j.is_live
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/download', rateLimit, async (req, res) => {
  const url = validUrl(req.query.url);
  if (!url) return res.status(400).json({ error: 'Link inválido.' });
  const q = parseInt(req.query.quality, 10);
  if (!QUALITIES.includes(q)) return res.status(400).json({ error: 'Qualidade inválida.' });
  if (active >= MAX_CONCURRENT) return res.status(503).json({ error: 'Servidor ocupado. Tente em instantes.' });

  active++;
  const id = crypto.randomBytes(8).toString('hex');
  const outTpl = path.join(TMP, id + '.%(ext)s');
  const file = path.join(TMP, id + '.mp4');
  const cleanup = () => {
    for (const f of fs.readdirSync(TMP)) {
      if (f.startsWith(id + '.')) fs.unlink(path.join(TMP, f), () => {});
    }
  };
  let child;
  let disconnected = false;
  res.on('close', () => { if (!res.writableEnded) { disconnected = true; if (child) child.kill('SIGKILL'); } });

  try {
    const info = JSON.parse(await runYtDlp(['--no-playlist', '--no-warnings', '-J', '--', url]));
    if (disconnected) throw new Error('Conexão encerrada.');
    if (info.is_live) throw new Error('Lives em andamento não são suportadas.');
    if (MAX_DURATION && info.duration > MAX_DURATION) throw new Error('Vídeo muito longo (limite de ' + MAX_DURATION / 60 + ' min).');

    const fmt = 'bv*[height<='+q+'][ext=mp4]+ba[ext=m4a]/bv*[height<='+q+']+ba/b[height<='+q+']/b';
    await new Promise((resolve, reject) => {
      child = spawn('yt-dlp', ['--no-playlist', '--no-warnings', '-f', fmt,
        '--merge-output-format', 'mp4', '--remux-video', 'mp4', '-o', outTpl, '--', url]);
      let err = '';
      child.stderr.on('data', d => err += d);
      child.on('error', () => reject(new Error('yt-dlp/ffmpeg não encontrado no servidor.')));
      child.on('close', c => c === 0 ? resolve() : reject(new Error((console.error(err.slice(-4000)), err.split('\n').filter(Boolean).pop()) || 'Falha na conversão')));
    });

    if (!fs.existsSync(file)) throw new Error('Arquivo MP4 não foi gerado.');
    const safe = (info.title || 'video').replace(/[^\w\- ]+/g, '').trim().slice(0, 80) || 'video';
    await new Promise((resolve, reject) => res.download(file, safe + '.mp4', err => err ? reject(err) : resolve()));
  } catch (e) {
    if (!res.headersSent && !disconnected) res.status(500).json({ error: e.message });
  } finally { cleanup(); active--; }
});

setInterval(() => {
  for (const f of fs.readdirSync(TMP)) {
    const p = path.join(TMP, f);
    try { if (Date.now() - fs.statSync(p).mtimeMs > 30 * 60 * 1000) fs.unlinkSync(p); } catch {}
  }
  for (const [ip, times] of hits) if (times.every(t => Date.now()-t >= 60000)) hits.delete(ip);
}, 10 * 60 * 1000);

app.listen(PORT, '0.0.0.0', () => console.log('Rodando na porta ' + PORT));
