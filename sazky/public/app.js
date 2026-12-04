'use strict';
const $ = s => document.querySelector(s);
let creds = null;
try { creds = JSON.parse(localStorage.getItem('sazky') || 'null'); } catch (e) {}
let data = null, lastSig = null, sel = {}, dirty = false, timer = null;

function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  Object.assign(e, props || {});
  kids.flat().forEach(k => e.append(k));
  return e;
}
const fmt = n => String(n).replace('.', ',');
const sign = n => (n > 0 ? '+' : '') + n;

async function api(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({ error: 'Chyba spojení.' }));
  if (!r.ok) { const e = new Error(j.error || 'Chyba.'); e.status = r.status; throw e; }
  return j;
}

$('#loginBtn').onclick = async () => {
  $('#loginErr').textContent = '';
  try {
    const name = $('#name').value, pin = $('#pin').value;
    const r = await api('/api/login', { name, pin });
    creds = { name: r.name, pin };
    localStorage.setItem('sazky', JSON.stringify(creds));
    start();
  } catch (e) { $('#loginErr').textContent = e.message; }
};
$('#logout').onclick = () => { localStorage.removeItem('sazky'); creds = null; clearInterval(timer); lastSig = null; sel = {}; show(); };

function show() {
  $('#login').classList.toggle('hidden', !!creds);
  $('#game').classList.toggle('hidden', !creds);
}
function start() {
  show();
  refresh();
  clearInterval(timer);
  timer = setInterval(refresh, 3000);
}

async function refresh() {
  try {
    data = await api('/api/me', creds);
    render();
  } catch (e) {
    if (e.status === 401) { localStorage.removeItem('sazky'); creds = null; clearInterval(timer); show(); $('#loginErr').textContent = e.message; }
  }
}

function render() {
  $('#who').textContent = data.name;
  $('#bal').textContent = data.balance;

  const board = $('#board');
  board.innerHTML = '';
  data.leaderboard.forEach((p, i) => {
    const tr = el('tr', { className: p.name === data.name ? 'me' : '' },
      el('td', { textContent: i + 1 + '.' }), el('td', { textContent: p.name }), el('td', { className: 'n', textContent: p.balance }));
    board.append(tr);
  });

  const h = $('#hist');
  h.innerHTML = '';
  if (!data.history.length) h.textContent = 'Zatím žádné vyhodnocené kolo.';
  data.history.slice().reverse().forEach(x => {
    h.append(el('div', {}, `Kolo ${x.round}: `, el('span', { className: x.delta >= 0 ? 'plus' : 'minus', textContent: sign(x.delta) + ' b.' })));
  });

  const r = data.round;
  const sig = r ? r.id + ':' + r.status : 'none';
  if (sig !== lastSig) {
    lastSig = sig;
    sel = {};
    dirty = false;
    if (r) r.myBets.forEach(b => { sel[b.m] = { o: b.o, stake: String(b.stake) }; });
    buildRound();
  }
}

function buildRound() {
  const box = $('#roundBox');
  box.innerHTML = '';
  const r = data.round;
  if (!r) { box.append(el('div', { className: 'card muted', textContent: 'Čekej, až učitel zadá další kolo…' })); return; }

  const badge = { open: ['b-open', 'Sázení otevřeno'], closed: ['b-closed', 'Sázení uzavřeno, čeká se na výsledky'], evaluated: ['b-ev', 'Vyhodnoceno'] }[r.status];
  const card = el('div', { className: 'card' },
    el('div', { className: 'top' }, el('h2', { textContent: 'Kolo ' + r.id }), el('span', { className: 'badge ' + badge[0], textContent: badge[1] })));
  const open = r.status === 'open';

  r.markets.forEach((mk, mi) => {
    const m = el('div', { className: 'market' }, el('div', { className: 'mtext', textContent: mk.text }));
    const opts = el('div', { className: 'opts' });
    mk.odds.forEach((odd, oi) => {
      const b = el('button', { className: 'opt' }, el('span', { textContent: mk.labels[oi] }), el('b', { textContent: fmt(odd) }));
      if (sel[mi] && sel[mi].o === oi) b.classList.add('sel');
      if (r.status === 'evaluated' && r.winners[mi] === oi) b.classList.add('win');
      b.disabled = !open;
      b.onclick = () => {
        if (sel[mi] && sel[mi].o === oi) delete sel[mi];
        else sel[mi] = { o: oi, stake: sel[mi] ? sel[mi].stake : '' };
        dirty = true;
        buildRound();
      };
      opts.append(b);
    });
    m.append(opts);

    if (sel[mi]) {
      const odd = mk.odds[sel[mi].o];
      const hint = el('span', { className: 'muted' });
      const upd = () => {
        const s = parseInt(sel[mi].stake, 10);
        hint.textContent = s > 0 ? `při výhře +${Math.round(s * (odd - 1))}` : '';
      };
      const inp = el('input', { type: 'number', min: 1, step: 1, inputMode: 'numeric', placeholder: 'sázka', value: sel[mi].stake, disabled: !open });
      inp.oninput = () => { sel[mi].stake = inp.value; dirty = true; upd(); totals(); };
      upd();
      m.append(el('div', { className: 'stake' }, inp, hint));
    }

    if (r.status === 'evaluated' && r.myResult) {
      const d = r.myResult.details.find(x => x.m === mi);
      if (d) m.append(el('div', { className: d.status === 'won' ? 'plus' : d.status === 'lost' ? 'minus' : 'muted',
        textContent: d.status === 'void' ? `Událost zrušena, vsazeno ${d.stake} se vrací.` : `Vsazeno ${d.stake}: ${sign(d.delta)} b.` }));
    }
    card.append(m);
  });

  if (open) {
    card.append(el('div', { id: 'sum', className: 'muted' }), el('p', { id: 'msg', className: 'err' }),
      el('button', { id: 'saveBtn', textContent: 'Uložit sázky', onclick: saveBets }));
  } else if (r.status === 'evaluated') {
    const d = r.myResult ? r.myResult.delta : 0;
    card.append(el('p', {}, 'Celkem v tomto kole: ', el('span', { className: d >= 0 ? 'plus' : 'minus', textContent: sign(d) + ' bodů' })));
  } else {
    card.append(el('p', { className: 'muted', textContent: 'Tvé uložené sázky platí. Počkej na vyhodnocení.' }));
  }
  box.append(card);
  if (open) totals();
}

function totals() {
  const sum = Object.values(sel).reduce((s, x) => s + (parseInt(x.stake, 10) > 0 ? parseInt(x.stake, 10) : 0), 0);
  const s = $('#sum');
  if (!s) return;
  s.textContent = `Vsazeno ${sum} z ${data.balance} bodů` + (dirty ? ' (neuloženo!)' : '');
  s.style.color = sum > data.balance ? 'var(--bad)' : '';
  $('#saveBtn').disabled = sum > data.balance;
}

async function saveBets() {
  const msg = $('#msg');
  msg.className = 'err'; msg.textContent = '';
  const bets = [];
  for (const [m, x] of Object.entries(sel)) {
    const stake = Number(x.stake);
    if (!Number.isInteger(stake) || stake < 1) { msg.textContent = 'U každého vybraného kurzu zadej sázku (celé číslo od 1), nebo kurz zruš kliknutím.'; return; }
    bets.push({ m: Number(m), o: x.o, stake });
  }
  try {
    await api('/api/bet', { ...creds, bets });
    dirty = false;
    totals();
    msg.className = 'ok';
    msg.textContent = 'Uloženo ✓';
  } catch (e) { msg.textContent = e.message; }
}

show();
if (creds) start();
