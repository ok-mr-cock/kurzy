'use strict';
const $ = s => document.querySelector(s);
let pw = sessionStorage.getItem('pw') || '';
let lastSig = null, timer = null, S = null;
const fmt = n => String(n).replace('.', ',');
const sign = n => (n > 0 ? '+' : '') + n;

function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  Object.assign(e, props || {});
  kids.flat().forEach(k => e.append(k));
  return e;
}
async function api(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw, ...(body || {}) }) });
  const j = await r.json().catch(() => ({ error: 'Chyba spojení.' }));
  if (!r.ok) { const e = new Error(j.error || 'Chyba.'); e.status = r.status; throw e; }
  return j;
}

// ---- formulář nového kola ----
const FORM = [
  { title: '1. událost (zápas)', labels: ['Výhra', 'Remíza', 'Prohra'] },
  { title: '2. událost', labels: ['Ano', 'Ne'] },
  { title: '3. událost', labels: ['Ano', 'Ne'] },
  { title: '4. událost', labels: ['Ano', 'Ne'] }
];
const formInputs = [];
FORM.forEach(f => {
  const text = el('input', { placeholder: 'Text události', maxLength: 200 });
  const odds = f.labels.map(l => el('input', { placeholder: 'Kurz ' + l, inputMode: 'decimal' }));
  formInputs.push({ text, odds });
  $('#form').append(el('div', { className: 'market' },
    el('div', { className: 'mtext', textContent: f.title }), text,
    el('div', { className: 'row', style: 'margin-top:8px' }, odds.map((o, i) => el('div', { className: 'grow' }, el('div', { className: 'muted', textContent: f.labels[i] }), o)))));
});
$('#createBtn').onclick = async () => {
  $('#createErr').textContent = '';
  try {
    await api('/api/teacher/round', { markets: formInputs.map(f => ({ text: f.text.value, odds: f.odds.map(o => o.value) })) });
    formInputs.forEach(f => { f.text.value = ''; f.odds.forEach(o => o.value = ''); });
    poll();
  } catch (e) { $('#createErr').textContent = e.message; }
};

// ---- přihlášení ----
$('#pwBtn').onclick = () => { pw = $('#pw').value; sessionStorage.setItem('pw', pw); poll(); };
$('#pw').addEventListener('keydown', e => { if (e.key === 'Enter') $('#pwBtn').click(); });

async function poll() {
  try {
    S = await api('/api/teacher/state');
    $('#login').classList.add('hidden');
    $('#main').classList.remove('hidden');
    render();
    if (!timer) timer = setInterval(poll, 3000);
  } catch (e) {
    if (e.status === 401) {
      clearInterval(timer); timer = null;
      $('#main').classList.add('hidden'); $('#login').classList.remove('hidden');
      $('#pwErr').textContent = pw ? e.message : '';
    }
  }
}

async function act(url, body, confirmText) {
  if (confirmText && !confirm(confirmText)) return;
  try { await api(url, body); lastSig = null; poll(); } catch (e) { alert(e.message); }
}

function render() {
  const r = S.round;
  $('#newRound').classList.toggle('hidden', !!r && r.status !== 'evaluated');

  const sig = r ? r.id + ':' + r.status : 'none';
  if (sig !== lastSig) { lastSig = sig; buildCtl(); }
  $('#roundCtl').classList.toggle('hidden', !r);
  $('#stats').classList.toggle('hidden', !r);
  if (r) buildStats();
  buildPlayers();
}

