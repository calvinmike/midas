// Tabs 'ano' (year table + CSV export) and 'grafico' (donut, ranking, monthly bars). Loads after js/app.js.
(function () {
  var M = window.Money;
  var App = window.App;
  var el = App.ui.el;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  function svg(tag, attrs, style) {
    var n = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (style) n.setAttribute('style', style);
    return n;
  }
  function svgText(x, y, size, bold, str) {
    var t = svg('text', { x: x, y: y, 'text-anchor': 'middle', 'font-size': size, 'font-weight': bold ? 700 : 400 });
    t.textContent = str;
    return t;
  }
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
  function renderGrafico(box) {
    var s = App.state, y = year(), sum = M.yearSummary(s, y, App.today());
    var total = sumArr(sum.expensesByMonth);
    var cats = s.categories.filter(function (c) { return sum.catTotals[c.id] > 0; })
      .sort(function (a, b) { return sum.catTotals[b.id] - sum.catTotals[a.id]; });
    var colour = function (i) { return 'var(--c' + ((i % 10) + 1) + ')'; };

    box.appendChild(el('h2', { text: 'Despesas por categoria em ' + y }));
    if (total === 0) {
      box.appendChild(el('div', { class: 'empty', text: 'Sem despesas em ' + y }));
    } else {
      // dash = share of the circle; circumference = 2*PI*R
      var R = 15.9155, C = 2 * Math.PI * R, acc = 0;
      var donut = svg('svg', { class: 'chart', viewBox: '0 0 42 42', role: 'img', 'aria-label': 'Despesas por categoria' });
      cats.forEach(function (c, i) {
        var len = sum.catTotals[c.id] / total * C;
        donut.appendChild(svg('circle', {
          cx: 21, cy: 21, r: R, 'stroke-width': 6,
          'stroke-dasharray': len + ' ' + (C - len),
          'stroke-dashoffset': C / 4 - acc
        }, 'stroke:' + colour(i)));
        acc += len;
      });
      donut.appendChild(svgText(21, 19.5, 2.5, false, 'Total'));
      donut.appendChild(svgText(21, 23.5, 3, true, short(total)));
      box.appendChild(el('div', { class: 'card' }, donut));

      box.appendChild(App.ui.section('Ranking', el('div', { class: 'card' }, cats.map(function (c, i) {
        var v = sum.catTotals[c.id];
        var pct = (v * 100 / total).toFixed(1).replace('.', ',');
        return el('div', { class: 'legend-item' },
          el('span', { class: 'swatch', style: 'background:' + colour(i) }),
          el('div', { class: 'row-main' },
            el('div', { class: 'row-title', text: c.name }),
            el('div', { class: 'row-sub', text: pct + '% do ano · média/mês ' + M.fmt(Math.round(v / sum.monthsElapsed)) + ' · ' + sum.catCounts[c.id] + ' lançamentos' })),
          el('div', { class: 'row-amount', text: M.fmt(v) }));
      }))));
    }

    var maxV = Math.max.apply(null, sum.incomeByMonth.concat(sum.expensesByMonth));
    var bars;
    if (maxV === 0) {
      bars = el('div', { class: 'empty', text: 'Sem lançamentos neste ano' });
    } else {
      bars = svg('svg', { class: 'chart', viewBox: '0 0 240 124', role: 'img', 'aria-label': 'Ganhos e despesas por mês' });
      bars.setAttribute('style', 'width:100%;height:auto');
      sum.months.forEach(function (ym, i) {
        var hi = sum.incomeByMonth[i] / maxV * 100, he = sum.expensesByMonth[i] / maxV * 100;
        bars.appendChild(svg('rect', { x: i * 20 + 2, y: 100 - hi, width: 8, height: hi }, 'fill:var(--green)'));
        bars.appendChild(svg('rect', { x: i * 20 + 10, y: 100 - he, width: 8, height: he }, 'fill:var(--red)'));
        bars.appendChild(svgText(i * 20 + 10, 116, 7, false, M.MONTH_NAMES[i].slice(0, 3)));
      });
      bars = el('div', { class: 'card' }, bars,
        el('div', { class: 'muted', text: 'Verde = ganhos, vermelho = despesas' }));
    }
    box.appendChild(App.ui.section('Ganhos × despesas', bars));
  }

  App.registerTab('ano', renderAno);
  App.registerTab('grafico', renderGrafico);
})();
