'use strict';
const assert = require('assert');
const M = require('../js/money.js');

let n = 0;
const eq = (a, b) => { assert.strictEqual(a, b); n++; };
const deq = (a, b) => { assert.deepStrictEqual(a, b); n++; };
const ok = (v) => { assert.ok(v); n++; };
const throws = (fn) => { assert.throws(fn); n++; };

// Fixture: salary 5000,00 received, Aluguel 1500,00 paid, Luz 200,00 unpaid (dia 20),
// Fatura cartão 800,00 avulsa, 1000,00 guardados na Viagem.
function fixture() {
  const s = M.newState();
  s.startMonth = '2026-12';
  s.setupDone = true;
  s.salary = { amountCents: 500000, startMonth: '2026-12' };
  s.boxes.find((b) => b.id === 'imediato').initialCents = 10000;
  s.bills = [
    { id: 'b1', name: 'Aluguel', amountCents: 150000, dueDay: 10, categoryId: 'moradia', startMonth: '2026-12', endMonth: null },
    { id: 'b2', name: 'Luz', amountCents: 20000, dueDay: 20, categoryId: 'contas-casa', startMonth: '2026-12', endMonth: null },
  ];
  const dec = M.monthData(s, '2026-12');
  dec.salaryReceived = { amountCents: 500000, date: '2026-11-30' };
  dec.billPayments.b1 = { amountCents: 150000, date: '2026-12-10' };
  dec.expenses.push({ id: 'e1', name: 'Fatura cartão', amountCents: 80000, categoryId: 'cartao', date: '2026-12-12' });
  dec.boxMoves.push({ id: 'm1', boxId: 'viagem', type: 'guardar', amountCents: 100000, date: '2026-12-05' });
  return s;
}

// 1. Cents
eq(M.parseBRL('0,10') + M.parseBRL('0,20'), 30);
eq(M.parseBRL('1.234,56'), 123456);
eq(M.parseBRL('12,5'), 1250);
eq(M.parseBRL('1234.56'), 123456);
eq(M.parseBRL('1.234'), 123400);
eq(M.parseBRL('R$ 7,00'), 700);
eq(M.parseBRL('-3,5'), -350);
eq(M.parseBRL('1,234'), null);
eq(M.parseBRL('abc'), null);
eq(M.parseBRL(''), null);
eq(M.parseBRL('1,234,5'), null);
eq(M.fmt(123456), 'R$ 1.234,56');
eq(M.fmt(-5), '-R$ 0,05');
eq(M.fmt(0), 'R$ 0,00');
eq(M.fmt(100000000), 'R$ 1.000.000,00');
eq(M.fmtPlain(123456), '1234,56');
eq(M.fmtPlain(-5), '-0,05');

// 2. Salary cycle and monthSummary salary
eq(M.lastBusinessDay('2026-11'), '2026-11-30');
eq(M.lastBusinessDay('2026-12'), '2026-12-31');
eq(M.lastBusinessDay('2027-01'), '2027-01-29');
eq(M.lastBusinessDay('2027-02'), '2027-02-26');
eq(M.cycleMonthOf('2026-11-30'), '2026-12');
eq(M.cycleMonthOf('2026-11-27'), '2026-11');
eq(M.cycleMonthOf('2026-12-17'), '2026-12');
eq(M.cycleMonthOf('2027-01-28'), '2027-01');
eq(M.cycleMonthOf('2027-01-29'), '2027-02');
eq(M.cycleMonthOf('2027-01-31'), '2027-02');
eq(M.cycleMonthOf('2026-12-31'), '2027-01');
{
  const s = M.newState();
  s.startMonth = '2026-12';
  s.salary = { amountCents: 500000, startMonth: '2026-12' };
  let ms = M.monthSummary(s, '2026-12', '2026-12-15');
  eq(ms.entramCents, 500000);
  eq(ms.recebidoCents, 0);
  eq(ms.salaryDate, '2026-11-30');
  M.monthData(s, '2026-12').salaryReceived = { amountCents: 498000, date: '2026-11-30' };
  ms = M.monthSummary(s, '2026-12', '2026-12-15');
  eq(ms.entramCents, 498000);
}

