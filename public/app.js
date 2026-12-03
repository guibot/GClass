// ---------- estado + gravação ----------
let data = { notes: '', turmas: [], tarefas: [], minhas: [], horario: null };
let minhasFiltro = '', minhasEdit = null;
let route = { page: 'horario', id: null };
let docs = [], docQuery = '';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);

// só no próprio Mac é que o servidor pode abrir ficheiros (Finder); nos outros casos abre-se no browser
const NATIVO = ['localhost', '127.0.0.1'].includes(location.hostname) && navigator.platform.startsWith('Mac');
document.documentElement.classList.toggle('remoto', !NATIVO);
function abrirFicheiro(api, body, url) {
  if (NATIVO) fetch(api, { method: 'POST', body: JSON.stringify(body) });
  else window.open(url, '_blank');
}
const anexoUrl = (turma, f) => `/api/anexo?turma=${turma}&f=${encodeURIComponent(f)}`;

const status = $('#saveStatus');
let saveTimer = null, saving = false, dirty = false;
function save() {
  dirty = true; status.textContent = '● a guardar…'; status.className = 'save-status saving';
  clearTimeout(saveTimer); saveTimer = setTimeout(flush, 400);
}
async function flush() {
  if (saving) { saveTimer = setTimeout(flush, 200); return; }
  saving = true; dirty = false;
  try {
    const r = await fetch('/api/data', { method: 'PUT', body: JSON.stringify(data) });
    if (!r.ok) throw new Error();
    if (!dirty) { status.textContent = '● guardado'; status.className = 'save-status'; }
  } catch { status.textContent = '● erro ao guardar!'; status.className = 'save-status error'; }
  saving = false;
}
window.addEventListener('beforeunload', (e) => { if (dirty) { navigator.sendBeacon('/api/data', new Blob([JSON.stringify(data)])); } });
// sendBeacon usa POST; aceitar também no cliente não é preciso — flush imediato ao sair do separador:
document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) flush(); });

// ---------- navegação ----------
const go = (page, id = null) => { route = { page, id }; location.hash = id ? `${page}/${id}` : page; render(); };
window.addEventListener('hashchange', () => { const [p, i] = location.hash.slice(1).split('/'); if (p) { route = { page: p, id: i || null }; render(); } });

function renderSide() {
  const item = (page, ico, label, extra = '', id = null, cls = '') =>
    `<div class="tree-item ${cls} ${route.page === page && route.id === id ? 'active' : ''}" data-page="${page}" ${id ? `data-id="${id}"` : ''}>
      <span class="ico">${ico}</span><span>${esc(label)}</span>${extra}</div>`;
  const open = data.tarefas.filter(t => !t.feito).length;
  $('#side').innerHTML = `
    <h6>Geral</h6>
    ${item('horario', '▦', 'Horário')}
    ${item('tarefas', '☑', 'Tarefas', `<span class="count">${open}</span>`)}
    ${item('minhas', '★', 'Minhas tarefas', `<span class="count">${(data.minhas || []).filter(t => !t.feito).length}</span>`)}
    ${item('conteudos', '❏', 'Conteúdos', `<span class="count">${files().length}</span>`)}
    <h6>Turmas</h6>
    ${item('turmas', '◉', 'Todas as turmas', `<span class="count">${data.turmas.length}</span>`)}
    ${data.turmas.map(t => item('turma', '·', t.nome || 'Sem nome', '', t.id, 'child')).join('')}
    <div class="tree-item tree-add child" id="addTurma"><span>+ Nova turma</span></div>`;
  document.querySelectorAll('.tree-item[data-page]').forEach(el => el.onclick = () => go(el.dataset.page, el.dataset.id || null));
  $('#addTurma').onclick = newTurma;
}
function crumbs(parts) {
  $('#crumbs').innerHTML = parts.map((p, i) => i === parts.length - 1 ? `<b>${esc(p)}</b>` : `${esc(p)}<span class="sep">/</span>`).join('');
}
function render() {
  renderSide();
  if (route.page !== 'turma') { alunoSel = null; drawAval(); }
  const v = { horario: viewHorario, tarefas: viewTarefas, minhas: viewMinhas, conteudos: viewConteudos, turmas: viewTurmas, turma: viewTurma }[route.page] || viewHorario;
  v();
}
const title = (h, sub, actions = '') => `<div class="title-row"><div><h1>${esc(h)}</h1>${sub ? `<div class="muted">${sub}</div>` : ''}</div><div class="row">${actions}</div></div>`;

