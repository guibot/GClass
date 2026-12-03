// Servidor local sem dependências. Uso: node server.js  ->  http://localhost:4747
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const BACKUPS = path.join(DATA_DIR, 'backups');
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const DOCS = path.join(ROOT, 'documentos');
const THUMBS = path.join(ROOT, '.cache', 'thumbs');
const PORT = process.env.PORT || 4747;

for (const d of [PUBLIC, BACKUPS, DOCS, THUMBS]) fs.mkdirSync(d, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.pdf': 'application/pdf',
};
const mime = (f) => MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';

const DEFAULT_DATA = { notes: '', turmas: [], tarefas: [], horario: null };

// ---------- dados: escrita atómica + backups ----------
function readData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch (e) {
    if (e.code === 'ENOENT') return { ...DEFAULT_DATA };
    // ficheiro corrompido: guarda cópia e tenta o backup mais recente
    fs.copyFileSync(DATA_FILE, path.join(BACKUPS, `corrompido-${Date.now()}.json`));
    const last = fs.readdirSync(BACKUPS).filter(f => /^data-\d/.test(f)).sort().pop();
    return last ? JSON.parse(fs.readFileSync(path.join(BACKUPS, last), 'utf8')) : { ...DEFAULT_DATA };
  }
}
let lastBackup = 0;
function writeData(obj) {
  const json = JSON.stringify(obj, null, 2);
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, json);
  fs.renameSync(tmp, DATA_FILE);
  // backup com timestamp, no máximo 1 a cada 5 minutos; mantém os 100 mais recentes
  const now = Date.now();
  if (now - lastBackup > 5 * 60 * 1000) {
    lastBackup = now;
    const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
    fs.writeFileSync(path.join(BACKUPS, `data-${stamp}.json`), json);
    const all = fs.readdirSync(BACKUPS).filter(f => /^data-\d/.test(f)).sort();
    all.slice(0, Math.max(0, all.length - 100)).forEach(f => fs.unlinkSync(path.join(BACKUPS, f)));
  }
}

// ---------- documentos ----------
function safeDocPath(rel) {
  const full = path.resolve(DOCS, rel || '');
  if (full !== DOCS && !full.startsWith(DOCS + path.sep)) return null;
  return full;
}
function listDocs(dir = DOCS, base = '') {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name.startsWith('~$')) continue;
    const rel = path.posix.join(base, e.name);
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { out.push({ dir: true, path: rel, name: e.name, folder: base }); out = out.concat(listDocs(full, rel)); }
    else { const s = fs.statSync(full); out.push({ path: rel, name: e.name, folder: base, size: s.size, mtime: s.mtimeMs }); }
  }
  return out;
}
function thumbOfFull(full, seed, cb) {
  if (!full || !fs.existsSync(full)) return cb(null);
  const st = fs.statSync(full);
  const key = crypto.createHash('md5').update(seed + st.mtimeMs).digest('hex');
  const out = path.join(THUMBS, key + '.png');
  if (fs.existsSync(out)) return cb(out);
  // qlmanage (macOS Quick Look) gera miniaturas de PDF, Word, PowerPoint, Excel, imagens...
  const tmpDir = fs.mkdtempSync(path.join(THUMBS, 'tmp-'));
  execFile('qlmanage', ['-t', '-s', '480', '-o', tmpDir, full], { timeout: 20000 }, () => {
    const gen = path.join(tmpDir, path.basename(full) + '.png');
    if (fs.existsSync(gen)) fs.renameSync(gen, out);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    cb(fs.existsSync(out) ? out : null);
  });
}
function thumbFor(rel, cb) { const full = safeDocPath(rel); thumbOfFull(full, rel, cb); }