function buildCtl() {
  const r = S.round, box = $('#roundCtl');
  box.innerHTML = '';
  if (!r) return;
  const names = { open: ['b-open', 'Sázení otevřeno'], closed: ['b-closed', 'Sázení uzavřeno'], evaluated: ['b-ev', 'Vyhodnoceno'] }[r.status];
  box.append(el('div', { className: 'top' }, el('h2', { textContent: 'Kolo ' + r.id }), el('span', { className: 'badge ' + names[0], textContent: names[1] })));

  if (r.status === 'open') {
    box.append(el('p', { className: 'muted', textContent: 'Žáci teď mohou sázet. Až budou hotovi, uzavři sázení.' }),
      el('div', { className: 'row' },
        el('button', { textContent: 'Uzavřít sázení', onclick: () => act('/api/teacher/status', { status: 'closed' }) }),
        el('button', { className: 'sec', textContent: 'Zrušit kolo', onclick: () => act('/api/teacher/cancel', {}, 'Opravdu zrušit kolo? Sázky se zahodí a nikomu se nic nestrhne.') })));
  } else if (r.status === 'closed') {
    box.append(el('p', { className: 'muted', textContent: 'U každé události označ, co nastalo.' }));
    const selects = r.markets.map((mk, mi) => {
      const s = el('select', {}, el('option', { value: '', textContent: '— vyber výsledek —' }),
        mk.labels.map((l, i) => el('option', { value: String(i), textContent: `${l} (kurz ${fmt(mk.odds[i])})` })),
        el('option', { value: '-1', textContent: 'Zrušeno (vrátit vklady)' }));
      box.append(el('div', { className: 'market' }, el('div', { className: 'mtext', textContent: mk.text }), s));
      return s;
    });
    const err = el('p', { className: 'err' });
    box.append(err, el('div', { className: 'row' },
      el('button', { textContent: 'Vyhodnotit kolo', onclick: () => {
        if (selects.some(s => s.value === '')) { err.textContent = 'Vyber výsledek u všech událostí.'; return; }
        act('/api/teacher/evaluate', { results: selects.map(s => Number(s.value)) }, 'Vyhodnotit? Body se hned přičtou a odečtou, nelze vrátit.');
      } }),
      el('button', { className: 'sec', textContent: 'Znovu otevřít sázení', onclick: () => act('/api/teacher/status', { status: 'open' }) }),
      el('button', { className: 'sec', textContent: 'Zrušit kolo', onclick: () => act('/api/teacher/cancel', {}, 'Opravdu zrušit kolo? Sázky se zahodí.') })));
  } else {
    box.append(el('p', { className: 'muted', textContent: 'Kolo je vyhodnocené. Nahoře můžeš zadat další.' }));
  }
}

function buildStats() {
  const r = S.round, box = $('#stats');
  box.innerHTML = '';
  box.append(el('h2', { textContent: 'Kolik se vsadilo' }));
  r.markets.forEach((mk, mi) => {
    const t = el('table', {}, el('tr', {}, el('th', { textContent: mk.text }), el('th', { className: 'n', textContent: 'Kurz' }), el('th', { className: 'n', textContent: 'Žáků' }), el('th', { className: 'n', textContent: 'Body' })));
    mk.labels.forEach((l, oi) => {
      const st = S.stats[mi][oi];
      const win = r.winners && r.winners[mi] === oi;
      t.append(el('tr', {}, el('td', { textContent: (win ? '✓ ' : '') + l, style: win ? 'font-weight:700;color:var(--good)' : '' }),
        el('td', { className: 'n', textContent: fmt(mk.odds[oi]) }), el('td', { className: 'n', textContent: st.count }), el('td', { className: 'n', textContent: st.sum })));
    });
    box.append(t, el('div', { style: 'height:10px' }));
  });
}

function buildPlayers() {
  const t = $('#players');
  t.innerHTML = '';
  const ev = S.round && S.round.status === 'evaluated';
  t.append(el('tr', {}, el('th', { textContent: 'Jméno' }), el('th', { className: 'n', textContent: 'Body' }),
    el('th', { className: 'n', textContent: ev ? 'Poslední kolo' : 'Vsazeno' }), el('th')));
  S.players.forEach(p => {
    const last = ev
      ? (p.delta === null ? '–' : el('span', { className: p.delta >= 0 ? 'plus' : 'minus', textContent: sign(p.delta) }))
      : (p.bets ? p.staked + ' (' + p.bets + '×)' : '–');
    t.append(el('tr', {}, el('td', { textContent: p.name }), el('td', { className: 'n', textContent: p.balance }),
      el('td', { className: 'n' }, last),
      el('td', { className: 'n' }, el('button', { className: 'sec', textContent: '✕', title: 'Odstranit žáka', onclick: () => act('/api/teacher/remove-player', { name: p.name }, `Odstranit žáka ${p.name}?`) }))));
  });
  $('#noPlayers').textContent = S.players.length ? '' : 'Zatím se nikdo nepřihlásil.';
}

$('#resetPts').onclick = () => act('/api/teacher/reset', { what: 'points' }, 'Vrátit všem 1000 bodů a zrušit běžící kolo?');
$('#resetAll').onclick = () => act('/api/teacher/reset', { what: 'all' }, 'Smazat všechny žáky i kolo?');

if (pw) poll();