// 3. Month numbers
{
  const s = fixture();
  const ms = M.monthSummary(s, '2026-12', '2026-12-15');
  eq(ms.saemCents, 250000);
  eq(ms.faltaPagarCents, 20000);
  eq(ms.sobraPrevistaCents, 150000);
  eq(ms.saldoAtualCents, 170000);
  eq(ms.pctPagas, 92);
  eq(ms.nextBill.bill.name, 'Luz');
  eq(ms.nextBill.daysUntil, 5);
  const late = M.monthSummary(s, '2026-12', '2026-12-21');
  const luz = late.overdue.find((b) => b.bill.name === 'Luz');
  ok(luz);
  eq(luz.status, 'vencida');
  eq(late.nextBill, null);

  const s2 = fixture();
  eq(M.billsForMonth(s2, '2026-12', '2026-12-15').length, 2);
  eq(M.billsForMonth(s2, '2027-01', '2026-12-15').length, 2);
  s2.bills.push({ id: 'b3', name: 'Academia', amountCents: 9000, dueDay: 5, categoryId: 'lazer', startMonth: '2026-10', endMonth: '2026-12' });
  eq(M.billsForMonth(s2, '2026-12', '2026-12-15').length, 3);
  ok(!M.billsForMonth(s2, '2027-01', '2026-12-15').some((b) => b.bill.name === 'Academia'));
  s2.bills.push({ id: 'b4', name: 'Dia31', amountCents: 1000, dueDay: 31, categoryId: 'outros', startMonth: '2027-01', endMonth: null });
  eq(M.billsForMonth(s2, '2027-02', '2027-01-05').find((b) => b.bill.id === 'b4').dueDate, '2027-02-28');
}

// 4. Rollover to Gasto imediato
{
  const s = fixture();
  eq(M.boxBalance(s, 'imediato', '2026-12-20'), 10000);
  eq(M.boxBalance(s, 'imediato', '2027-01-05'), 180000);
  M.monthData(s, '2026-12').boxMoves.push({ id: 'm2', boxId: 'viagem', type: 'retirar-mes', amountCents: 20000, date: '2026-12-16' });
  eq(M.boxBalance(s, 'imediato', '2027-01-05'), 200000);
  eq(M.boxBalance(s, 'viagem', '2027-01-05'), 80000);
  eq(M.monthSummary(s, '2026-12', '2026-12-15').saldoAtualCents, 190000);
  M.monthData(s, '2026-12').boxMoves.push({ id: 'm3', boxId: 'viagem', type: 'retirar-gasto', amountCents: 5000, name: 'Presente', categoryId: 'lazer', date: '2026-12-18' });
  eq(M.monthSummary(s, '2026-12', '2026-12-15').saldoAtualCents, 190000);
  eq(M.boxBalance(s, 'viagem', '2027-01-05'), 75000);
  ok(M.boxHistory(s, 'imediato', '2027-01-05').some((r) => r.type === 'virada' && r.ym === '2026-12'));

  const d = fixture();
  M.monthData(d, '2026-12').expenses.push({ id: 'e9', name: 'Extra', amountCents: 300000, categoryId: 'lazer', date: '2026-12-14' });
  eq(M.boxBalance(d, 'imediato', '2027-01-05'), -120000);
}

