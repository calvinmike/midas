/* Money core (pure, integer cents, no DOM). window.Money in browser, module.exports in node.
parseBRL(str)->cents|null         fmt(cents)->'R$ 1.234,56'        fmtPlain(cents)->'1234,56'
addMonths(ym,n)                    cmpYm(a,b)->-1|0|1               monthLabel(ym)->'dezembro de 2026'
monthShort(ym)->'dez/26'           MONTH_NAMES                      lastDayOfMonth(ym)->28..31
lastBusinessDay(ym)->ISO           cycleMonthOf(iso)->ym            daysBetween(fromISO,toISO)->days
todayISO(date?)->ISO               uid()                            newState()->state
migrate(obj)->state (throws 'Backup inválido')                     monthData(state,ym)->month (creates)
catName(state,id)                  normalizeCat(state,id)->id|'outros'
billsForMonth(state,ym,today)->[{bill,dueDate,amountCents,paid,status,daysUntil}]
monthSummary(state,ym,today)->{...}  realizedLeftover(state,ym)->cents   currentYm(state,today)->ym
boxBalance(state,boxId,today)      boxHistory(state,boxId,today)->rows (virada rows for imediato)
replayAsset(asset)->{qty,costCents,pmCents,trades}  addTrade(asset,{type,qty,priceCents,ym})->trade
fixedBalance(fi)                   classTotals(state)->{FII,ACOES,ETF,RF,total}
monthSales(state,ym)->{byClass,soldCents,realizedCents}
yearSummary(state,year,today)->{...}  yearCsv(state,year,today)->string (no BOM, CRLF)
searchEntries(state,query)->[{ym,kind,name,amountCents,date}]  nameSuggestions(state)->string[]
deleteCategory(state,id)           */
(function (root) {
  'use strict';

  const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const MONTH_ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const DEFAULT_CATS = [['moradia', 'Moradia'], ['contas-casa', 'Contas da casa'], ['cartao', 'Cartão'], ['investimento', 'Investimento'], ['transporte', 'Transporte'], ['saude', 'Saúde'], ['lazer', 'Lazer'], ['outros', 'Outros']];
  const DEFAULT_BOXES = [['reserva', 'Reserva de emergência'], ['viagem', 'Viagem'], ['imediato', 'Gasto imediato']];
  const DAY_MS = 86400000;

  const pad2 = (n) => (n < 10 ? '0' + n : '' + n);
  const parts = (ym) => [Number(ym.slice(0, 4)), Number(ym.slice(5, 7))];
  const isoOf = (y, m, d) => String(y).padStart(4, '0') + '-' + pad2(m) + '-' + pad2(d);
  const isoUtc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const sumBy = (arr, key) => arr.reduce((s, x) => s + x[key], 0);
  const sum = (arr) => arr.reduce((s, x) => s + x, 0);
  const zeros = () => Array(12).fill(0);
  const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const emptyMonth = () => ({ salaryReceived: null, billPayments: {}, incomes: [], expenses: [], boxMoves: [] });
  const getMonth = (state, ym) => state.months[ym] || emptyMonth();

  function parseBRL(str) {
    if (typeof str !== 'string') return null;
    let s = str.replace(/R\$/g, '').replace(/\s/g, '');
    let sign = '';
    if (s[0] === '-') { sign = '-'; s = s.slice(1); }
    let digits;
    let m;
    if (s.indexOf(',') >= 0) {
      m = /^(\d{1,3}(?:\.\d{3})+|\d+),(\d{1,2})$/.exec(s);
      if (!m) return null;
      digits = m[1].replace(/\./g, '') + (m[2] + '00').slice(0, 2);
    } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      digits = s.replace(/\./g, '') + '00';
    } else if ((m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s))) {
      digits = m[1] + (m[2] ? (m[2] + '00').slice(0, 2) : '00');
    } else {
      return null;
    }
    const cents = Number(digits);
    if (!Number.isSafeInteger(cents)) return null;
    return cents === 0 ? 0 : (sign ? -cents : cents);
  }

  const groupInt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  function fmt(cents) {
    const a = Math.abs(cents);
    return (cents < 0 ? '-' : '') + 'R$ ' + groupInt(Math.floor(a / 100)) + ',' + pad2(a % 100);
  }
  function fmtPlain(cents) {
    const a = Math.abs(cents);
    return (cents < 0 ? '-' : '') + Math.floor(a / 100) + ',' + pad2(a % 100);
  }

  function addMonths(ym, n) {
    const [y, m] = parts(ym);
    const idx = y * 12 + (m - 1) + n;
    return String(Math.floor(idx / 12)).padStart(4, '0') + '-' + pad2((idx % 12) + 1);
  }
  const cmpYm = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  function monthLabel(ym) { const [y, m] = parts(ym); return MONTH_NAMES[m - 1] + ' de ' + y; }
  function monthShort(ym) { const [y, m] = parts(ym); return MONTH_ABBR[m - 1] + '/' + String(y).slice(-2); }
  function lastDayOfMonth(ym) { const [y, m] = parts(ym); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

  function lastBusinessDay(ym) {
    const [y, m] = parts(ym);
    let d = lastDayOfMonth(ym);
    for (;;) {
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      if (dow !== 0 && dow !== 6) break;
      d--;
    }
    return isoOf(y, m, d);
  }
  function cycleMonthOf(dateISO) {
    const ym = dateISO.slice(0, 7);
    return dateISO >= lastBusinessDay(ym) ? addMonths(ym, 1) : ym;
  }
  function daysBetween(fromISO, toISO) { return Math.round((isoUtc(toISO) - isoUtc(fromISO)) / DAY_MS); }
  function todayISO(date) {
    const d = date || new Date();
    return isoOf(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  function newState() {
    return {
      version: 1,
      startMonth: '2026-12',
      setupDone: false,
      categories: DEFAULT_CATS.map(([id, name]) => ({ id, name })),
      salary: null,
      bills: [],
      boxes: DEFAULT_BOXES.map(([id, name]) => ({ id, name, bank: '', initialCents: 0 })),
      months: {},
      assets: [],
      fixedIncome: [],
    };
  }

  function migrate(obj) {
    const valid = obj && typeof obj === 'object' && !Array.isArray(obj) && obj.version === 1 &&
      Array.isArray(obj.categories) && Array.isArray(obj.bills) && Array.isArray(obj.boxes) &&
      Array.isArray(obj.assets) && Array.isArray(obj.fixedIncome) &&
      obj.months && typeof obj.months === 'object' && !Array.isArray(obj.months);
    if (!valid) throw new Error('Backup inválido');
    if (!/^\d{4}-\d{2}$/.test(obj.startMonth)) obj.startMonth = newState().startMonth;
    obj.setupDone = obj.setupDone === true;
    obj.salary = obj.salary || null;
    for (const [id, name] of DEFAULT_BOXES) {
      if (!obj.boxes.some((b) => b.id === id)) obj.boxes.push({ id, name, bank: '', initialCents: 0 });
    }
    for (const b of obj.bills) b.endMonth = b.endMonth || null;
    for (const a of obj.assets) a.trades = a.trades || [];
    for (const fi of obj.fixedIncome) { fi.moves = fi.moves || []; fi.maturity = fi.maturity || ''; }
    for (const ym of Object.keys(obj.months)) obj.months[ym] = Object.assign(emptyMonth(), obj.months[ym]);
    return obj;
  }

  // Earliest month the user can open: startMonth, or an older month holding imported history.
  // History months stay outside rollover (which only runs from startMonth), so boxes are untouched.
  function firstMonth(state) {
    let first = state.startMonth;
    for (const ym of Object.keys(state.months)) {
      const m = state.months[ym];
      const used = m.salaryReceived || m.incomes.length || m.expenses.length || m.boxMoves.length ||
        Object.keys(m.billPayments).length;
      if (used && ym < first) first = ym;
    }
    return first;
  }

  function monthData(state, ym) {
    if (!state.months[ym]) state.months[ym] = emptyMonth();
    return state.months[ym];
  }

  function normalizeCat(state, id) { return state.categories.some((c) => c.id === id) ? id : 'outros'; }
  function catName(state, id) {
    const cid = normalizeCat(state, id);
    const c = state.categories.find((x) => x.id === cid);
    return c ? c.name : 'Outros';
  }
  function boxName(state, id) {
    const b = state.boxes.find((x) => x.id === id);
    return b ? b.name : '';
  }

  function billsForMonth(state, ym, today) {
    const paidMap = getMonth(state, ym).billPayments;
    const out = [];
    for (const bill of state.bills) {
      if (bill.startMonth > ym || (bill.endMonth && ym > bill.endMonth)) continue;
      const dueDate = ym + '-' + pad2(Math.min(bill.dueDay, lastDayOfMonth(ym)));
      const paid = paidMap[bill.id] || null;
      const status = paid ? 'pago' : (dueDate < today ? 'vencida' : 'aberta');
      out.push({
        bill, dueDate,
        amountCents: paid ? paid.amountCents : bill.amountCents,
        paid, status,
        daysUntil: daysBetween(today, dueDate),
      });
    }
    return out.sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
  }

  function currentYm(state, today) {
    const c = cycleMonthOf(today);
    return cmpYm(state.startMonth, c) > 0 ? state.startMonth : c;
  }

  function monthSummary(state, ym, today) {
    const m = getMonth(state, ym);
    const sal = state.salary && ym >= state.salary.startMonth ? state.salary : null;
    const salaryExpectedCents = sal ? sal.amountCents : 0;
    const salaryDate = sal ? lastBusinessDay(addMonths(ym, -1)) : null;
    const rec = m.salaryReceived;
    const extrasCents = sumBy(m.incomes, 'amountCents');
    const entramCents = (rec ? rec.amountCents : salaryExpectedCents) + extrasCents;
    const recebidoCents = (rec ? rec.amountCents : 0) + extrasCents;
    const bills = billsForMonth(state, ym, today);
    const billsTotalCents = sumBy(bills, 'amountCents');
    const billsPaidCents = sumBy(bills.filter((b) => b.paid), 'amountCents');
    const faltaPagarCents = billsTotalCents - billsPaidCents;
    const expensesCents = sumBy(m.expenses, 'amountCents');
    const saemCents = billsTotalCents + expensesCents;
    const pagoCents = billsPaidCents + expensesCents;
    const guardadoNetCents = sumBy(m.boxMoves.filter((x) => x.type === 'guardar'), 'amountCents') -
      sumBy(m.boxMoves.filter((x) => x.type === 'retirar-mes'), 'amountCents');
    const sobraPrevistaCents = entramCents - saemCents - guardadoNetCents;
    const saldoAtualCents = recebidoCents - pagoCents - guardadoNetCents;
    const pctPagas = saemCents > 0 ? Math.round((pagoCents / saemCents) * 100) : 100;
    const unpaid = bills.filter((b) => !b.paid);
    const nextBill = unpaid.find((b) => b.dueDate >= today) || null;
    const overdue = unpaid.filter((b) => b.status === 'vencida');
    const apertado = saldoAtualCents < faltaPagarCents || sobraPrevistaCents < 0;
    const closed = ym < currentYm(state, today) && ym >= state.startMonth; // history months never roll over
    return {
      ym, salaryExpectedCents, salaryReceived: rec, salaryDate, extrasCents, entramCents, recebidoCents,
      bills, billsTotalCents, billsPaidCents, faltaPagarCents, expensesCents, saemCents, pagoCents,
      guardadoNetCents, sobraPrevistaCents, saldoAtualCents, pctPagas, nextBill, overdue, apertado,
      closed, rolloverCents: closed ? saldoAtualCents : 0,
    };
  }

  // Derived: depends only on the month's own data, so the placeholder 'today' is irrelevant.
  function realizedLeftover(state, ym) { return monthSummary(state, ym, ym + '-01').saldoAtualCents; }

  function boxBalance(state, boxId, today) {
    const box = state.boxes.find((b) => b.id === boxId);
    if (!box) return 0;
    let bal = box.initialCents;
    const cur = currentYm(state, today);
    for (const ym of Object.keys(state.months)) {
      for (const mv of state.months[ym].boxMoves) {
        if (mv.boxId === boxId) bal += mv.type === 'guardar' ? mv.amountCents : -mv.amountCents;
      }
      if (boxId === 'imediato' && ym >= state.startMonth && ym < cur) bal += realizedLeftover(state, ym);
    }
    return bal;
  }

  function boxHistory(state, boxId, today) {
    const rows = [];
    const cur = currentYm(state, today);
    for (const ym of Object.keys(state.months)) {
      for (const mv of state.months[ym].boxMoves) {
        if (mv.boxId === boxId) rows.push({ ym, type: mv.type, amountCents: mv.amountCents, date: mv.date, name: mv.name || '' });
      }
      if (boxId === 'imediato' && ym >= state.startMonth && ym < cur) {
        rows.push({ ym, type: 'virada', amountCents: realizedLeftover(state, ym), date: ym + '-' + pad2(lastDayOfMonth(ym)), name: '' });
      }
    }
    return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  function replayAsset(asset) {
    let qty = 0;
    let costCents = 0;
    const trades = asset.trades.map((t) => {
      if (t.type === 'venda') {
        if (t.qty > qty) throw new Error('Venda maior que a posição');
        const costOut = t.qty === qty ? costCents : Math.round(costCents * t.qty / qty);
        const realizedCents = t.priceCents * t.qty - costOut;
        costCents -= costOut;
        qty -= t.qty;
        return Object.assign({}, t, { realizedCents });
      }
      qty += t.qty;
      costCents += t.priceCents * t.qty;
      return Object.assign({}, t, { realizedCents: 0 });
    });
    return { qty, costCents, pmCents: qty ? Math.round(costCents / qty) : 0, trades };
  }

  function addTrade(asset, t) {
    if (!['inicial', 'compra', 'venda'].includes(t.type)) throw new Error('Tipo inválido');
    if (!Number.isInteger(t.qty) || t.qty <= 0) throw new Error('Quantidade inválida');
    if (!Number.isInteger(t.priceCents) || t.priceCents <= 0) throw new Error('Preço inválido');
    const trade = { id: uid(), type: t.type, qty: t.qty, priceCents: t.priceCents, ym: t.ym };
    asset.trades.push(trade);
    try {
      replayAsset(asset);
    } catch (e) {
      asset.trades.splice(asset.trades.indexOf(trade), 1);
      throw e;
    }
    return trade;
  }

  function fixedBalance(fi) {
    let b = 0;
    for (const mv of fi.moves) b += mv.type === 'resgate' ? -mv.amountCents : mv.amountCents;
    return b;
  }

  function classTotals(state) {
    const t = { FII: 0, ACOES: 0, ETF: 0, RF: 0 };
    for (const a of state.assets) t[a.cls] += replayAsset(a).costCents;
    for (const fi of state.fixedIncome) t.RF += fixedBalance(fi);
    t.total = t.FII + t.ACOES + t.ETF + t.RF;
    return t;
  }

  function monthSales(state, ym) {
    const byClass = { FII: { soldCents: 0, realizedCents: 0 }, ACOES: { soldCents: 0, realizedCents: 0 }, ETF: { soldCents: 0, realizedCents: 0 } };
    for (const a of state.assets) {
      const c = byClass[a.cls];
      if (!c) continue;
      for (const t of replayAsset(a).trades) {
        if (t.type !== 'venda' || t.ym !== ym) continue;
        c.soldCents += t.priceCents * t.qty;
        c.realizedCents += t.realizedCents;
      }
    }
    const keys = Object.keys(byClass);
    return {
      byClass,
      soldCents: sum(keys.map((k) => byClass[k].soldCents)),
      realizedCents: sum(keys.map((k) => byClass[k].realizedCents)),
    };
  }

  function yearSummary(state, year, today) {
    const months = [];
    for (let i = 1; i <= 12; i++) months.push(String(year) + '-' + pad2(i));
    const byCategory = {};
    const catCounts = {};
    const catTotals = {};
    for (const c of state.categories) { byCategory[c.id] = zeros(); catCounts[c.id] = 0; catTotals[c.id] = 0; }
    const expensesByMonth = zeros();
    const incomeByMonth = zeros();
    const add = (cat, i, cents) => {
      if (!byCategory[cat]) { byCategory[cat] = zeros(); catCounts[cat] = 0; catTotals[cat] = 0; }
      byCategory[cat][i] += cents;
      catCounts[cat] += 1;
      expensesByMonth[i] += cents;
    };
    months.forEach((ym, i) => {
      const m = getMonth(state, ym);
      for (const b of billsForMonth(state, ym, today)) {
        if (b.paid) add(normalizeCat(state, b.bill.categoryId), i, b.amountCents);
      }
      for (const e of m.expenses) add(normalizeCat(state, e.categoryId), i, e.amountCents);
      for (const mv of m.boxMoves) {
        if (mv.type === 'retirar-gasto') add(normalizeCat(state, mv.categoryId), i, mv.amountCents);
      }
      incomeByMonth[i] = monthSummary(state, ym, today).recebidoCents;
    });
    for (const cat of Object.keys(byCategory)) catTotals[cat] = sum(byCategory[cat]);
    const cur = currentYm(state, today);
    const monthsElapsed = Math.max(1, months.filter((m) => m >= firstMonth(state) && m <= cur).length);
    return { year, months, byCategory, catCounts, catTotals, expensesByMonth, incomeByMonth, monthsElapsed };
  }

  function yearCsv(state, year, today) {
    const y = yearSummary(state, year, today);
    const line = (label, arr, total) => [label].concat(arr.map(fmtPlain), [fmtPlain(total)]).join(';');
    const lines = [['Categoria'].concat(MONTH_ABBR.map((x) => x.charAt(0).toUpperCase() + x.slice(1)), ['Total']).join(';')];
    for (const c of state.categories) lines.push(line(c.name, y.byCategory[c.id], y.catTotals[c.id]));
    const exp = sum(y.expensesByMonth);
    const inc = sum(y.incomeByMonth);
    lines.push(line('Total despesas', y.expensesByMonth, exp));
    lines.push(line('Ganhos', y.incomeByMonth, inc));
    lines.push(line('Sobra', y.incomeByMonth.map((g, i) => g - y.expensesByMonth[i]), inc - exp));
    return lines.join('\r\n');
  }

  function searchEntries(state, query) {
    const q = norm(String(query || '').trim());
    if (!q) return [];
    const out = [];
    for (const ym of Object.keys(state.months).sort((a, b) => cmpYm(b, a))) {
      const m = state.months[ym];
      const add = (kind, name, amountCents, date) => {
        if (norm(name).includes(q)) out.push({ ym, kind, name, amountCents, date });
      };
      if (m.salaryReceived) add('salario', 'Salário', m.salaryReceived.amountCents, m.salaryReceived.date);
      for (const b of billsForMonth(state, ym, ym + '-01')) {
        if (b.paid) add('conta', b.bill.name, b.paid.amountCents, b.paid.date);
      }
      for (const e of m.expenses) add('despesa', e.name, e.amountCents, e.date);
      for (const i of m.incomes) add('entrada', i.name, i.amountCents, i.date);
      for (const mv of m.boxMoves) add('caixinha', mv.name || boxName(state, mv.boxId), mv.amountCents, mv.date);
    }
    return out;
  }

  function nameSuggestions(state) {
    const set = new Set();
    const add = (n) => { if (n && String(n).trim()) set.add(String(n).trim()); };
    state.bills.forEach((b) => add(b.name));
    for (const ym of Object.keys(state.months)) {
      const m = state.months[ym];
      m.expenses.forEach((e) => add(e.name));
      m.incomes.forEach((i) => add(i.name));
      m.boxMoves.forEach((mv) => { if (mv.type === 'retirar-gasto') add(mv.name); });
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }

  function deleteCategory(state, id) {
    if (id === 'outros') throw new Error('Categoria Outros não pode ser apagada');
    state.bills.forEach((b) => { if (b.categoryId === id) b.categoryId = 'outros'; });
    for (const ym of Object.keys(state.months)) {
      const m = state.months[ym];
      m.expenses.forEach((e) => { if (e.categoryId === id) e.categoryId = 'outros'; });
      m.boxMoves.forEach((mv) => { if (mv.categoryId === id) mv.categoryId = 'outros'; });
    }
    state.categories = state.categories.filter((c) => c.id !== id);
  }

  // Positions at current quotes (state.carteira), falling back to cost when there is no quote.
  function portfolio(state) {
    const c = state.carteira || {};
    const cot = c.cot || {}, renda = c.renda || {}, fi = c.fi || {};
    const rows = [];
    for (const a of state.assets) {
      const p = replayAsset(a);
      if (!p.qty) continue;
      const price = cot[a.ticker] || p.pmCents;
      rows.push({ name: a.ticker, cls: a.cls, qty: p.qty, pmCents: p.pmCents, priceCents: price, costCents: p.costCents,
        valueCents: cot[a.ticker] ? p.qty * price : p.costCents, rendaCents: Math.round((renda[a.ticker] || 0) * p.qty) });
    }
    for (const f of state.fixedIncome) {
      const bal = fixedBalance(f);
      if (!bal) continue;
      const x = fi[f.id] || {};
      rows.push({ name: f.name, cls: /^Saldo/.test(f.name) ? 'CAIXA' : 'RF', qty: null, pmCents: null, priceCents: null,
        costCents: bal, valueCents: bal + (x.ganhoCents || 0), rendaCents: x.rendaCents || 0 });
    }
    const total = (k) => sum(rows.map((r) => r[k]));
    return { rows, valueCents: total('valueCents'), costCents: total('costCents'), rendaCents: total('rendaCents') };
  }

  // Replaces only the investments; budget, bills and boxes stay untouched.
  function importCarteira(state, obj) {
    if (!obj || obj.tipo !== 'midas-carteira' || !Array.isArray(obj.assets) || !Array.isArray(obj.fixedIncome) ||
      !obj.carteira || !Array.isArray(obj.carteira.proventos) || !Array.isArray(obj.carteira.topAno) ||
      !Array.isArray(obj.carteira.aportes)) throw new Error('Arquivo inválido');
    obj.assets.forEach(replayAsset);
    obj.fixedIncome.forEach(fixedBalance);
    state.assets = obj.assets;
    state.fixedIncome = obj.fixedIncome;
    state.carteira = obj.carteira;
  }

  const Money = {
    portfolio, importCarteira,
    parseBRL, fmt, fmtPlain, addMonths, cmpYm, monthLabel, monthShort, MONTH_NAMES, lastDayOfMonth,
    lastBusinessDay, cycleMonthOf, daysBetween, todayISO, uid, newState, migrate, monthData, firstMonth, catName,
    normalizeCat, billsForMonth, monthSummary, realizedLeftover, currentYm, boxBalance, boxHistory,
    replayAsset, addTrade, fixedBalance, classTotals, monthSales, yearSummary, yearCsv, searchEntries,
    nameSuggestions, deleteCategory,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Money;
  else root.Money = Money;
})(typeof window !== 'undefined' ? window : globalThis);