// ---------- anexos das turmas (data/anexos/<turmaId>/) ----------
const ANEXOS = path.join(DATA_DIR, 'anexos');
const okId = (s) => /^[a-z0-9]{1,32}$/i.test(s || '');
const safeName = (n) => (path.basename(String(n || 'ficheiro')).replace(/[\/:\0]/g, '_').slice(0, 180)) || 'ficheiro';
const slug = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ºª]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
const findDir = (id) => { try { return fs.readdirSync(ANEXOS).find(e => e === id || e.endsWith('_' + id)) || null; } catch { return null; } };
// pasta da turma = <nome>_<id>; renomeia se o nome da turma mudou
function ensureDir(id, nome, ano, create = true) {
  const y = /^\d{4}$/.test(ano) ? ano : String(new Date().getFullYear());
  const want = slug(nome) ? `${y}_${slug(nome)}_${id}` : `${y}_${id}`, cur = findDir(id);
  fs.mkdirSync(ANEXOS, { recursive: true });
  if (cur && cur !== want && !fs.existsSync(path.join(ANEXOS, want))) { fs.renameSync(path.join(ANEXOS, cur), path.join(ANEXOS, want)); return want; }
  if (cur) return cur;
  if (create) fs.mkdirSync(path.join(ANEXOS, want), { recursive: true });
  return want;
}
// subpasta <nome>_<id>; depois de criada mantém o nome, para os caminhos gravados não partirem
function childDir(parent, id, nome) {
  fs.mkdirSync(parent, { recursive: true });
  const cur = fs.readdirSync(parent).find(e => e === id || e.endsWith('_' + id));
  const name = cur || (slug(nome) ? `${slug(nome)}_${id}` : id);
  fs.mkdirSync(path.join(parent, name), { recursive: true });
  return name;
}
// não sobrepõe ficheiros com o mesmo nome: "x.pdf", "x (2).pdf"…
function freeName(dir, nome) {
  const ext = path.extname(nome), base = nome.slice(0, nome.length - ext.length);
  let n = nome; for (let i = 2; fs.existsSync(path.join(dir, n)); i++) n = `${base} (${i})${ext}`;
  return n;
}
function anexoPath(turma, f) {
  if (!okId(turma)) return null;
  const d = findDir(turma); if (!d) return null;
  const base = path.join(ANEXOS, d);
  const full = path.resolve(base, f || '');
  return f && full.startsWith(base + path.sep) ? full : null;
}