// ---------- horário ----------
function viewHorario() {
  crumbs(['Geral', 'Horário']);
  const has = data.horario;
  $('#view').innerHTML = title('Horário', has ? 'Clica na imagem para ampliar' : '', `<button class="btn" id="pick">${has ? 'Substituir imagem' : 'Carregar imagem'}</button>`) +
    (has ? `<img class="horario-img" id="himg" src="/api/horario?t=${has.updated}">`
         : `<div class="drop" id="drop">Arrasta uma imagem para aqui, cola (⌘V) ou usa o botão “Carregar imagem”</div>`) +
    `<input type="file" id="file" accept="image/*" hidden>`;
  $('#pick').onclick = () => $('#file').click();
  $('#file').onchange = (e) => e.target.files[0] && uploadHorario(e.target.files[0]);
  const img = $('#himg'); if (img) img.onclick = () => img.classList.toggle('full');
}
async function uploadHorario(file) {
  const ext = (file.name.split('.').pop() || 'png').toLowerCase();
  const r = await fetch(`/api/horario?ext=${ext === 'jpeg' ? 'jpg' : ext}`, { method: 'POST', body: file });
  if (!r.ok) return alert('Formato não suportado (usa png, jpg, gif, webp ou svg).');
  data.horario = await r.json(); render();
}
document.addEventListener('dragover', (e) => { if (route.page === 'horario') { e.preventDefault(); $('#drop')?.classList.add('over'); } });
document.addEventListener('dragleave', () => $('#drop')?.classList.remove('over'));
document.addEventListener('drop', (e) => { if (route.page === 'horario') { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) uploadHorario(f); } });
document.addEventListener('paste', (e) => { if (route.page !== 'horario') return; const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/')); if (f) uploadHorario(f); });

// ---------- turmas ----------
function newTurma() {
  const nome = prompt('Nome da turma (ex: 10ºA)'); if (!nome?.trim()) return;
  const t = { id: uid(), nome: nome.trim(), ano: '', disciplina: '', notas: '' };
  data.turmas.push(t); save(); go('turma', t.id);
}
function viewTurmas() {
  crumbs(['Turmas']);
  $('#view').innerHTML = title('Turmas', `${data.turmas.length} turma(s)`, `<button class="btn primary" id="nt">+ Nova turma</button>`) +
    (data.turmas.length ? `<div class="grid">${data.turmas.map(t => {
      const n = data.tarefas.filter(x => x.turmaId === t.id && !x.feito).length;
      return `<div class="card" data-id="${t.id}"><div class="card-info" style="border:0;padding:16px"><div style="font-size:18px;font-weight:600">${esc(t.nome)}</div>
        <div class="muted" style="margin:2px 0 10px">${esc([t.ano, t.disciplina].filter(Boolean).join(' · ') || '—')}</div>
        <span class="tag">${n} tarefa(s) por fazer</span></div></div>`; }).join('')}</div>`
      : `<div class="empty">Ainda não tens turmas. Cria a primeira com “+ Nova turma”.</div>`);
  $('#nt').onclick = newTurma;
  document.querySelectorAll('.card[data-id]').forEach(c => c.onclick = () => go('turma', c.dataset.id));
}
function viewTurma() {
  const t = data.turmas.find(x => x.id === route.id); if (!t) return go('turmas');
  crumbs(['Turmas', t.nome]);
  t.alunos ||= [];
  const tasks = data.tarefas.filter(x => x.turmaId === t.id);
  $('#view').innerHTML = title(t.nome, '', `<button class="btn danger" id="del">Apagar turma</button>`) + `
    <div class="row"><div style="flex:1"><label class="lbl" style="margin-top:0">Nome</label><input class="field" id="f-nome" value="${esc(t.nome)}"></div>
    <div style="flex:1"><label class="lbl" style="margin-top:0">Ano / curso</label><input class="field" id="f-ano" value="${esc(t.ano)}"></div>
    <div style="flex:1"><label class="lbl" style="margin-top:0">Disciplina</label><input class="field" id="f-disc" value="${esc(t.disciplina)}"></div></div>
    <label class="lbl">Notas da turma</label><textarea class="field" id="f-notas" placeholder="Observações, planeamento…">${esc(t.notas)}</textarea>
    <label class="lbl">Trabalhos pedidos <span class="mono">(${(t.trabalhos ||= []).length})</span></label>
    ${t.trabalhos.map(w => `<div class="row trab-row" data-w="${w.id}"><input class="field" data-tit value="${esc(w.titulo)}" placeholder="Título"><span class="muted mono trab-lbl">entrega</span><input class="field" type="date" data-dat value="${esc(w.data)}" style="width:160px;flex:none" title="Data de entrega"><button class="x" title="Apagar trabalho">×</button></div>`).join('')}
    <div class="row"><input class="field" id="tr-novo" placeholder="Título do novo trabalho…"><input class="field" type="date" id="tr-data" style="width:160px;flex:none" title="Data de entrega"><button class="btn primary" id="tr-add">Adicionar trabalho</button></div>
    <label class="lbl">Alunos <span class="mono">(${t.alunos.length})</span></label>
    ${alunosTable(t)}
    <div class="row" style="margin-top:10px"><input class="field" id="na-nome" placeholder="Nome do aluno… (ou cola uma lista, um nome por linha)"><button class="btn primary" id="na-add">Adicionar aluno</button></div>
    <label class="lbl">Anexos</label><div id="anexos"></div>
    <label class="lbl">Planeamento de aulas</label><div id="plan"></div>
    <label class="lbl">Tarefas desta turma</label>
    <div id="tl">${tasks.length ? tasks.map(taskHtml).join('') : '<div class="muted">Sem tarefas.</div>'}</div>
    <div class="row" style="margin-top:10px"><input class="field" id="nt-text" placeholder="Nova tarefa…"><input class="field" type="date" id="nt-date" style="width:160px"><button class="btn primary" id="nt-add">Adicionar</button></div>`;
  const bind = (id, k, rerender) => $(id).oninput = (e) => { t[k] = e.target.value; save(); if (rerender) renderSide(); };
  bind('#f-nome', 'nome', true); $('#f-nome').onchange = () => fetch('/api/anexo-rename', { method: 'POST', body: JSON.stringify({ turma: t.id, nome: t.nome, ano: anoTurma(t) }) }); bind('#f-ano', 'ano'); bind('#f-disc', 'disciplina'); bind('#f-notas', 'notas');
  $('#del').onclick = () => { if (confirm(`Apagar a turma “${t.nome}”, as suas tarefas e a pasta com os anexos e documentos dos alunos?`)) { fetch(`/api/anexo?turma=${t.id}`, { method: 'DELETE' }); data.turmas = data.turmas.filter(x => x !== t); data.tarefas = data.tarefas.filter(x => x.turmaId !== t.id); data.minhas.forEach(m => { if (m.turmaId === t.id) m.turmaId = null; }); save(); go('turmas'); } };
  drawPlan(t); drawAnexos(t);
  bindTasks(); $('#nt-add').onclick = () => addTask($('#nt-text').value, t.id, $('#nt-date').value);
  $('#nt-text').onkeydown = (e) => { if (e.key === 'Enter') $('#nt-add').click(); };
  // trabalhos pedidos à turma
  const addTrab = () => { const titulo = $('#tr-novo').value.trim(); if (!titulo) return; t.trabalhos.push({ id: uid(), titulo, data: $('#tr-data').value }); save(); viewTurma(); $('#tr-novo').focus(); };
  $('#tr-add').onclick = addTrab;
  $('#tr-novo').onkeydown = (e) => { if (e.key === 'Enter') addTrab(); };
  document.querySelectorAll('.trab-row').forEach(row => {
    const w = t.trabalhos.find(x => x.id === row.dataset.w);
    row.querySelector('[data-dat]').oninput = (e) => { w.data = e.target.value; save(); viewDatas(t, w); };
    row.querySelector('[data-tit]').oninput = (e) => {
      w.titulo = e.target.value; save();
      document.querySelectorAll(`[data-wt="${w.id}"]`).forEach(el => { el.textContent = w.titulo; el.title = w.titulo; });
    };
    row.querySelector('.x').onclick = () => {
      if (!confirm(`Apagar o trabalho “${w.titulo}”? As avaliações dele em todos os alunos também são apagadas.`)) return;
      t.trabalhos = t.trabalhos.filter(x => x !== w); t.alunos.forEach(a => delete a.avaliacao?.trabalhos?.[w.id]); save(); viewTurma();
    };
  });
  // alunos
  const addAlunos = (raw) => {
    const nomes = String(raw).split(/\r?\n/).map(s => s.trim()).filter(Boolean); if (!nomes.length) return;
    nomes.forEach(nome => t.alunos.push({ id: uid(), nome, feito: {} }));
    save(); viewTurma(); $('#na-nome')?.focus();
  };
  $('#na-add').onclick = () => addAlunos($('#na-nome').value);
  $('#na-nome').onkeydown = (e) => { if (e.key === 'Enter') addAlunos($('#na-nome').value); };
  $('#na-nome').onpaste = (e) => { const txt = e.clipboardData.getData('text'); if (/\r?\n/.test(txt.trim())) { e.preventDefault(); addAlunos(txt); } };
  document.querySelectorAll('.alunos-table tr[data-a]').forEach(tr => {
    const a = t.alunos.find(x => x.id === tr.dataset.a); if (!a) return;
    const sel = () => { if (alunoSel !== a.id) { alunoSel = a.id; drawAval(); } };
    tr.addEventListener('click', (e) => { if (!e.target.closest('.x')) sel(); });
    tr.addEventListener('focusin', (e) => { if (!e.target.closest('.x')) sel(); });
    tr.querySelector('.a-nome').oninput = (e) => { a.nome = e.target.value; save(); const h = $('#av-nome'); if (h && alunoSel === a.id) h.textContent = a.nome; };
    tr.querySelector('.x').onclick = () => { if (confirm(`Remover “${a.nome}”?`)) { t.alunos = t.alunos.filter(x => x !== a); save(); viewTurma(); } };
  });
  drawAval();
}

// ---------- avaliação do aluno (painel da direita) ----------
let alunoSel = null;
const ENTREGAS = ['Não entregue', 'Em desenvolvimento', 'Entregue'];
const estadoIdx = (a, w) => Math.max(0, ENTREGAS.indexOf(a.avaliacao?.trabalhos?.[w.id]?.estado));
const marca = (i) => `<span class="marca m-${i}" title="${ENTREGAS[i]}">${['✗', '…', '✓'][i]}</span>`;
function drawAval() {
  const side = document.querySelector('aside.notes');
  let box = $('#aval');
  if (!box) { box = document.createElement('div'); box.id = 'aval'; side.appendChild(box); }
  const t = route.page === 'turma' ? data.turmas.find(x => x.id === route.id) : null;
  const a = t?.alunos?.find(x => x.id === alunoSel);
  document.querySelectorAll('.alunos-table tr[data-a]').forEach(tr => tr.classList.toggle('sel', !!a && tr.dataset.a === a.id));
  side.classList.toggle('avaliar', !!a);
  if (!a) { alunoSel = null; box.innerHTML = ''; return; }
  t.trabalhos ||= [];
  const av = a.avaliacao ||= { notas: '', trabalhos: {} };
  const ent = (id) => av.trabalhos[id] || { estado: ENTREGAS[0], notas: '' };
  box.innerHTML = `<div class="panel-head"><span>Avaliação</span><button class="btn small" id="av-close">Fechar</button></div>
    <div class="av-body">
      <div class="av-nome" id="av-nome">${esc(a.nome)}</div><div class="muted mono">${esc(t.nome)}</div>
      <label class="lbl">Notas sobre o aluno</label><textarea class="field" id="av-notas" style="min-height:90px" placeholder="Observações gerais…">${esc(av.notas)}</textarea>
      <label class="lbl">Trabalhos</label>
      ${t.trabalhos.map(w => { const e = ent(w.id), i = estadoIdx(a, w); return `<div class="av-trab est-${i}" data-w="${w.id}">
        <div class="av-titulo" data-wt="${w.id}">${esc(w.titulo)}</div>
        <div class="mono av-data ${atrasado(a, w) ? 'late' : ''}" data-wd="${w.id}">${textoData(a, w)}</div>
        <select class="field" data-k="estado">${ENTREGAS.map((o, n) => `<option ${n === i ? 'selected' : ''}>${o}</option>`).join('')}</select>
        <textarea class="field" data-k="notas" placeholder="Notas…">${esc(e.notas)}</textarea>
        <div class="av-docs">${docsHtml(e.docs)}</div>
        <div class="av-drop">Arrasta documentos ou <a href="#" data-pick>escolhe</a><input type="file" multiple hidden></div></div>`; }).join('') || '<div class="muted">Ainda não há trabalhos. Adiciona-os na turma, em “Trabalhos pedidos”.</div>'}
    </div>`;
  $('#av-close').onclick = () => { alunoSel = null; drawAval(); };
  $('#av-notas').oninput = (ev) => { av.notas = ev.target.value; save(); };
  box.querySelectorAll('.av-trab').forEach(el => {
    const w = t.trabalhos.find(x => x.id === el.dataset.w);
    bindDocs(el, t, a, w, ent);
    el.querySelectorAll('[data-k]').forEach(f => f.addEventListener('input', () => {
      const e = av.trabalhos[w.id] ||= ent(w.id); e[f.dataset.k] = f.value; save();
      if (f.dataset.k !== 'estado') return;
      viewDatas(t, w);
      const i = ENTREGAS.indexOf(f.value); el.className = `av-trab est-${i}`;
      const td = document.querySelector(`.alunos-table tr[data-a="${a.id}"] td[data-w="${w.id}"]`); if (td) td.innerHTML = marca(i);
    }));
  });
}
const atrasado = (a, w) => !!w.data && w.data < hoje() && estadoIdx(a, w) !== 2;
const textoData = (a, w) => w.data ? `Entrega: ${fmtD(w.data)}${atrasado(a, w) ? ' · em atraso' : ''}` : 'Sem data de entrega';
// atualiza a data na tabela e no painel sem redesenhar a página
function viewDatas(t, w) {
  document.querySelectorAll(`[data-wh="${w.id}"]`).forEach(el => el.textContent = w.data ? fmtD(w.data) : '');
  const a = t.alunos.find(x => x.id === alunoSel);
  if (a) document.querySelectorAll(`[data-wd="${w.id}"]`).forEach(el => { el.textContent = textoData(a, w); el.classList.toggle('late', atrasado(a, w)); });
}
// ---------- documentos entregues por aluno e trabalho ----------
const docsHtml = (docs) => (docs || []).map(d => `<div class="av-doc" data-f="${esc(d.ficheiro)}"><a href="#" data-abrir title="Abrir ${esc(d.nome)}">${esc(d.nome)}</a>
  <a href="#" data-reveal class="muted">mostrar</a><button class="x" title="Remover documento">×</button></div>`).join('');
function bindDocs(el, t, a, w, ent) {
  const box = el.querySelector('.av-docs'), input = el.querySelector('input[type=file]');
  const entrada = () => a.avaliacao.trabalhos[w.id] ||= ent(w.id);
  const enviar = async (list) => {
    for (const f of list) {
      const q = new URLSearchParams({ turma: t.id, nome: t.nome, ano: anoTurma(t), alunoId: a.id, aluno: a.nome, trabId: w.id, trab: w.titulo, name: f.name });
      const r = await fetch(`/api/anexo?${q}`, { method: 'PUT', body: f }).catch(() => null);
      if (!r?.ok) { alert(`Falhou o envio de ${f.name}`); continue; }
      const info = await r.json(), e = entrada();
      (e.docs ||= []).push({ nome: info.ficheiro.split('/').pop(), ficheiro: info.ficheiro, size: info.size, data: info.data });
      save(); box.innerHTML = docsHtml(e.docs);
    }
  };
  el.querySelector('[data-pick]').onclick = (ev) => { ev.preventDefault(); input.click(); };
  input.onchange = async () => { await enviar([...input.files]); input.value = ''; };
  el.ondragover = (ev) => { ev.preventDefault(); el.classList.add('over'); };
  el.ondragleave = (ev) => { if (!el.contains(ev.relatedTarget)) el.classList.remove('over'); };
  el.ondrop = (ev) => { if (!ev.dataTransfer.files.length) return; ev.preventDefault(); el.classList.remove('over'); enviar([...ev.dataTransfer.files]); };
  box.onclick = async (ev) => {
    const row = ev.target.closest('.av-doc'); if (!row) return;
    ev.preventDefault();
    const f = row.dataset.f;
    if (ev.target.classList.contains('x')) {
      if (!confirm(`Remover “${f.split('/').pop()}”? O ficheiro é apagado da pasta do aluno.`)) return;
      await fetch(`/api/anexo?turma=${t.id}&f=${encodeURIComponent(f)}`, { method: 'DELETE' });
      const e = entrada(); e.docs = (e.docs || []).filter(d => d.ficheiro !== f); save(); box.innerHTML = docsHtml(e.docs); return;
    }
    if (ev.target.tagName === 'A') abrirFicheiro('/api/anexo-open', { turma: t.id, f, reveal: ev.target.hasAttribute('data-reveal') }, anexoUrl(t.id, f));
  };
}
function alunosTable(t) {
  if (!t.alunos.length) return '<div class="empty" style="padding:20px">Sem alunos. Adiciona abaixo ou cola uma lista de nomes.</div>';
  const ws = t.trabalhos || [];
  return `<div class="alunos-wrap"><table class="alunos-table"><thead><tr><th class="n">Nome</th>${ws.map(w => `<th data-wt="${w.id}" title="${esc(w.titulo)}"><span data-wt="${w.id}">${esc(w.titulo)}</span><small data-wh="${w.id}">${w.data ? fmtD(w.data) : ''}</small></th>`).join('')}<th></th></tr></thead><tbody>
    ${t.alunos.map(a => `<tr data-a="${a.id}"><td class="n"><input class="a-nome" value="${esc(a.nome)}"></td>${ws.map(w => `<td data-w="${w.id}">${marca(estadoIdx(a, w))}</td>`).join('')}<td><button class="x" title="Remover aluno">×</button></td></tr>`).join('')}
  </tbody></table></div>`;
}

// ---------- planeamento da turma ----------
const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const diaDe = (iso) => iso ? DIAS[new Date(iso + 'T12:00:00').getDay()] : '';
const fmtD = (iso) => iso ? iso.split('-').reverse().join('/') : '—';
const nh = (n) => (Math.round(n * 10) / 10).toString().replace('.', ',');
function planStats(pl) {
  const ss = [...pl.sessoes].sort((a, b) => (a.data || '9').localeCompare(b.data || '9'));
  const cont = (x) => x.estado === 'Cancelada' ? 0 : (Number(x.horas) || 0);
  const soma = (f) => ss.filter(f).reduce((a, x) => a + (Number(x.horas) || 0), 0);
  const dadas = soma(x => x.estado === 'Dada'), previstas = soma(x => x.estado === 'Prevista'), canceladas = soma(x => x.estado === 'Cancelada');
  const total = Number(pl.totalHoras) || 0, h = hoje();
  const ateHoje = ss.filter(x => x.data && x.data < h).reduce((a, x) => a + cont(x), 0);
  let cum = 0, fim = null; for (const x of ss) { cum += cont(x); if (cum >= total && total > 0) { fim = x.data; break; } }
  return { dadas, previstas, canceladas, total, falta: Math.max(0, total - dadas), pct: total ? Math.min(100, dadas / total * 100) : 0, ateHoje, dif: dadas - ateHoje, fim, cobre: cum, prox: ss.find(x => x.estado === 'Prevista' && x.data >= h) };
}
function drawPlan(t) {
  const box = $('#plan'); if (!box) return;
  if (!t.planeamento) { box.innerHTML = `<div class="empty" style="padding:20px">Sem planeamento. <button class="btn small" id="pl-new">Criar planeamento</button></div>`; $('#pl-new').onclick = () => { t.planeamento = { totalHoras: 50, sessoes: [] }; save(); drawPlan(t); }; return; }
  const pl = t.planeamento;
  const ss = [...pl.sessoes].sort((a, b) => (a.data || '9').localeCompare(b.data || '9'));
  box.innerHTML = `<div class="plan-sum" id="pl-sum"></div>
    <div class="plan-table"><div class="plan-row plan-h"><span>Nº</span><span>Data</span><span>Dia</span><span>Horas</span><span>Estado</span><span>Conteúdo / tema da aula</span><span>Notas</span><span></span></div>
    ${ss.map((x, i) => `<div class="plan-row est-${x.estado}" data-id="${x.id || (x.id = uid())}"><span class="mono muted">${i + 1}</span>
      <input class="field" type="date" data-k="data" value="${esc(x.data)}"><span class="mono dia">${diaDe(x.data)}</span>
      <input class="field" type="number" step="0.5" min="0" data-k="horas" value="${esc(x.horas)}">
      <select class="field" data-k="estado">${['Prevista', 'Dada', 'Cancelada'].map(e => `<option ${e === x.estado ? 'selected' : ''}>${e}</option>`).join('')}</select>
      <input class="field" data-k="conteudo" placeholder="Tema…" value="${esc(x.conteudo)}"><input class="field" data-k="notas" value="${esc(x.notas)}">
      <span class="plan-act">${x.estado === 'Cancelada' ? (pl.sessoes.some(z => z.id === x.reposta) ? '<span class="mono muted" title="Já existe uma aula de reposição">✓ reposta</span>' : '<button class="btn small" data-act="repor" title="Criar nova aula para repor esta">+ repor</button>') : ''}<button class="x" title="Apagar sessão">×</button></span></div>`).join('')}</div>
    <div class="row" style="margin-top:10px"><button class="btn small" id="pl-add">+ Sessão</button>
      <span class="muted mono" style="margin-left:auto">Total da disciplina (h): <input class="field" id="pl-total" type="number" style="width:80px;display:inline-block;padding:3px 8px" value="${esc(pl.totalHoras)}"></span></div>`;
  const sum = () => {
    const st = planStats(pl);
    const dif = st.dif === 0 ? 'em dia' : st.dif > 0 ? `+${nh(st.dif)} h adiantado` : `${nh(st.dif)} h atrasado`;
    $('#pl-sum').innerHTML = `<div class="bar"><i style="width:${st.pct}%"></i></div>
      <div class="stats"><div><b>${nh(st.dadas)}</b> / ${nh(st.total)} h<small>dadas · ${Math.round(st.pct)}%</small></div>
      <div><b>${nh(st.falta)} h</b><small>em falta</small></div><div><b>${nh(st.previstas)} h</b><small>previstas por dar</small></div>
      <div><b>${nh(st.canceladas)} h</b><small>canceladas / feriados</small></div>
      <div><b>${st.fim ? fmtD(st.fim) : '—'}</b><small>${st.fim ? 'conclusão prevista' : `calendário só cobre ${nh(st.cobre)} h`}</small></div>
      <div><b>${dif}</b><small>face ao plano até hoje</small></div></div>
      ${st.prox ? `<div class="muted mono" style="margin:8px 0">Próxima aula: ${diaDe(st.prox.data)}, ${fmtD(st.prox.data)} · ${nh(st.prox.horas)} h${st.prox.conteudo ? ' · ' + esc(st.prox.conteudo) : ''}</div>` : ''}`;
  };
  sum();
  box.querySelectorAll('.plan-row[data-id]').forEach(row => {
    const x = pl.sessoes.find(z => z.id === row.dataset.id);
    row.querySelectorAll('[data-k]').forEach(f => f.addEventListener('input', () => {
      x[f.dataset.k] = f.dataset.k === 'horas' ? (f.value === '' ? 0 : Number(f.value)) : f.value; save();
      if (f.dataset.k === 'estado') row.className = `plan-row est-${x.estado}`;
      if (f.dataset.k === 'data') row.querySelector('.dia').textContent = diaDe(x.data);
      sum();
    }));
    row.querySelector('[data-act=repor]')?.addEventListener('click', () => {
      const last = pl.sessoes.reduce((m, z) => z.data > m ? z.data : m, x.data), wd = new Date(x.data + 'T12:00:00').getDay();
      const d = new Date(last + 'T12:00:00'); do { d.setDate(d.getDate() + 1); } while (d.getDay() !== wd);
      const nova = { id: uid(), data: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, horas: x.horas, estado: 'Prevista', conteudo: x.conteudo || '', notas: `Reposição da aula de ${fmtD(x.data)}` };
      x.reposta = nova.id; pl.sessoes.push(nova); save(); drawPlan(t);
    });
    row.querySelector('.x').onclick = () => { if (confirm('Apagar esta sessão?')) { pl.sessoes = pl.sessoes.filter(z => z !== x); save(); drawPlan(t); } };
  });
  $('#pl-total').oninput = (e) => { pl.totalHoras = Number(e.target.value) || 0; save(); sum(); };
  $('#pl-add').onclick = () => {
    const last = [...pl.sessoes].sort((a, b) => a.data.localeCompare(b.data)).pop();
    const d = last ? new Date(last.data + 'T12:00:00') : new Date(); if (last) d.setDate(d.getDate() + 7);
    pl.sessoes.push({ id: uid(), data: d.toISOString().slice(0, 10), horas: last ? last.horas : 2, estado: 'Prevista', conteudo: '', notas: '' }); save(); drawPlan(t);
  };
}


// ---------- anexos da turma (enunciados, etc.) ----------
// ano da pasta: ano da 1.ª aula do planeamento (ou o ano atual)
const anoTurma = (t) => (t.planeamento?.sessoes || []).map(x => x.data).filter(Boolean).sort()[0]?.slice(0, 4) || String(new Date().getFullYear());
function drawAnexos(t) {
  const box = $('#anexos'); if (!box) return;
  t.anexos = t.anexos || [];
  box.innerHTML = `<div class="drop anexo-drop" id="a-drop" style="padding:18px">Arrasta ficheiros para aqui ou <a href="#" id="a-pick">escolhe no computador</a> <span class="muted mono">· guardados em data/anexos/</span></div>
    <input type="file" id="a-file" multiple hidden>
    ${t.anexos.length ? `<div class="grid" style="margin-top:14px">${t.anexos.map(a => `<div class="card" data-f="${esc(a.ficheiro)}" title="${esc(a.nome)}">
      <div class="thumb"><span class="ext">${esc(a.nome.split('.').pop())}</span><img loading="lazy" src="/api/anexo-thumb?turma=${t.id}&f=${encodeURIComponent(a.ficheiro)}" onerror="this.remove()"></div>
      <div class="card-info"><div class="card-name">${esc(a.nome)}</div><div class="card-meta"><span>${fmtSize(a.size)}</span><span><a href="#" data-reveal>mostrar</a> <a href="#" data-del title="Remover">×</a></span></div></div></div>`).join('')}</div>` : ''}`;
  const send = async (list) => {
    for (const f of list) {
      const r = await fetch(`/api/anexo?turma=${t.id}&name=${encodeURIComponent(f.name)}&nome=${encodeURIComponent(t.nome)}&ano=${anoTurma(t)}`, { method: 'PUT', body: f });
      if (r.ok) t.anexos.push(await r.json()); else alert(`Falhou o envio de ${f.name}`);
    }
    save(); drawAnexos(t);
  };
  $('#a-pick').onclick = (e) => { e.preventDefault(); $('#a-file').click(); };
  $('#a-file').onchange = (e) => send([...e.target.files]);
  const dz = $('#a-drop');
  dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
  dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); send([...e.dataTransfer.files]); };
  box.querySelectorAll('.card[data-f]').forEach(c => c.onclick = async (e) => {
    e.preventDefault();
    const f = c.dataset.f, a = t.anexos.find(x => x.ficheiro === f);
    if (e.target.hasAttribute('data-del')) {
      if (!confirm(`Remover o anexo “${a.nome}”? O ficheiro é apagado da pasta data/anexos.`)) return;
      await fetch(`/api/anexo?turma=${t.id}&f=${encodeURIComponent(f)}`, { method: 'DELETE' });
      t.anexos = t.anexos.filter(x => x !== a); save(); drawAnexos(t); return;
    }
    abrirFicheiro('/api/anexo-open', { turma: t.id, f, reveal: e.target.hasAttribute('data-reveal') }, anexoUrl(t.id, f));
  });
}

