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

// portfolio + importCarteira (made-up data)
{
  const st = M.newState();
  st.salary = { amountCents: 1, startMonth: '2026-12' };
  const file = { tipo: 'midas-carteira', fixedIncome: [],
    assets: [{ id: 'a', cls: 'FII', ticker: 'AAAA11', trades: [{ type: 'inicial', qty: 10, priceCents: 1000, ym: '2026-12' }] }],
    carteira: { cot: { AAAA11: 1100 }, renda: { AAAA11: 8.5 }, proventos: [], topAno: [], aportes: [] } };
  M.importCarteira(st, file);
  const p = M.portfolio(st);
  assert.deepStrictEqual([p.costCents, p.valueCents, p.rendaCents], [10000, 11000, 85]);
  assert.strictEqual(st.salary.amountCents, 1);
  assert.throws(() => M.importCarteira(st, { tipo: 'x' }));
}

console.log('OK ' + n + ' checks');
