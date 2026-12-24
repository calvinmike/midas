// Tabs 'ano' (year table + CSV export) and 'grafico' (period summary, monthly bars, categories). Loads after js/app.js.
(function () {
  var M = window.Money;
  var App = window.App;
  var el = App.ui.el;

  function sumArr(a) { return a.reduce(function (x, v) { return x + v; }, 0); }
  function short(c) { return M.fmt(c).replace('R$ ', ''); }
  function year() { return Number(App.month.slice(0, 4)); }

  // ---------- Ano ----------
  function renderAno(box) {
    var s = App.state, y = year(), t = App.today(), sum = M.yearSummary(s, y, t);
    var expTotal = sumArr(sum.expensesByMonth), incTotal = sumArr(sum.incomeByMonth);

    function row(label, cells, cls) {
      return el('tr', {}, el('td', { text: label }),
        cells.map(function (v) { return el('td', { class: cls ? cls(v) : '', text: short(v) }); }),
        el('td', { class: cls ? cls(sumArr(cells)) : '', text: short(sumArr(cells)) }));
    }
    var cats = s.categories.filter(function (c) { return sum.catTotals[c.id] > 0; });
    var body = cats.map(function (c) { return row(c.name, sum.byCategory[c.id]); });
    if (!cats.length) body.push(el('tr', {}, el('td', { class: 'muted', text: 'Sem despesas' })));
    body.push(row('Total despesas', sum.expensesByMonth));
    body.push(row('Ganhos', sum.incomeByMonth));
    body.push(row('Sobra', sum.incomeByMonth.map(function (v, i) { return v - sum.expensesByMonth[i]; }),
      function (v) { return v < 0 ? 'neg' : 'pos'; }));

    box.appendChild(el('h2', { text: 'Resumo de ' + y }));
    box.appendChild(App.ui.card(
      el('div', { class: 'btn-row' }, el('button', {
        class: 'btn btn-primary', text: 'Baixar Excel',
        onclick: function () {
          App.ui.download('midas-' + y + '.csv', '﻿' + M.yearCsv(s, y, t), 'text/csv;charset=utf-8');
        }
      })),
      el('div', { class: 'muted', text: 'Abre no Excel (CSV)' })));
    box.appendChild(el('div', { class: 'card table-wrap' }, el('table', { class: 'year-table' },
      el('thead', {}, el('tr', {}, el('th', { text: 'Categoria' }),
        sum.months.map(function (ym) {
          return el('th', { onclick: function () { App.goTo('mes', ym); }, text: M.monthShort(ym) });
        }),
        el('th', { text: 'Total' }))),
      el('tbody', {}, body))));
    if (expTotal === 0 && incTotal === 0) box.appendChild(el('div', { class: 'empty', text: 'Sem lançamentos em ' + y }));
  }

  // ---------- Gráfico ----------
  var PERIODS = [
    { value: 'mes', label: 'Mês' }, { value: 3, label: '3 meses' }, { value: 6, label: '6 meses' },
    { value: 12, label: '12 meses' }, { value: 'ano', label: 'Ano' }
  ];
  var period = 'mes';
  function dmy(iso) { return iso.split('-').reverse().join('/'); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function renderGrafico(box) {
    var s = App.state, t = App.today(), kind = period, anchor = App.month;
    var pm = M.periodMonths(anchor, kind);
    var cur = M.periodSummary(s, pm.months, t), prev = M.periodSummary(s, pm.prev, t);
    var isMes = kind === 'mes', cycle = App.currentYm();
    var title = isMes ? cap(M.monthLabel(anchor)) : kind === 'ano' ? anchor.slice(0, 4)
      : M.monthShort(pm.months[0]) + ' a ' + M.monthShort(pm.months[pm.months.length - 1]);
    var prevName = isMes ? M.monthLabel(pm.prev[0]) : kind === 'ano' ? pm.prev[0].slice(0, 4)
      : M.monthShort(pm.prev[0]) + ' a ' + M.monthShort(pm.prev[pm.prev.length - 1]);
    var prevShort = isMes ? M.monthShort(pm.prev[0]) : prevName;

    var hero = [
      el('div', { class: 'muted', text: title }),
      el('div', { class: 'big-number', text: M.fmt(cur.expensesCents) }),
      el('div', { class: 'hero-line', text: 'Entrou ' + M.fmt(cur.incomeCents) + ' · ' +
        (cur.leftoverCents < 0 ? 'Faltou ' + M.fmt(-cur.leftoverCents) : 'Sobrou ' + M.fmt(cur.leftoverCents)) })
    ];
    if (prev.hasData) {
      var diff = cur.expensesCents - prev.expensesCents;
      hero.push(el('div', { class: 'muted', text: diff === 0 ? 'Igual a ' + prevName
        : M.fmt(Math.abs(diff)) + (diff > 0 ? ' a mais' : ' a menos') + ' que em ' + prevName }));
    } else {
      hero.push(el('div', { class: 'muted', text: 'Sem dados de ' + prevName + ' para comparar' }));
    }
    if (pm.months.indexOf(cycle) >= 0) hero.push(el('div', { class: 'muted', text: 'Período em andamento' }));
    if (isMes) {
      var falta = M.monthSummary(s, anchor, t).faltaPagarCents;
      if (falta > 0) hero.push(el('div', { class: 'muted', text: 'Ainda falta pagar ' + M.fmt(falta) + ' em contas' }));
    }
    box.appendChild(App.ui.chips(PERIODS, kind, function (v) { period = v; App.render(); }));
    box.appendChild(el('div', { class: 'card card-hero' }, hero));

    if (!isMes) {
      var items = cur.byMonth.filter(function (b) { return b.ym >= M.firstMonth(s) && (b.expensesCents > 0 || b.ym <= cycle); })
        .map(function (b) {
          return { label: M.monthShort(b.ym), title: M.monthLabel(b.ym), cents: b.expensesCents,
            onClick: function () { period = 'mes'; App.month = b.ym; App.render(); } };
        });
      if (items.length) box.appendChild(App.ui.section('Gastos por mês', App.ui.barChart({ items: items, label: 'Gastos por mês' })));
    }

    var body;
    if (!cur.cats.length) {
      body = el('div', { class: 'empty', text: 'Sem gastos neste período' });
    } else {
      var max = cur.cats[0].cents;
      body = el('div', { class: 'card' }, cur.cats.map(function (c) {
        var pc = prev.cats.filter(function (x) { return x.id === c.id; })[0], cmp = '';
        if (prev.hasData) {
          if (!pc) cmp = ' · novo neste período';
          else if (c.cents === pc.cents) cmp = ' · igual a ' + prevShort;
          else cmp = ' · ' + M.fmt(Math.abs(c.cents - pc.cents)) + (c.cents > pc.cents ? ' a mais' : ' a menos') + ' que em ' + prevShort;
        }
        return el('button', { class: 'cat-row', type: 'button', onclick: function () {
          App.ui.sheet({ title: c.name, children: [
            el('div', { class: 'big-number', text: M.fmt(c.cents) }),
            prev.hasData ? el('div', { class: 'muted', text: 'Em ' + prevName + ': ' + M.fmt(pc ? pc.cents : 0) }) : null,
            cur.entries.filter(function (e) { return e.catId === c.id; }).map(function (e) {
              return el('div', { class: 'row' },
                el('div', { class: 'row-main' }, el('div', { class: 'row-title', text: e.name }), el('div', { class: 'row-sub', text: dmy(e.date) })),
                el('div', { class: 'row-amount', text: M.fmt(e.cents) }));
            })
          ] });
        } },
          el('div', { class: 'cat-line' }, el('span', { text: c.name }), el('span', { class: 'row-amount', text: M.fmt(c.cents) })),
          el('div', { class: 'cat-track' }, el('div', { class: 'cat-bar', style: 'width:' + (c.cents * 100 / max) + '%' })),
          el('div', { class: 'row-sub', text: Math.round(c.cents * 100 / cur.expensesCents) + '% dos gastos' + cmp }));
      }));
    }
    box.appendChild(App.ui.section('Para onde foi', body));
  }

  App.registerTab('ano', renderAno);
  App.registerTab('grafico', renderGrafico);
})();