// ---------- tarefas ----------
function taskHtml(x) {
  const t = data.turmas.find(t => t.id === x.turmaId);
  const late = x.data && !x.feito && x.data < new Date().toISOString().slice(0, 10);
  return `<div class="task ${x.feito ? 'done' : ''}" data-id="${x.id}"><input type="checkbox" ${x.feito ? 'checked' : ''}>
    <span class="t-text">${esc(x.texto)}</span>${t && route.page !== 'turma' ? `<span class="tag">${esc(t.nome)}</span>` : ''}
    ${x.data ? `<span class="tag ${late ? 'late' : ''}">${esc(x.data)}</span>` : ''}<button class="x" title="Apagar">×</button></div>`;
}
function bindTasks() {
  document.querySelectorAll('.task').forEach(el => {
    const x = data.tarefas.find(t => t.id === el.dataset.id);
    el.querySelector('input').onchange = (e) => { x.feito = e.target.checked; save(); render(); };
    el.querySelector('.x').onclick = () => { data.tarefas = data.tarefas.filter(t => t !== x); save(); render(); };
  });
}
function addTask(texto, turmaId, date) {
  if (!texto.trim()) return;
  data.tarefas.push({ id: uid(), texto: texto.trim(), turmaId: turmaId || null, data: date || '', feito: false });
  save(); render();
}
function viewTarefas() {
  crumbs(['Geral', 'Tarefas']);
  const sorted = [...data.tarefas].sort((a, b) => a.feito - b.feito || (a.data || '9').localeCompare(b.data || '9'));
  $('#view').innerHTML = title('Tarefas', `${data.tarefas.filter(t => !t.feito).length} por fazer`) +
    `<div class="row" style="margin-bottom:20px"><input class="field" id="nt-text" placeholder="Nova tarefa…">
      <select class="field" id="nt-turma" style="width:170px"><option value="">Sem turma</option>${data.turmas.map(t => `<option value="${t.id}">${esc(t.nome)}</option>`).join('')}</select>
      <input class="field" type="date" id="nt-date" style="width:160px"><button class="btn primary" id="nt-add">Adicionar</button></div>` +
    (sorted.length ? sorted.map(taskHtml).join('') : '<div class="empty">Sem tarefas.</div>');
  bindTasks();
  $('#nt-add').onclick = () => addTask($('#nt-text').value, $('#nt-turma').value, $('#nt-date').value);
  $('#nt-text').onkeydown = (e) => { if (e.key === 'Enter') $('#nt-add').click(); };
}


