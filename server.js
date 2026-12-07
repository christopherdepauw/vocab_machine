import 'dotenv/config';
import express from 'express';
import { writeFile, readFile, mkdir, access } from 'fs/promises';
import { join, basename } from 'path';
import { homedir } from 'os';

const app  = express();
const PORT = process.env.PORT || 3001;
const KEY  = process.env.ANTHROPIC_API_KEY || '';

// Reject cross-origin requests to the billable proxy endpoints. Even with the
// server bound to localhost, any website you visit could POST to
// http://localhost:3001/api/messages from your browser and burn your API key.
// The app itself is served same-origin, so legit requests carry no Origin or a
// localhost Origin; a malicious page carries its own (mismatched) Origin.
const ALLOWED_ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);
function sameOriginOnly(req, res, next) {
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return res.status(403).json({ error: 'Forbidden: cross-origin requests are not allowed.' });
  }
  next();
}

app.use(express.json({ limit: '10mb' }));

// Serve index.html without caching so edits are always picked up
app.get('/', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile('index.html', { root: process.cwd() });
});

app.use(express.static('.'));

app.get('/api/status', (_req, res) => {
  res.json({ ok: !!KEY });
});

app.post('/api/messages', sameOriginOnly, async (req, res) => {
  if (!KEY) return res.status(500).json({ error: 'ANTHROPIC_API_KEY not set in .env' });
  const { model, max_tokens, system, messages } = req.body;
  try {
    const up = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': KEY,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'prompt-caching-2024-07-31',
        'content-type': 'application/json'
      },
      body: JSON.stringify({ model, max_tokens, system, messages })
    });
    const data = await up.json();
    res.status(up.status).json(data);
  } catch (err) {
    res.status(502).json({ error: `Upstream error: ${err.message}` });
  }
});

const VOCAB_DIR    = join(homedir(), 'Desktop', 'vocab_machine');
const BACKUPS_DIR  = join(homedir(), 'Desktop', 'vocab_machine', 'full_state_backups');
const BATCHES_DIR  = join(homedir(), 'Desktop', 'vocab_machine_batches');
const ANKI_MEDIA  = join(homedir(), 'Library', 'Application Support', 'Anki2', 'Bruker 1', 'collection.media');

async function uniqueFilepath(dir, filename) {
  const dot  = filename.lastIndexOf('.');
  const base = dot >= 0 ? filename.slice(0, dot) : filename;
  const ext  = dot >= 0 ? filename.slice(dot)   : '';
  let candidate = join(dir, filename);
  let n = 1;
  while (true) {
    try { await access(candidate); candidate = join(dir, `${base}_${n++}${ext}`); }
    catch { return candidate; }
  }
}

// Save text file — dest 'vocab_machine' for current.tsv (overwrite); batches gets unique name
app.post('/api/save-anki', async (req, res) => {
  const { content, filename, dest, overwrite } = req.body;
  if (!content || !filename) return res.status(400).json({ error: 'Missing content or filename' });
  const dir = dest === 'backups' ? BACKUPS_DIR : dest === 'vocab_machine' ? VOCAB_DIR : BATCHES_DIR;
  try {
    await mkdir(dir, { recursive: true });
    const filepath = (dest === 'vocab_machine' || overwrite)
      ? join(dir, filename)
      : await uniqueFilepath(dir, filename);
    await writeFile(filepath, content, 'utf8');
    res.json({ ok: true, path: filepath, filename: basename(filepath) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Write MP3 directly to Anki collection.media
app.post('/api/save-audio', async (req, res) => {
  const { filename, data } = req.body; // data is base64-encoded MP3
  if (!filename || !data) return res.status(400).json({ error: 'Missing filename or data' });
  try {
    await mkdir(ANKI_MEDIA, { recursive: true });
    await writeFile(join(ANKI_MEDIA, filename), Buffer.from(data, 'base64'));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Parse a batch TSV and return [{filename, item}] for audio repair
app.get('/api/parse-batch', async (req, res) => {
  const { file } = req.query;
  if (!file || /[/\\]|\.\./.test(file)) return res.status(400).json({ error: 'Invalid filename' });
  try {
    const content = await readFile(join(BATCHES_DIR, file), 'utf8');
    const items = [];
    for (const line of content.split('\n')) {
      if (line.startsWith('#') || !line.trim()) continue;
      const front = line.split('\t')[2] || '';
      const sm = front.match(/\[sound:([^\]]+\.mp3)\]/);
      const im = front.match(/font-size:28px[^>]*>([^<]+)</);
      if (sm && im) {
        const item = im[1].replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"');
        items.push({ filename: sm[1], item });
      }
    }
    res.json(items);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ElevenLabs TTS proxy — forwards xi-api-key from client header
app.post('/api/tts/:voiceId', sameOriginOnly, async (req, res) => {
  const key = req.headers['xi-api-key'];
  if (!key) return res.status(400).json({ error: 'Missing xi-api-key header' });
  try {
    const up = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${req.params.voiceId}`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify(req.body)
    });
    if (!up.ok) {
      const err = await up.json().catch(() => ({ error: `ElevenLabs ${up.status}` }));
      return res.status(up.status).json(err);
    }
    res.setHeader('content-type', 'audio/mpeg');
    const buf = await up.arrayBuffer();
    res.send(Buffer.from(buf));
  } catch (err) {
    res.status(502).json({ error: `Proxy error: ${err.message}` });
  }
});

// ElevenLabs subscription check proxy
app.get('/api/elevenlabs/subscription', sameOriginOnly, async (req, res) => {
  const key = req.headers['xi-api-key'];
  if (!key) return res.status(400).json({ error: 'Missing xi-api-key header' });
  try {
    const up = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      headers: { 'xi-api-key': key }
    });
    const data = await up.json();
    res.status(up.status).json(data);
  } catch (err) {
    res.status(502).json({ error: `Proxy error: ${err.message}` });
  }
});

// Bind to loopback only — never expose the key-bearing proxy on the network.
app.listen(PORT, '127.0.0.1', () => {
  console.log(`[server] http://localhost:${PORT} (loopback only)`);
  if (!KEY) console.warn('[server] WARNING: ANTHROPIC_API_KEY not set in .env');
});