// 5. PM and realized profit
const a = { id: 'a1', cls: 'ACOES', ticker: 'AAA3', trades: [] };
M.addTrade(a, { type: 'compra', qty: 10, priceCents: 1000, ym: '2026-12' });
M.addTrade(a, { type: 'compra', qty: 5, priceCents: 1300, ym: '2026-12' });
let r = M.replayAsset(a);
eq(r.qty, 15);
eq(r.costCents, 16500);
eq(r.pmCents, 1100);
M.addTrade(a, { type: 'venda', qty: 6, priceCents: 1200, ym: '2026-12' });
r = M.replayAsset(a);
eq(r.trades[2].realizedCents, 600);
eq(r.qty, 9);
eq(r.pmCents, 1100);
M.addTrade(a, { type: 'venda', qty: 9, priceCents: 1000, ym: '2026-12' });
r = M.replayAsset(a);
eq(r.trades[3].realizedCents, -900);
eq(r.qty, 0);
eq(r.costCents, 0);
{
  const len = a.trades.length;
  throws(() => M.addTrade(a, { type: 'venda', qty: 1, priceCents: 1000, ym: '2026-12' }));
  eq(a.trades.length, len);
  throws(() => M.addTrade(a, { type: 'compra', qty: 0, priceCents: 1000, ym: '2026-12' }));
  throws(() => M.addTrade(a, { type: 'compra', qty: 1, priceCents: 1.5, ym: '2026-12' }));
  eq(a.trades.length, len);
}
const b = { id: 'a2', cls: 'ETF', ticker: 'BBB11', trades: [] };
M.addTrade(b, { type: 'inicial', qty: 100, priceCents: 2550, ym: '2026-11' });
M.addTrade(b, { type: 'venda', qty: 100, priceCents: 2500, ym: '2026-12' });
eq(M.replayAsset(b).trades[1].realizedCents, -5000);
{
  const st = M.newState();
  st.assets = [a, b];
  const sales = M.monthSales(st, '2026-12');
  eq(sales.byClass.ACOES.soldCents, 16200);
  eq(sales.byClass.ACOES.realizedCents, -300);
  eq(sales.byClass.ETF.soldCents, 250000);
  eq(sales.byClass.ETF.realizedCents, -5000);
  eq(sales.byClass.FII.soldCents, 0);
  eq(sales.soldCents, 266200);
  eq(M.monthSales(st, '2026-11').soldCents, 0);
}

// 6. Others
eq(M.fixedBalance({ moves: [
  { type: 'inicial', amountCents: 100000 }, { type: 'aplicacao', amountCents: 50000 }, { type: 'resgate', amountCents: 30000 },
] }), 120000);
{
  const st = M.newState();
  st.assets = [{ id: 'f', cls: 'FII', ticker: 'HGLG11', trades: [] }];
  M.addTrade(st.assets[0], { type: 'compra', qty: 10, priceCents: 1000, ym: '2026-12' });
  st.fixedIncome = [{ id: 'r', name: 'CDB', maturity: '', moves: [
    { id: 'x', type: 'inicial', amountCents: 100000, ym: '2026-12' },
    { id: 'y', type: 'aplicacao', amountCents: 50000, ym: '2026-12' },
    { id: 'z', type: 'resgate', amountCents: 30000, ym: '2026-12' },
  ] }];
  const ct = M.classTotals(st);
  eq(ct.FII, 10000);
  eq(ct.ACOES, 0);
  eq(ct.ETF, 0);
  eq(ct.RF, 120000);
  eq(ct.total, 130000);
}
{
  const s = fixture();
  const csv = M.yearCsv(s, 2026, '2027-01-05');
  const lines = csv.split('\r\n');
  eq(lines[0], 'Categoria;Jan;Fev;Mar;Abr;Mai;Jun;Jul;Ago;Set;Out;Nov;Dez;Total');
  const moradia = lines.find((l) => l.startsWith('Moradia;'));
  ok(moradia.endsWith(';1500,00;1500,00'));
  const y = M.yearSummary(s, 2026, '2027-01-05');
  eq(y.byCategory.moradia[11], 150000);
  eq(y.expensesByMonth[11], 230000);
  eq(y.incomeByMonth[11], 500000);
  eq(y.monthsElapsed, 1);
  eq(M.yearSummary(M.newState(), 2026, '2027-01-05').monthsElapsed, 1);
  ok(M.yearCsv(M.newState(), 2026, '2027-01-05').includes('Sobra;0,00'));

  // Imported history before startMonth: opens, counts in the average, leaves boxes alone.
  const h = fixture();
  const imediatoBefore = M.boxBalance(h, 'imediato', '2027-01-05');
  eq(M.firstMonth(h), '2026-12');
  M.monthData(h, '2026-09');
  eq(M.firstMonth(h), '2026-12');
  M.monthData(h, '2026-10').incomes.push({ id: 'x', kind: 'outro', name: 'Salário', amountCents: 400000, date: '2026-09-30' });
  M.monthData(h, '2026-10').expenses.push({ id: 'y', name: 'Cartão', amountCents: 100000, categoryId: 'cartao', date: '2026-10-01' });
  eq(M.firstMonth(h), '2026-10');
  eq(M.boxBalance(h, 'imediato', '2027-01-05'), imediatoBefore);
  const yh = M.yearSummary(h, 2026, '2027-01-05');
  eq(yh.monthsElapsed, 3);
  eq(yh.incomeByMonth[9], 400000);
  eq(yh.expensesByMonth[9], 100000);
  eq(M.monthSummary(h, '2026-10', '2027-01-05').closed, false);
  eq(M.monthSummary(h, '2026-10', '2027-01-05').rolloverCents, 0);

  ok(M.searchEntries(s, 'alugu').some((e) => e.kind === 'conta' && e.name === 'Aluguel'));
  eq(M.searchEntries(s, '').length, 0);
  const st = fixture();
  M.monthData(st, '2026-12').expenses.push({ id: 'x', name: 'Plano de Saúde', amountCents: 10000, categoryId: 'saude', date: '2026-12-03' });
  ok(M.searchEntries(st, 'SAUDE').some((e) => e.name === 'Plano de Saúde'));
  ok(M.nameSuggestions(st).includes('Plano de Saúde'));

  M.deleteCategory(st, 'cartao');
  eq(M.monthData(st, '2026-12').expenses[0].categoryId, 'outros');
  ok(!st.categories.some((c) => c.id === 'cartao'));
  throws(() => M.deleteCategory(st, 'outros'));
}
{
  const s = fixture();
  deq(M.migrate(JSON.parse(JSON.stringify(s))), s);
  throws(() => M.migrate({}));
  throws(() => M.migrate({ version: 1, categories: [], bills: [], boxes: [], assets: [], fixedIncome: [], months: [] }));
}
{
  ok(/^\d{4}-\d{2}-\d{2}$/.test(M.todayISO()));
  ok(M.uid() !== M.uid());
  eq(M.addMonths('2026-12', 1), '2027-01');
  eq(M.addMonths('2027-01', -1), '2026-12');
  eq(M.monthLabel('2026-12'), 'dezembro de 2026');
  eq(M.monthShort('2026-12'), 'dez/26');
  eq(M.lastDayOfMonth('2027-02'), 28);
  eq(M.daysBetween('2026-12-15', '2026-12-20'), 5);
}

