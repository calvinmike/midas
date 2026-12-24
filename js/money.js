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
deleteCategory(state,id)
invKey(str)->'AAA3'                mergeInvestments(state,file)->{state,report} (throws, changes nothing)
incomeOf(holding)->{totalCents,restCents,before,events}   holdings(state)->one row per asset and fixed income
holdingIncomeByMonth(h,fromYm,toYm)->[{ym,cents}]   portfolioIncomeByMonth(state,fromYm,toYm)->[{ym,FII,ACOES,ETF,RF,total}]
periodMonths(anchorYm,kind)->{months,prev}         periodSummary(state,months,today)->{months,incomeCents,expensesCents,...}   */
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
      incomeHist: {},
      investInfo: null,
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
    for (const a of obj.assets) fillHolding(a, true);
    for (const fi of obj.fixedIncome) fillHolding(fi, false);
    obj.incomeHist = isObj(obj.incomeHist) ? obj.incomeHist : {};
    obj.investInfo = isObj(obj.investInfo) ? obj.investInfo : null;
    adoptCarteira(obj);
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

  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const CLASSES = ['FII', 'ACOES', 'ETF', 'RF'];
  const INV_BAD = 'Arquivo de investimentos inválido';
  const isIso = (s) => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  const isAmt = (n) => Number.isSafeInteger(n) && n >= 0;
  const isPos = (n) => Number.isSafeInteger(n) && n > 0;
  const optStr = (v) => v === undefined || typeof v === 'string';
  const optAmt = (v) => v === undefined || v === null || isAmt(v);
  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const evOf = (e) => ({ date: e.date, kind: e.kind, qty: e.qty, cents: e.cents });
  const opOf = (o) => (o.prov ? { date: o.date, side: o.side, qty: o.qty, cents: o.cents, prov: true } : { date: o.date, side: o.side, qty: o.qty, cents: o.cents });
  const invKey = (str) => norm(str).replace(/[^a-z0-9]/g, '').toUpperCase();
  const monthsBetween = (fromYm, toYm) => {
    const out = [];
    for (let ym = fromYm; cmpYm(ym, toYm) <= 0; ym = addMonths(ym, 1)) out.push(ym);
    return out;
  };

  function fillHolding(h, isAsset) {
    h.about = h.about || '';
    h.estMonthlyCents = Number.isInteger(h.estMonthlyCents) ? h.estMonthlyCents : null;
    h.quote = h.quote || null;
    h.snap = h.snap || null;
    h.income = {
      before: (isObj(h.income) && h.income.before) || null,
      events: isObj(h.income) && Array.isArray(h.income.events) ? h.income.events : [],
    };
    if (isAsset) { h.name = h.name || ''; h.trades = h.trades || []; h.ops = h.ops || []; }
    else { h.maturity = h.maturity || ''; h.moves = h.moves || []; }
  }

  // New holdings from the UI get the same fields as imported or migrated ones.
  // Data saved by the first portfolio panel (state.carteira): moved once into the fields used today.
  // carteira.aportes and carteira.metaCents stay there and are still read.
  function adoptCarteira(s) {
    const c = s.carteira;
    if (!isObj(c) || c.adopted || !isIso(c.data)) return;
    const cot = c.cot || {}, renda = c.renda || {}, fixed = c.fi || {};
    for (const a of s.assets) {
      const qty = replayAsset(a).qty;
      if (!qty) continue;
      if (!a.quote && cot[a.ticker] > 0) a.quote = { priceCents: cot[a.ticker], date: c.data };
      if (a.estMonthlyCents === null && renda[a.ticker] > 0) a.estMonthlyCents = Math.round(renda[a.ticker] * qty);
    }
    for (const f of s.fixedIncome) {
      const x = fixed[f.id];
      if (!x) continue;
      const bal = fixedBalance(f);
      if (!f.quote) {
        f.quote = { valueCents: bal + (x.ganhoCents || 0), date: c.data };
        f.snap = f.snap || { asOf: c.data, appliedCents: bal };
      }
      if (f.estMonthlyCents === null && x.rendaCents > 0) f.estMonthlyCents = x.rendaCents;
    }
    for (const [ym, fii, acoes, rf] of c.proventos || []) {
      if (!s.incomeHist[ym]) s.incomeHist[ym] = { FII: fii || 0, ACOES: acoes || 0, RF: rf || 0 };
    }
    c.adopted = true;
  }

  // Purchases minus sales. Months before the first imported operation come from the old panel, if it was used.
  // missing = operations of the month whose amount is unknown.
  function netBuysByMonth(state, fromYm, toYm) {
    const ops = state.assets.flatMap((a) => a.ops || []);
    const trades = state.assets.flatMap((a) => a.trades).filter((t) => t.type !== 'inicial');
    const firstOp = ops.map((o) => o.date.slice(0, 7)).sort()[0];
    const old = new Map(((state.carteira && state.carteira.aportes) || []).map((x) => [x[0], x[1]]));
    return monthsBetween(fromYm, toYm).map((ym) => {
      if (old.has(ym) && (!firstOp || ym < firstOp)) return { ym, cents: old.get(ym), missing: 0 };
      const mine = ops.filter((o) => o.date.slice(0, 7) === ym);
      return {
        ym,
        cents: sum(mine.map((o) => (o.side === 'compra' ? 1 : -1) * (o.cents || 0))) +
          sum(trades.filter((t) => t.ym === ym).map((t) => (t.type === 'compra' ? 1 : -1) * t.qty * t.priceCents)),
        missing: mine.filter((o) => o.cents === null).length,
      };
    });
  }

  function newAsset(cls, ticker) {
    const a = { id: uid(), cls, ticker, trades: [] };
    fillHolding(a, true);
    return a;
  }

  function newFixed(name, maturity) {
    const f = { id: uid(), name, maturity: maturity || '', moves: [] };
    fillHolding(f, false);
    return f;
  }

  function checkInvestments(file) {
    const need = (c) => { if (!c) throw new Error(INV_BAD); };
    need(isObj(file) && file.kind === 'midas-investimentos' && file.version === 1 && isIso(file.asOf));
    need(isObj(file.coverage) && isIso(file.coverage.from) && isIso(file.coverage.to) && file.coverage.from <= file.coverage.to);
    need(Array.isArray(file.assets) && Array.isArray(file.fixedIncome));
    const cov = file.coverage;
    const hist = file.incomeHist === undefined ? {} : file.incomeHist;
    need(isObj(hist));
    for (const ym of Object.keys(hist)) {
      need(/^\d{4}-(0[1-9]|1[0-2])$/.test(ym) && isObj(hist[ym]));
      for (const c of Object.keys(hist[ym])) need(CLASSES.includes(c) && isAmt(hist[ym][c]));
    }
    const keys = new Set();
    const unique = (name) => {
      const k = invKey(name);
      need(typeof name === 'string' && k !== '' && !keys.has(k));
      keys.add(k);
    };
    const checkIncome = (inc, fixed) => {
      need(isObj(inc) && Array.isArray(inc.events));
      const start = inc.from === undefined ? cov.from : inc.from;
      need(isIso(start) && start <= cov.to);
      const b = inc.before;
      need(b === undefined || b === null || (isObj(b) && isIso(b.from) && isIso(b.until) && b.from <= b.until && isAmt(b.cents)));
      for (const e of inc.events) {
        need(isObj(e) && isIso(e.date) && e.date >= start && e.date <= cov.to && typeof e.kind === 'string' &&
          (isPos(e.qty) || (fixed && e.qty === 0)) && isAmt(e.cents));
      }
    };
    const checkOp = (o) => isObj(o) && isIso(o.date) && ['compra', 'venda'].includes(o.side) && isPos(o.qty) &&
      (o.prov === undefined || typeof o.prov === 'boolean') &&
      (o.prov ? o.cents === null || isAmt(o.cents) : isAmt(o.cents)) &&
      (o.prov || (o.date >= cov.from && o.date <= cov.to));
    for (const a of file.assets) {
      need(isObj(a));
      unique(a.ticker);
      need(['FII', 'ACOES', 'ETF'].includes(a.cls) && isObj(a.position) && isAmt(a.position.qty) && isAmt(a.position.avgCents) &&
        typeof a.position.approx === 'boolean' && (a.position.qty === 0 || a.position.avgCents > 0));
      need(optStr(a.name) && optStr(a.about) && optAmt(a.estMonthlyCents));
      need(a.quote === undefined || a.quote === null || (isObj(a.quote) && isPos(a.quote.priceCents) && isIso(a.quote.date)));
      need(a.ops === undefined || (Array.isArray(a.ops) && a.ops.every(checkOp)));
      if (a.income !== undefined) checkIncome(a.income, false);
    }
    for (const f of file.fixedIncome) {
      need(isObj(f));
      unique(f.name);
      need(isObj(f.position) && isAmt(f.position.appliedCents) && optStr(f.about) && optAmt(f.estMonthlyCents));
      need(f.quote === undefined || f.quote === null || (isObj(f.quote) && isAmt(f.quote.valueCents) && isIso(f.quote.date)));
      if (f.income !== undefined) checkIncome(f.income, true);
    }
  }

  function applyIncome(h, inc, cov) {
    if (inc === undefined) return 0;
    if (inc.before !== undefined) h.income.before = inc.before && { from: inc.before.from, until: inc.before.until, cents: inc.before.cents };
    const start = inc.from === undefined ? cov.from : inc.from;
    h.income.events = h.income.events.filter((e) => e.date < start || e.date > cov.to).concat(inc.events.map(evOf)).sort(byDate);
    return inc.events.length;
  }

  // Returns the replaced-trades report when the position was rebuilt from the file, else null.
  function applyAsset(h, f, file) {
    const cov = file.coverage;
    h.cls = f.cls;
    if (f.name !== undefined) h.name = f.name;
    if (f.about !== undefined) h.about = f.about;
    if (f.estMonthlyCents !== undefined) h.estMonthlyCents = f.estMonthlyCents;
    // A quote typed in the app after the file date is newer than the file: keep it.
    if (f.quote !== undefined && !(f.quote && h.quote && h.quote.date > f.quote.date)) h.quote = f.quote && { priceCents: f.quote.priceCents, date: f.quote.date };
    if (f.ops !== undefined) h.ops = h.ops.filter((o) => !o.prov && (o.date < cov.from || o.date > cov.to)).concat(f.ops.map(opOf)).sort(byDate);
    const p = f.position;
    const r = replayAsset(h);
    const sameSnap = !!h.snap && h.snap.asOf === file.asOf && h.snap.qty === p.qty && h.snap.avgCents === p.avgCents;
    const sameQty = r.qty === p.qty && (p.qty === 0 || r.pmCents === p.avgCents);
    let rep = null;
    if (!sameSnap && !sameQty) {
      h.trades = p.qty ? [{ id: uid(), type: 'inicial', qty: p.qty, priceCents: p.avgCents, ym: file.asOf.slice(0, 7) }] : [];
      rep = { label: f.ticker, from: r.qty, to: p.qty };
    }
    h.snap = { asOf: file.asOf, qty: p.qty, avgCents: p.avgCents, approx: p.approx };
    return rep;
  }

  function applyFixed(fi, f, file) {
    if (f.about !== undefined) fi.about = f.about;
    if (f.estMonthlyCents !== undefined) fi.estMonthlyCents = f.estMonthlyCents;
    if (f.quote !== undefined) fi.quote = f.quote && { valueCents: f.quote.valueCents, date: f.quote.date };
    const p = f.position;
    const bal = fixedBalance(fi);
    const sameSnap = !!fi.snap && fi.snap.asOf === file.asOf && fi.snap.appliedCents === p.appliedCents;
    let rep = null;
    if (!sameSnap && bal !== p.appliedCents) {
      fi.moves = p.appliedCents ? [{ id: uid(), type: 'inicial', amountCents: p.appliedCents, ym: file.asOf.slice(0, 7) }] : [];
      rep = { label: f.name, from: bal, to: p.appliedCents, rf: true };
    }
    fi.snap = { asOf: file.asOf, appliedCents: p.appliedCents };
    return rep;
  }

  // All or nothing: validates the whole file before touching a copy of the state.
  function mergeInvestments(state, file) {
    checkInvestments(file);
    if (state.investInfo && file.asOf < state.investInfo.asOf) throw new Error('Arquivo mais antigo que o último importado');
    const s = JSON.parse(JSON.stringify(state));
    const cov = file.coverage;
    const report = { created: [], replaced: [], kept: [], untouched: [], events: 0 };
    const assetKeys = new Set();
    const fiKeys = new Set();
    for (const f of file.assets) {
      const key = invKey(f.ticker);
      assetKeys.add(key);
      let h = s.assets.find((a) => invKey(a.ticker) === key);
      const isNew = !h;
      if (isNew) { h = { id: uid(), ticker: f.ticker }; s.assets.push(h); }
      fillHolding(h, true);
      const rep = applyAsset(h, f, file);
      report.events += applyIncome(h, f.income, cov);
      if (isNew) report.created.push(f.ticker);
      else if (rep) report.replaced.push(rep);
      else report.kept.push(f.ticker);
      if (rep) s.assets = s.assets.filter((a) => a === h || invKey(a.ticker) !== key);
    }
    for (const f of file.fixedIncome) {
      const key = invKey(f.name);
      fiKeys.add(key);
      let fi = s.fixedIncome.find((x) => invKey(x.name) === key);
      const isNew = !fi;
      if (isNew) { fi = { id: uid(), name: f.name }; s.fixedIncome.push(fi); }
      fillHolding(fi, false);
      const rep = applyFixed(fi, f, file);
      report.events += applyIncome(fi, f.income, cov);
      if (isNew) report.created.push(f.name);
      else if (rep) report.replaced.push(rep);
      else report.kept.push(f.name);
    }
    for (const a of s.assets) if (!assetKeys.has(invKey(a.ticker))) report.untouched.push(a.ticker);
    for (const fi of s.fixedIncome) if (!fiKeys.has(invKey(fi.name))) report.untouched.push(fi.name);
    s.incomeHist = s.incomeHist || {};
    for (const ym of Object.keys(file.incomeHist || {})) s.incomeHist[ym] = Object.assign({}, file.incomeHist[ym]);
    const incomeTo = s.investInfo && s.investInfo.incomeTo > cov.to ? s.investInfo.incomeTo : cov.to;
    s.investInfo = { asOf: file.asOf, incomeTo };
    return { state: s, report };
  }

  // Rule: before.cents is the total of its period; the part without detail is derived, never added.
  function incomeOf(h) {
    const inc = h.income || { before: null, events: [] };
    const b = inc.before;
    const evSum = sum(inc.events.map((e) => e.cents));
    const inside = b ? sum(inc.events.filter((e) => e.date >= b.from && e.date <= b.until).map((e) => e.cents)) : 0;
    const restCents = b ? Math.max(0, b.cents - inside) : 0;
    return { totalCents: restCents + evSum, restCents, before: b, events: inc.events };
  }

  function holdings(state) {
    const rows = [];
    for (const a of state.assets) {
      const r = replayAsset(a);
      rows.push({
        type: 'asset', ref: a.id, key: invKey(a.ticker), title: a.ticker, name: a.name || '', cls: a.cls,
        qty: r.qty, sold: r.qty === 0, costCents: r.costCents,
        valueCents: a.quote ? r.qty * a.quote.priceCents : r.costCents, hasQuote: !!a.quote, h: a,
      });
    }
    for (const fi of state.fixedIncome) {
      const bal = fixedBalance(fi);
      rows.push({
        type: 'fixed', ref: fi.id, key: invKey(fi.name), title: fi.name, name: fi.name, cls: 'RF',
        qty: null, sold: false, costCents: bal,
        valueCents: fi.quote && fi.snap ? fi.quote.valueCents + (bal - fi.snap.appliedCents) : bal,
        hasQuote: !!fi.quote, h: fi,
      });
    }
    const total = sum(rows.map((r) => r.valueCents));
    return rows.map(({ h, ...r }) => {
      const inc = incomeOf(h);
      const gainCents = r.sold || !r.hasQuote ? null : r.valueCents - r.costCents;
      return Object.assign(r, {
        gainCents,
        gainPct: gainCents === null || !r.costCents ? null : gainCents / r.costCents * 100,
        weightPct: total ? r.valueCents / total * 100 : 0,
        totalCents: inc.totalCents,
        restCents: inc.restCents,
        returnPct: r.costCents ? inc.totalCents / r.costCents * 100 : null,
      });
    });
  }

  function holdingIncomeByMonth(h, fromYm, toYm) {
    const evs = incomeOf(h).events;
    return monthsBetween(fromYm, toYm).map((ym) => ({ ym, cents: sum(evs.filter((e) => e.date.slice(0, 7) === ym).map((e) => e.cents)) }));
  }

  function portfolioIncomeByMonth(state, fromYm, toYm) {
    const hist = state.incomeHist || {};
    const all = state.assets.map((a) => ({ cls: a.cls, h: a })).concat(state.fixedIncome.map((fi) => ({ cls: 'RF', h: fi })));
    return monthsBetween(fromYm, toYm).map((ym) => {
      const row = { ym };
      for (const c of CLASSES) {
        const fromEvents = sum(all.filter((x) => x.cls === c).map((x) => holdingIncomeByMonth(x.h, ym, ym)[0].cents));
        row[c] = Math.max((hist[ym] && hist[ym][c]) || 0, fromEvents);
      }
      row.total = row.FII + row.ACOES + row.ETF + row.RF;
      return row;
    });
  }

  function periodMonths(anchorYm, kind) {
    if (kind === 'ano') {
      const y = anchorYm.slice(0, 4);
      return { months: monthsBetween(y + '-01', y + '-12'), prev: monthsBetween(addMonths(y + '-01', -12), addMonths(y + '-12', -12)) };
    }
    const n = { mes: 1, 3: 3, 6: 6, 12: 12 }[kind];
    if (!n) throw new Error('Período inválido');
    return { months: monthsBetween(addMonths(anchorYm, 1 - n), anchorYm), prev: monthsBetween(addMonths(anchorYm, 1 - 2 * n), addMonths(anchorYm, -n)) };
  }

  function periodSummary(state, months, today) {
    const entries = [];
    for (const ym of months) {
      const m = getMonth(state, ym);
      for (const b of billsForMonth(state, ym, today)) {
        if (b.paid) entries.push({ ym, date: b.paid.date, name: b.bill.name, catId: normalizeCat(state, b.bill.categoryId), cents: b.amountCents, kind: 'conta' });
      }
      for (const e of m.expenses) entries.push({ ym, date: e.date, name: e.name, catId: normalizeCat(state, e.categoryId), cents: e.amountCents, kind: 'despesa' });
      for (const mv of m.boxMoves) {
        if (mv.type === 'retirar-gasto') entries.push({ ym, date: mv.date, name: mv.name || boxName(state, mv.boxId), catId: normalizeCat(state, mv.categoryId), cents: mv.amountCents, kind: 'caixinha' });
      }
    }
    entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const byMonth = months.map((ym) => ({
      ym,
      incomeCents: monthSummary(state, ym, today).recebidoCents,
      expensesCents: sum(entries.filter((e) => e.ym === ym).map((e) => e.cents)),
    }));
    const incomeCents = sumBy(byMonth, 'incomeCents');
    const expensesCents = sumBy(byMonth, 'expensesCents');
    const catMap = {};
    for (const e of entries) {
      const c = catMap[e.catId] || (catMap[e.catId] = { id: e.catId, name: catName(state, e.catId), cents: 0, count: 0 });
      c.cents += e.cents;
      c.count += 1;
    }
    const cats = Object.values(catMap).filter((c) => c.cents > 0).sort((a, b) => b.cents - a.cents);
    return { months, incomeCents, expensesCents, leftoverCents: incomeCents - expensesCents, byMonth, cats, entries, hasData: entries.length > 0 || incomeCents > 0 };
  }

  const Money = {
    parseBRL, fmt, fmtPlain, addMonths, cmpYm, monthLabel, monthShort, MONTH_NAMES, lastDayOfMonth,
    lastBusinessDay, cycleMonthOf, daysBetween, todayISO, uid, newState, migrate, monthData, firstMonth, catName,
    normalizeCat, billsForMonth, monthSummary, realizedLeftover, currentYm, boxBalance, boxHistory,
    replayAsset, addTrade, fixedBalance, classTotals, monthSales, yearSummary, yearCsv, searchEntries,
    nameSuggestions, deleteCategory, invKey, mergeInvestments, incomeOf, holdings, holdingIncomeByMonth,
    portfolioIncomeByMonth, periodMonths, periodSummary, newAsset, newFixed, netBuysByMonth,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Money;
  else root.Money = Money;
})(typeof window !== 'undefined' ? window : globalThis);