// ---------- helpers ----------
const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const readBody = (req, limit = 30e6) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', c => { n += c.length; if (n > limit) { reject(new Error('too big')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});
// com nome: PDF e imagens abrem no browser, o resto é descarregado com o nome original
const INLINE = ['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp'];
function serveFile(res, file, cache = false, nome = null) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: 'not found' });
    const headers = { 'Content-Type': mime(file), 'Content-Length': st.size, 'Cache-Control': cache ? 'max-age=3600' : 'no-store' };
    if (nome) {
      const modo = INLINE.includes(path.extname(file).toLowerCase()) ? 'inline' : 'attachment';
      const enc = encodeURIComponent(nome).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16));
      headers['Content-Disposition'] = `${modo}; filename*=UTF-8''${enc}`;
    }
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    const p = u.pathname;

    if (p === '/api/data' && req.method === 'GET') return send(res, 200, readData());
    if (p === '/api/data' && (req.method === 'PUT' || req.method === 'POST')) {
      const obj = JSON.parse((await readBody(req)).toString('utf8'));
      writeData(obj);
      return send(res, 200, { ok: true, savedAt: Date.now() });
    }
    if (p === '/api/docs') return send(res, 200, { root: DOCS, files: listDocs() });
    if (p === '/api/thumb') {
      return thumbFor(u.searchParams.get('path'), (f) => f ? serveFile(res, f, true) : send(res, 404, { error: 'sem miniatura' }));
    }
    if (p === '/api/doc') {
      const full = safeDocPath(u.searchParams.get('path'));
      return full ? serveFile(res, full, false, path.basename(full)) : send(res, 400, { error: 'caminho inválido' });
    }
    if (p === '/api/open' && req.method === 'POST') {
      const { path: rel, reveal } = JSON.parse((await readBody(req)).toString());
      const full = safeDocPath(rel);
      if (!full || !fs.existsSync(full)) return send(res, 404, { error: 'não existe' });
      execFile('open', reveal ? ['-R', full] : [full]);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/open-folder' && req.method === 'POST') {
      let rel = ''; try { rel = JSON.parse((await readBody(req)).toString() || '{}').path || ''; } catch {}
      const full = safeDocPath(rel);
      if (!full || !fs.existsSync(full)) return send(res, 404, { error: 'não existe' });
      execFile('open', [full]); return send(res, 200, { ok: true });
    }
    if (p === '/api/horario' && req.method === 'POST') {
      const ext = (u.searchParams.get('ext') || 'png').replace(/[^a-z0-9]/gi, '').toLowerCase();
      if (!['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return send(res, 400, { error: 'formato não suportado' });
      const body = await readBody(req);
      for (const f of fs.readdirSync(DATA_DIR)) if (f.startsWith('horario.')) fs.unlinkSync(path.join(DATA_DIR, f));
      const name = `horario.${ext}`;
      fs.writeFileSync(path.join(DATA_DIR, name), body);
      const data = readData(); data.horario = { file: name, updated: Date.now() }; writeData(data);
      return send(res, 200, data.horario);
    }
    if (p === '/api/horario' && req.method === 'GET') {
      const h = readData().horario;
      return h ? serveFile(res, path.join(DATA_DIR, h.file)) : send(res, 404, { error: 'sem horário' });
    }

    // anexos
    if (p === '/api/anexo' && req.method === 'PUT') {
      const turma = u.searchParams.get('turma'); if (!okId(turma)) return send(res, 400, { error: 'turma inválida' });
      const id = crypto.randomBytes(4).toString('hex'), nome = safeName(u.searchParams.get('name'));
      const dir = path.join(ANEXOS, ensureDir(turma, u.searchParams.get('nome'), u.searchParams.get('ano')));
      let ficheiro = `${id}-${nome}`, out = path.join(dir, ficheiro);
      // documentos de um aluno: <turma>/<aluno>/<trabalho>/ficheiro
      const q = (k) => u.searchParams.get(k);
      if (q('alunoId') || q('trabId')) {
        if (!okId(q('alunoId')) || !okId(q('trabId'))) return send(res, 400, { error: 'inválido' });
        const al = childDir(dir, q('alunoId'), q('aluno')), tr = childDir(path.join(dir, al), q('trabId'), q('trab'));
        const destino = path.join(dir, al, tr), livre = freeName(destino, nome);
        ficheiro = `${al}/${tr}/${livre}`; out = path.join(destino, livre);
      }
      await new Promise((ok, ko) => { const ws = fs.createWriteStream(out); req.pipe(ws); ws.on('finish', ok); ws.on('error', ko); req.on('error', ko); });
      return send(res, 200, { id, nome, ficheiro, size: fs.statSync(out).size, data: Date.now() });
    }
    if (p === '/api/anexo' && req.method === 'GET') {
      const full = anexoPath(u.searchParams.get('turma'), u.searchParams.get('f'));
      return full ? serveFile(res, full, false, path.basename(full).replace(/^[0-9a-f]{8}-/, '')) : send(res, 400, { error: 'inválido' });
    }
    if (p === '/api/anexo-thumb') {
      const full = anexoPath(u.searchParams.get('turma'), u.searchParams.get('f'));
      return thumbOfFull(full, 'anexo' + full, (f) => f ? serveFile(res, f, true) : send(res, 404, { error: 'sem miniatura' }));
    }
    if (p === '/api/anexo-open' && req.method === 'POST') {
      const { turma, f, reveal } = JSON.parse((await readBody(req)).toString());
      const full = anexoPath(turma, f);
      if (!full || !fs.existsSync(full)) return send(res, 404, { error: 'não existe' });
      execFile('open', reveal ? ['-R', full] : [full]); return send(res, 200, { ok: true });
    }
    if (p === '/api/anexo-rename' && req.method === 'POST') {
      const { turma, nome, ano } = JSON.parse((await readBody(req)).toString());
      if (!okId(turma)) return send(res, 400, { error: 'inválido' });
      if (findDir(turma)) ensureDir(turma, nome, ano, false);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/anexo' && req.method === 'DELETE') {
      const turma = u.searchParams.get('turma'), f = u.searchParams.get('f');
      if (!okId(turma)) return send(res, 400, { error: 'inválido' });
      if (f) { const full = anexoPath(turma, f); if (full && fs.existsSync(full)) fs.unlinkSync(full); }
      else { const d = findDir(turma); if (d) fs.rmSync(path.join(ANEXOS, d), { recursive: true, force: true }); }
      return send(res, 200, { ok: true });
    }

    // estáticos
    const rel = p === '/' ? 'index.html' : decodeURIComponent(p.slice(1));
    const full = path.resolve(PUBLIC, rel);
    if (!full.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: 'forbidden' });
    return serveFile(res, full);
  } catch (e) {
    console.error(e);
    send(res, 500, { error: String(e.message || e) });
  }
});

server.listen(PORT, '127.0.0.1', () => console.log(`Aulas a correr em http://localhost:${PORT}`));