// Investments import fixtures (fake tickers and round values only).
function invFile(extra) {
  return Object.assign({
    kind: 'midas-investimentos', version: 1, asOf: '2026-12-20', coverage: { from: '2026-01-01', to: '2026-12-31' },
    assets: [
      { ticker: 'AAA3', cls: 'ACOES', name: 'Alfa ON', about: 'Empresa fictícia', position: { qty: 100, avgCents: 1000, approx: false },
        quote: { priceCents: 1200, date: '2026-12-19' }, estMonthlyCents: 500, ops: [{ date: '2026-03-01', side: 'compra', qty: 100, cents: 100000 }],
        income: { before: null, events: [{ date: '2026-06-10', kind: 'dividendo', qty: 100, cents: 4000 }] } },
      { ticker: 'BBB11', cls: 'FII', name: 'Beta FII', about: '', position: { qty: 0, avgCents: 0, approx: false }, quote: null, estMonthlyCents: null,
        ops: [], income: { before: null, events: [] } },
    ],
    fixedIncome: [{ name: 'CDB Exemplo 2030', about: 'Renda fixa fictícia', position: { appliedCents: 50000 }, quote: null, estMonthlyCents: 300,
      income: { before: null, events: [] } }],
    incomeHist: { '2026-06': { ACOES: 4000 } },
  }, extra);
}
function oneAsset(over) {
  return invFile({ assets: [Object.assign({ ticker: 'AAA3', cls: 'ACOES', position: { qty: 0, avgCents: 0, approx: false } }, over)], fixedIncome: [], incomeHist: {} });
}
{
  const old = JSON.parse(JSON.stringify(fixture()));
  delete old.incomeHist;
  delete old.investInfo;
  old.assets = [{ id: 'a1', cls: 'ACOES', ticker: 'AAA3', trades: [] }];
  const mg = M.migrate(old);
  deq(mg.incomeHist, {});
  eq(mg.investInfo, null);
  deq(mg.assets[0].income, { before: null, events: [] });
  eq(mg.assets[0].name, '');
  eq(mg.assets[0].estMonthlyCents, null);
  eq(M.invKey('Título Fictício+ 2099'), 'TITULOFICTICIO2099');
  eq(M.invKey(' aaa3 '), 'AAA3');
}
{
  const r1 = M.mergeInvestments(fixture(), invFile());
  deq(r1.report.created, ['AAA3', 'BBB11', 'CDB Exemplo 2030']);
  eq(r1.report.events, 1);
  const r2 = M.mergeInvestments(r1.state, invFile());
  deq(r2.state, r1.state);
  deq(r2.report.kept, ['AAA3', 'BBB11', 'CDB Exemplo 2030']);
  deq(r2.report.untouched, []);
}
{
  const st0 = fixture();
  st0.assets = [{ id: 'keep', cls: 'ACOES', ticker: 'aaa3', trades: [{ id: 't1', type: 'inicial', qty: 100, priceCents: 1000, ym: '2026-01' }] }];
  const r = M.mergeInvestments(st0, invFile());
  eq(r.state.assets.filter((a) => M.invKey(a.ticker) === 'AAA3').length, 1);
  eq(r.state.assets[0].id, 'keep');
  deq(r.state.assets[0].trades, st0.assets[0].trades);
  deq(r.report.kept, ['AAA3']);
}
{
  const st0 = fixture();
  const pick = (s) => ({ salary: s.salary, bills: s.bills, months: s.months, categories: s.categories, boxes: s.boxes, setupDone: s.setupDone, startMonth: s.startMonth });
  const before = JSON.stringify(st0);
  const r = M.mergeInvestments(st0, invFile());
  deq(pick(r.state), pick(st0));
  eq(JSON.stringify(st0), before);
}
{
  const r1 = M.mergeInvestments(fixture(), invFile());
  M.addTrade(r1.state.assets[0], { type: 'compra', qty: 10, priceCents: 1100, ym: '2026-12' });
  const r2 = M.mergeInvestments(r1.state, invFile());
  eq(r2.state.assets[0].trades.length, 2);
  eq(M.replayAsset(r2.state.assets[0]).qty, 110);
}
{
  const lumpFile = (events) => oneAsset({ income: { before: { from: '2026-01-01', until: '2026-06-30', cents: 10000 }, events } });
  const r1 = M.mergeInvestments(fixture(), lumpFile([{ date: '2026-03-10', kind: 'dividendo', qty: 1, cents: 4000 }]));
  eq(M.holdings(r1.state)[0].totalCents, 10000);
  eq(M.holdings(r1.state)[0].restCents, 6000);
  const r2 = M.mergeInvestments(r1.state, lumpFile([{ date: '2026-03-10', kind: 'dividendo', qty: 1, cents: 4000 }, { date: '2026-05-10', kind: 'dividendo', qty: 1, cents: 6000 }]));
  eq(M.holdings(r2.state)[0].totalCents, 10000);
  eq(M.holdings(r2.state)[0].restCents, 0);
}
{
  const ev = { date: '2026-06-10', kind: 'dividendo', qty: 100, cents: 4000 };
  const r = M.mergeInvestments(fixture(), oneAsset({ income: { before: null, events: [ev, Object.assign({}, ev)] } }));
  eq(M.holdings(r.state)[0].totalCents, 8000);
}
{
  const r1 = M.mergeInvestments(fixture(), oneAsset({ ops: [{ date: '2026-12-15', side: 'compra', qty: 10, cents: null, prov: true }] }));
  deq(r1.state.assets[0].ops, [{ date: '2026-12-15', side: 'compra', qty: 10, cents: null, prov: true }]);
  const r2 = M.mergeInvestments(r1.state, oneAsset({ ops: [{ date: '2026-12-15', side: 'compra', qty: 10, cents: 1000 }] }));
  deq(r2.state.assets[0].ops, [{ date: '2026-12-15', side: 'compra', qty: 10, cents: 1000 }]);
}
{
  const r1 = M.mergeInvestments(fixture(), invFile());
  const snap = JSON.stringify(r1.state);
  throws(() => M.mergeInvestments(r1.state, invFile({ asOf: '2026-12-01' })));
  throws(() => M.mergeInvestments(r1.state, invFile({ kind: 'outro' })));
  throws(() => M.mergeInvestments(r1.state, invFile({ coverage: { from: '2026-12-31', to: '2026-01-01' } })));
  throws(() => M.mergeInvestments(r1.state, oneAsset({ position: { qty: -1, avgCents: 0, approx: false } })));
  throws(() => M.mergeInvestments(r1.state, oneAsset({ income: { before: null, events: [{ date: '2027-01-05', kind: 'x', qty: 1, cents: 1 }] } })));
  eq(JSON.stringify(r1.state), snap);
}
{
  const a0 = invFile().assets[0];
  throws(() => M.mergeInvestments(fixture(), invFile({ assets: [a0, Object.assign({}, a0, { ticker: 'aaa3' })], fixedIncome: [] })));
}
{
  const st0 = fixture();
  st0.assets = [{ id: 'x1', cls: 'ACOES', ticker: 'AAA3', trades: [] }, { id: 'x2', cls: 'ACOES', ticker: 'aaa3', trades: [] }];
  const r = M.mergeInvestments(st0, oneAsset({ position: { qty: 10, avgCents: 500, approx: false } }));
  eq(r.state.assets.filter((a) => M.invKey(a.ticker) === 'AAA3').length, 1);
  deq(r.report.replaced, [{ label: 'AAA3', from: 0, to: 10 }]);
}
{
  const r = M.mergeInvestments(fixture(), invFile());
  const hs = M.holdings(r.state);
  const bbb = hs.find((h) => h.key === 'BBB11');
  eq(bbb.sold, true);
  eq(bbb.gainCents, null);
  eq(bbb.gainPct, null);
  const aaa = hs.find((h) => h.key === 'AAA3');
  eq(aaa.gainCents, 20000);
  eq(aaa.returnPct, 4);
}
{
  const r = M.mergeInvestments(fixture(), invFile());
  const pm = M.portfolioIncomeByMonth(r.state, '2026-06', '2026-06');
  eq(pm[0].ACOES, 4000);
  eq(pm[0].total, 4000);
}
{
  const r = M.mergeInvestments(fixture(), invFile());
  deq(M.migrate(JSON.parse(JSON.stringify(r.state))), r.state);
}
{
  const s = fixture();
  const tot = (arr) => arr.reduce((x, y) => x + y, 0);
  const ys = M.yearSummary(s, 2026, '2026-12-20');
  const ps = M.periodSummary(s, ys.months, '2026-12-20');
  eq(ps.expensesCents, tot(ys.expensesByMonth));
  eq(ps.incomeCents, tot(ys.incomeByMonth));
  deq(M.periodMonths('2027-02', '3'), { months: ['2026-12', '2027-01', '2027-02'], prev: ['2026-09', '2026-10', '2026-11'] });
  deq(M.periodMonths('2027-01', 'mes'), { months: ['2027-01'], prev: ['2026-12'] });
  eq(M.periodMonths('2027-02', 'ano').prev[0], '2026-01');
}