// ---------- minhas tarefas (para mim) ----------
const hoje = () => new Date().toISOString().slice(0, 10);
function minhaHtml(x) {
  const t = data.turmas.find(t => t.id === x.turmaId);
  const late = x.data && !x.feito && x.data < hoje();
  if (minhasEdit === x.id) return `<div class="task edit" data-id="${x.id}" style="flex-direction:column;align-items:stretch">
    <input class="field" data-k="texto" value="${esc(x.texto)}">
    <div class="row" style="margin-top:8px">
      <select class="field" data-k="turmaId"><option value="">Sem turma</option>${data.turmas.map(t => `<option value="${t.id}" ${t.id === x.turmaId ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select>
      <input class="field" type="date" data-k="data" value="${esc(x.data)}">
      <input class="field" list="cats" data-k="categoria" placeholder="Categoria / disciplina" value="${esc(x.categoria)}"></div>
    <textarea class="field" data-k="detalhes" style="margin-top:8px;min-height:120px;font-family:var(--mono)" placeholder="Detalhes…">${esc(x.detalhes)}</textarea>
    <div class="row" style="margin-top:8px;justify-content:flex-end"><button class="btn small" data-act="close">Fechar</button></div></div>`;
  return `<div class="task ${x.feito ? 'done' : ''}" data-id="${x.id}" style="align-items:flex-start"><input type="checkbox" ${x.feito ? 'checked' : ''} style="margin-top:3px">
    <div class="t-text" data-act="edit" style="cursor:pointer"><div>${esc(x.texto)}</div>${x.detalhes ? `<div class="detalhes">${esc(x.detalhes)}</div>` : ''}</div>
    <div class="row" style="flex-wrap:wrap;justify-content:flex-end">${x.categoria ? `<span class="tag cat">${esc(x.categoria)}</span>` : ''}${t ? `<span class="tag">${esc(t.nome)}</span>` : ''}${x.data ? `<span class="tag ${late ? 'late' : ''}">${esc(x.data)}</span>` : ''}</div>
    <button class="x" title="Apagar">×</button></div>`;
}
function viewMinhas() {
  crumbs(['Geral', 'Minhas tarefas']);
  const cats = [...new Set(data.minhas.map(x => x.categoria).filter(Boolean))].sort();
  if (minhasFiltro && !cats.includes(minhasFiltro)) minhasFiltro = '';
  const list = data.minhas.filter(x => !minhasFiltro || x.categoria === minhasFiltro)
    .map((x, i) => [x, i]).sort((a, b) => (a[0].data || '9').localeCompare(b[0].data || '9') || a[1] - b[1]).map(a => a[0]);
  $('#view').innerHTML = title('Minhas tarefas', `${data.minhas.filter(t => !t.feito).length} por fazer · só para mim`) +
    `<datalist id="cats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="row" style="margin-bottom:14px;flex-wrap:wrap"><input class="field" id="m-text" placeholder="Nova tarefa…" style="flex:1 1 100%">
      <select class="field" id="m-turma" style="width:150px"><option value="">Sem turma</option>${data.turmas.map(t => `<option value="${t.id}">${esc(t.nome)}</option>`).join('')}</select>
      <input class="field" type="date" id="m-date" style="width:150px">
      <input class="field" list="cats" id="m-cat" placeholder="Categoria / disciplina" style="width:190px" value="${esc(minhasFiltro)}">
      <button class="btn primary" id="m-add">Adicionar</button></div>
    <div class="chips"><span class="chip ${!minhasFiltro ? 'on' : ''}" data-c="">Todas</span>${cats.map(c => `<span class="chip ${minhasFiltro === c ? 'on' : ''}" data-c="${esc(c)}">${esc(c)} <i>${data.minhas.filter(x => x.categoria === c && !x.feito).length}</i></span>`).join('')}</div>` +
    (list.length ? list.map(minhaHtml).join('') : '<div class="empty">Sem tarefas.</div>');
  document.querySelectorAll('.chip').forEach(c => c.onclick = () => { minhasFiltro = c.dataset.c; viewMinhas(); });
  const add = () => { const tx = $('#m-text').value.trim(); if (!tx) return;
    data.minhas.push({ id: uid(), texto: tx, turmaId: $('#m-turma').value || null, data: $('#m-date').value, categoria: $('#m-cat').value.trim(), detalhes: '', feito: false }); save(); renderSide(); viewMinhas(); };
  $('#m-add').onclick = add; $('#m-text').onkeydown = (e) => { if (e.key === 'Enter') add(); };
  document.querySelectorAll('.task[data-id]').forEach(el => {
    const x = data.minhas.find(t => t.id === el.dataset.id); if (!x) return;
    el.querySelector('input[type=checkbox]')?.addEventListener('change', (e) => { x.feito = e.target.checked; save(); renderSide(); viewMinhas(); });
    el.querySelector('.x')?.addEventListener('click', () => { if (confirm('Apagar esta tarefa?')) { data.minhas = data.minhas.filter(t => t !== x); save(); renderSide(); viewMinhas(); } });
    el.querySelector('[data-act=edit]')?.addEventListener('click', () => { minhasEdit = x.id; viewMinhas(); });
    el.querySelector('[data-act=close]')?.addEventListener('click', () => { minhasEdit = null; renderSide(); viewMinhas(); });
    el.querySelectorAll('[data-k]').forEach(f => f.addEventListener('input', () => { x[f.dataset.k] = f.value || (f.dataset.k === 'turmaId' ? null : ''); save(); }));
  });
}

// ---------- conteúdos (visualizador da pasta documentos/) ----------
let docDir = '';
async function loadDocs() { try { docs = (await (await fetch('/api/docs')).json()).files; } catch { docs = []; } }
const files = () => docs.filter(d => !d.dir);
const fmtSize = (b) => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
async function viewConteudos() {
  docDir = route.id ? decodeURIComponent(route.id) : '';
  await loadDocs(); renderSide();
  if (docDir && !docs.some(d => d.dir && d.path === docDir)) { docDir = ''; }
  const parts = docDir ? docDir.split('/') : [];
  crumbs(['Geral', 'Conteúdos', ...parts]);
  $('#view').innerHTML = title('Conteúdos', `Pasta <code>documentos/${esc(docDir)}</code> · clica num ficheiro para o ${NATIVO ? 'abrir na app original' : 'abrir ou descarregar'}`,
    `<input class="field" id="q" placeholder="Pesquisar em tudo…" style="width:200px" value="${esc(docQuery)}"><button class="btn" id="of">Abrir no Finder</button><button class="btn" id="rf">↻</button>`) +
    `<div class="pathbar" id="pathbar"></div><div id="docs"></div>`;
  const nav = (p) => go('conteudos', p ? encodeURIComponent(p) : null);
  $('#pathbar').innerHTML = ['documentos', ...parts].map((n, i) => `<a data-p="${esc(parts.slice(0, i).join('/'))}">${esc(n)}</a>`).join('<span class="sep">/</span>');
  document.querySelectorAll('#pathbar a').forEach(a => a.onclick = () => nav(a.dataset.p));
  $('#q').oninput = (e) => { docQuery = e.target.value; drawDocs(nav); };
  $('#of').onclick = () => fetch('/api/open-folder', { method: 'POST', body: JSON.stringify({ path: docDir }) });
  $('#rf').onclick = viewConteudos;
  drawDocs(nav);
}
function drawDocs(nav) {
  const q = docQuery.trim().toLowerCase();
  const inDir = (d) => d.folder === docDir;
  const folders = docs.filter(d => d.dir && (q ? d.path.toLowerCase().includes(q) : inDir(d)));
  const list = files().filter(d => q ? d.path.toLowerCase().includes(q) : inDir(d));
  if (!folders.length && !list.length) { $('#docs').innerHTML = `<div class="empty">${q ? 'Nada encontrado.' : 'Esta pasta está vazia. Põe lá ficheiros (pdf, docx, pptx, xlsx, imagens…) e carrega em ↻.'}</div>`; return; }
  const folderCard = (d) => { const n = files().filter(f => f.path.startsWith(d.path + '/')).length;
    return `<div class="card folder" data-dir="${esc(d.path)}" title="${esc(d.path)}"><div class="thumb"><span class="fico">📁</span></div>
      <div class="card-info"><div class="card-name">${esc(q ? d.path : d.name)}</div><div class="card-meta"><span>${n} ficheiro(s)</span></div></div></div>`; };
  const fileCard = (d) => { const ext = d.name.split('.').pop();
    return `<div class="card" data-p="${esc(d.path)}" title="${esc(d.path)}"><div class="thumb"><span class="ext">${esc(ext)}</span>
      <img loading="lazy" src="/api/thumb?path=${encodeURIComponent(d.path)}&m=${d.mtime}" onerror="this.remove()"></div>
      <div class="card-info"><div class="card-name">${esc(q ? d.path : d.name)}</div><div class="card-meta"><span>${fmtSize(d.size)}</span><a href="#" data-reveal>mostrar</a></div></div></div>`; };
  $('#docs').innerHTML = (folders.length ? `<div class="group-title">Pastas</div><div class="grid">${folders.sort((a, b) => a.name.localeCompare(b.name)).map(folderCard).join('')}</div>` : '') +
    (list.length ? `<div class="group-title">Ficheiros</div><div class="grid">${list.sort((a, b) => b.mtime - a.mtime).map(fileCard).join('')}</div>` : '');
  document.querySelectorAll('#docs .folder').forEach(c => c.onclick = () => nav(c.dataset.dir));
  document.querySelectorAll('#docs .card[data-p]').forEach(c => {
    c.onclick = (e) => { const reveal = e.target.hasAttribute('data-reveal'); e.preventDefault();
      abrirFicheiro('/api/open', { path: c.dataset.p, reveal }, `/api/doc?path=${encodeURIComponent(c.dataset.p)}`); };
  });
}

// ---------- notas gerais ----------
const notes = $('#notes');
const count = () => $('#notesCount').textContent = `${notes.value.length} car.`;
notes.oninput = () => { data.notes = notes.value; count(); save(); };

// ---------- arranque ----------
(async function init() {
  try { data = { notes: '', turmas: [], tarefas: [], minhas: [], horario: null, ...(await (await fetch('/api/data')).json()) }; }
  catch { status.textContent = '● servidor offline'; status.className = 'save-status error'; }
  notes.value = data.notes; count();
  const [p, i] = location.hash.slice(1).split('/'); if (p) route = { page: p, id: i || null };
  loadDocs().then(renderSide); render();
})();