{
  const pre = [{ date: '2025-02-15', kind: 'juros', qty: 1, cents: 100 }];
  const r1 = M.mergeInvestments(fixture(), oneAsset({ income: { from: '2025-02-15', before: null, events: pre.concat([{ date: '2026-06-10', kind: 'dividendo', qty: 1, cents: 200 }]) } }));
  eq(r1.state.assets[0].income.events.length, 2);
  const r2 = M.mergeInvestments(r1.state, oneAsset({ income: { before: null, events: [{ date: '2026-06-10', kind: 'dividendo', qty: 1, cents: 200 }] } }));
  deq(r2.state.assets[0].income.events, [{ date: '2025-02-15', kind: 'juros', qty: 1, cents: 100 }, { date: '2026-06-10', kind: 'dividendo', qty: 1, cents: 200 }]);
  const r3 = M.mergeInvestments(fixture(), oneAsset({ income: { from: '2025-02-15', before: null, events: pre.concat([{ date: '2026-06-10', kind: 'dividendo', qty: 1, cents: 200 }]) } }));
  deq(M.mergeInvestments(r3.state, oneAsset({ income: { from: '2025-02-15', before: null, events: pre.concat([{ date: '2026-06-10', kind: 'dividendo', qty: 1, cents: 200 }]) } })).state, r3.state);
}
{
  const file = oneAsset({ income: { from: '2025-02-15', before: null, events: [{ date: '2025-02-15', kind: 'juros', qty: 1, cents: 100 }] } });
  const r1 = M.mergeInvestments(fixture(), file);
  deq(M.mergeInvestments(r1.state, file).state, r1.state);
  const before = JSON.parse(JSON.stringify(r1.state));
  throws(() => M.mergeInvestments(r1.state, oneAsset({ income: { from: '2026-01-01', before: null, events: [{ date: '2025-12-31', kind: 'juros', qty: 1, cents: 100 }] } })));
  deq(r1.state, before);
  throws(() => M.mergeInvestments(r1.state, oneAsset({ income: { from: '2026-02-30', before: null, events: [] } })));
  throws(() => M.mergeInvestments(r1.state, oneAsset({ income: { from: '2027-01-01', before: null, events: [] } })));
  throws(() => M.mergeInvestments(r1.state, oneAsset({ income: { before: null, events: [{ date: '2026-06-10', kind: 'dividendo', qty: 0, cents: 100 }] } })));
  deq(r1.state, before);
}
{
  const r = M.mergeInvestments(fixture(), invFile({ assets: [], fixedIncome: [{ name: 'CDB Exemplo 2031', about: '', position: { appliedCents: 1000 }, quote: null, estMonthlyCents: null,
    income: { from: '2025-02-15', before: null, events: [{ date: '2025-08-15', kind: 'juros', qty: 0, cents: 50 }] } }] }));
  eq(r.state.fixedIncome.find((f) => f.name === 'CDB Exemplo 2031').income.events.length, 1);
}
{
  // holdings made in the UI have the same fields as migrated ones (the Investimentos page reads them)
  const a = M.newAsset('ETF', 'CCC11');
  deq([a.ticker, a.cls, a.trades, a.ops, a.name, a.about, a.quote, a.snap, a.income], ['CCC11', 'ETF', [], [], '', '', null, null, { before: null, events: [] }]);
  const f = M.newFixed('CDB Exemplo', '');
  deq([f.name, f.maturity, f.moves, f.about, f.income], ['CDB Exemplo', '', [], '', { before: null, events: [] }]);
}

// state saved by the first portfolio panel (made-up data): nothing it showed is lost
{
  const s = M.newState();
  s.assets = [{ id: 'a', cls: 'FII', ticker: 'AAAA11', trades: [{ id: 't', type: 'inicial', qty: 10, priceCents: 1000, ym: '2026-12' }] }];
  s.fixedIncome = [{ id: 'f', name: 'Título', maturity: '', moves: [{ id: 'm', type: 'inicial', amountCents: 5000, ym: '2026-12' }] }];
  s.carteira = { data: '2026-12-20', metaCents: 100000, cot: { AAAA11: 1100 }, renda: { AAAA11: 8.5 }, fi: { f: { ganhoCents: 700, rendaCents: 30 } },
    proventos: [['2026-08', 100, 20, 3]], topAno: [], aportes: [['2026-08', 900], ['2026-10', 111]] };
  const g = M.migrate(s);
  deq(M.holdings(g).map((r) => r.valueCents), [11000, 5700]);
  deq([g.assets[0].estMonthlyCents, g.fixedIncome[0].estMonthlyCents], [85, 30]);
  eq(M.portfolioIncomeByMonth(g, '2026-08', '2026-08')[0].total, 123);
  g.assets[0].quote = { priceCents: 1200, date: '2026-12-22' };
  deq(M.migrate(JSON.parse(JSON.stringify(g))), g);
  g.assets[0].ops = [{ date: '2026-10-05', side: 'compra', qty: 2, cents: 500 }, { date: '2026-10-06', side: 'venda', qty: 1, cents: 200 },
    { date: '2026-10-07', side: 'compra', qty: 1, cents: null, prov: true }];
  deq(M.netBuysByMonth(g, '2026-08', '2026-10'), [{ ym: '2026-08', cents: 900, missing: 0 }, { ym: '2026-09', cents: 0, missing: 0 }, { ym: '2026-10', cents: 300, missing: 1 }]);
}
{ // a quote typed after the file date survives the import
  const f = invFile(), s = M.mergeInvestments(M.newState(), f).state;
  const a = s.assets.find((x) => x.quote);
  a.quote = { priceCents: 4321, date: '2099-01-01' };
  eq(M.mergeInvestments(s, f).state.assets.find((x) => x.ticker === a.ticker).quote.priceCents, 4321);
}

console.log('OK ' + n + ' checks');
