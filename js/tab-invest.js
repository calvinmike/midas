// Tab Investimentos: ativos (FII/Ações/ETF) with PM read from Money.replayAsset, renda fixa, vendas do mês. Registers 'invest'.
(function () {
  'use strict';
  var M = function () { return window.Money; };
  var el = App.ui.el;
  var CLASSES = [['FII', 'Fundos imobiliários'], ['ACOES', 'Ações'], ['ETF', 'ETF']];
  var TRADE_LABEL = { inicial: 'Inicial', compra: 'Compra', venda: 'Venda' };
  var FI_LABEL = { inicial: 'Inicial', aplicacao: 'Aplicação', resgate: 'Resgate' };

  function dmy(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4); }
  function signClass(c) { return c < 0 ? 'neg' : 'pos'; }

  // Detail sheet: children are nodes; closed with App.ui.close.
  function sheet(title, children) {
    var root = document.getElementById('sheet-root');
    var backdrop = el('div', { class: 'sheet-backdrop', onclick: function (e) { if (e.target === backdrop) App.ui.close(); } },
      el('div', { class: 'sheet' }, el('h2', { text: title }), children,
        el('div', { class: 'btn-row' }, el('button', { class: 'btn btn-ghost', text: 'Fechar', onclick: App.ui.close }))));
    root.textContent = '';
    root.appendChild(backdrop);
  }

  // ---------- assets ----------
  function tradeForm(a, type) {
    App.ui.form({
      title: (type === 'compra' ? 'Comprar ' : 'Vender ') + a.ticker,
      fields: [
        { name: 'qty', label: 'Cotas', type: 'number', required: true },
        { name: 'price', label: 'Preço por cota', type: 'money', required: true }
      ],
      submitText: type === 'compra' ? 'Comprar' : 'Vender',
      onSubmit: function (v) {
        var t;
        try { t = M().addTrade(a, { type: type, qty: v.qty, priceCents: v.price, ym: App.month }); }
        catch (e) { return e.message; }
        if (type === 'venda') {
          var r = M().replayAsset(a).trades.find(function (x) { return x.id === t.id; });
          App.ui.toast(r.realizedCents >= 0 ? 'Lucro realizado: ' + M().fmt(r.realizedCents)
            : 'Prejuízo realizado: ' + M().fmt(-r.realizedCents));
        }
        App.save();
      }
    });
  }

  function deleteTrade(a, t) {
    if (!App.ui.confirm('Apagar este lançamento?')) return;
    var i = a.trades.findIndex(function (x) { return x.id === t.id; });
    var orig = a.trades[i];
    a.trades.splice(i, 1);
    try { M().replayAsset(a); }
    catch (e) { a.trades.splice(i, 0, orig); return App.ui.toast(e.message); }
    App.save();
    assetSheet(a);
  }

  function deleteAsset(a) {
    if (!App.ui.confirm('Apagar ' + a.ticker + ' e todos os seus lançamentos?')) return;
    var s = App.state;
    s.assets.splice(s.assets.indexOf(a), 1);
    App.ui.close();
    App.save();
  }

  function assetSheet(a) {
    var rp = M().replayAsset(a);
    var trades = rp.trades.map(function (t) {
      var venda = t.type === 'venda';
      return App.ui.row({
        title: TRADE_LABEL[t.type],
        sub: t.qty + ' × ' + M().fmt(t.priceCents) + ' · ' + M().monthShort(t.ym),
        cents: venda ? t.realizedCents : null,
        amountClass: venda ? signClass(t.realizedCents) : '',
        right: el('button', { class: 'btn btn-small btn-danger', text: 'Apagar', onclick: function () { deleteTrade(a, t); } })
      });
    });
    sheet(a.ticker, [
      el('div', { class: 'muted', text: rp.qty + ' cotas · PM ' + M().fmt(rp.pmCents) }),
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn btn-primary', text: 'Comprar', onclick: function () { tradeForm(a, 'compra'); } }),
        el('button', { class: 'btn btn-ghost', text: 'Vender', onclick: function () { tradeForm(a, 'venda'); } }),
        App.state.carteira ? el('button', { class: 'btn btn-ghost', text: 'Cotação', onclick: function () { quoteForm(a); } }) : null),
      el('h3', { class: 'section-title', text: 'Lançamentos' }),
      trades,
      el('button', { class: 'btn btn-danger', text: 'Apagar ativo', onclick: function () { deleteAsset(a); } })
    ]);
  }

  function assetForm() {
    App.ui.form({
      title: 'Novo ativo',
      fields: [
        { name: 'cls', label: 'Classe', type: 'select', value: 'FII', options: [
          { value: 'FII', label: 'Fundo imobiliário (FII)' },
          { value: 'ACOES', label: 'Ações' },
          { value: 'ETF', label: 'ETF' }
        ] },
        { name: 'ticker', label: 'Ticker', type: 'text', required: true, placeholder: 'Ex.: HGLG11' },
        { name: 'qty', label: 'Cotas', type: 'number', required: true },
        { name: 'pm', label: 'Preço médio por cota', type: 'money', required: true }
      ],
      submitText: 'Salvar',
      onSubmit: function (v) {
        var a = { id: M().uid(), cls: v.cls, ticker: v.ticker.toUpperCase(), trades: [] };
        try { M().addTrade(a, { type: 'inicial', qty: v.qty, priceCents: v.pm, ym: App.month }); }
        catch (e) { return e.message; }
        App.state.assets.push(a);
        App.save();
      }
    });
  }

  // ---------- renda fixa ----------
  function fixedForm(fi, type) {
    App.ui.form({
      title: (type === 'aplicacao' ? 'Aplicar em ' : 'Resgatar de ') + fi.name,
      fields: [{ name: 'amount', label: 'Valor', type: 'money', required: true }],
      submitText: type === 'aplicacao' ? 'Aplicar' : 'Resgatar',
      onSubmit: function (v) {
        if (!(v.amount > 0)) return 'Valor deve ser maior que zero';
        if (type === 'resgate' && v.amount > M().fixedBalance(fi)) return 'Resgate maior que o saldo';
        fi.moves.push({ id: M().uid(), type: type, amountCents: v.amount, ym: App.month });
        App.save();
      }
    });
  }

  function deleteFixedMove(fi, mv) {
    if (!App.ui.confirm('Apagar este movimento?')) return;
    fi.moves.splice(fi.moves.indexOf(mv), 1);
    if (M().fixedBalance(fi) < 0) {
      fi.moves.push(mv); // restore: balance would go negative
      return App.ui.toast('Saldo ficaria negativo');
    }
    App.save();
    fixedSheet(fi);
  }

  function deleteFixed(fi) {
    if (!App.ui.confirm('Apagar ' + fi.name + '?')) return;
    var s = App.state;
    s.fixedIncome.splice(s.fixedIncome.indexOf(fi), 1);
    App.ui.close();
    App.save();
  }

  function fixedSheet(fi) {
    var moves = fi.moves.map(function (mv) {
      return App.ui.row({
        title: FI_LABEL[mv.type],
        sub: M().monthShort(mv.ym),
        cents: mv.amountCents,
        right: el('button', { class: 'btn btn-small btn-danger', text: 'Apagar', onclick: function () { deleteFixedMove(fi, mv); } })
      });
    });
    sheet(fi.name, [
      el('div', { class: 'muted', text: 'Saldo ' + M().fmt(M().fixedBalance(fi)) }),
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn btn-primary', text: 'Aplicar', onclick: function () { fixedForm(fi, 'aplicacao'); } }),
        el('button', { class: 'btn btn-ghost', text: 'Resgatar', onclick: function () { fixedForm(fi, 'resgate'); } })),
      el('h3', { class: 'section-title', text: 'Movimentos' }),
      moves,
      el('button', { class: 'btn btn-danger', text: 'Apagar', onclick: function () { deleteFixed(fi); } })
    ]);
  }

  function fixedNewForm() {
    App.ui.form({
      title: 'Nova renda fixa',
      fields: [
        { name: 'name', label: 'Nome', type: 'text', required: true, placeholder: 'Ex.: CDB banco X' },
        { name: 'amount', label: 'Valor aplicado', type: 'money', required: true },
        // text, not date: a date input would default to today and cannot stay empty
        { name: 'maturity', label: 'Vencimento (opcional)', type: 'text', placeholder: 'AAAA-MM-DD' }
      ],
      submitText: 'Salvar',
      onSubmit: function (v) {
        if (!(v.amount > 0)) return 'Valor deve ser maior que zero';
        if (v.maturity && !/^\d{4}-\d{2}-\d{2}$/.test(v.maturity)) return 'Vencimento inválido';
        App.state.fixedIncome.push({
          id: M().uid(), name: v.name, maturity: v.maturity || '',
          moves: [{ id: M().uid(), type: 'inicial', amountCents: v.amount, ym: App.month }]
        });
        App.save();
      }
    });
  }

  // ---------- painel ----------
  var LABEL = { FII: 'FIIs', ACOES: 'Ações', ETF: 'Exterior', RF: 'Renda fixa', CAIXA: 'Caixa' };
  var COLOR = { FII: 'var(--c1)', ACOES: 'var(--c2)', ETF: 'var(--c4)', RF: 'var(--c3)', CAIXA: 'var(--c9)' };

  function pct(n, signed) { return (signed && n > 0 ? '+' : '') + n.toFixed(1).replace('.', ',') + '%'; }
  function kpi(label, value, sub, cls) {
    return el('div', { class: 'card kpi' }, el('div', { class: 'row-sub', text: label }),
      el('div', { class: 'kpi-value ' + (cls || ''), text: value }), el('div', { class: 'row-sub', text: sub }));
  }
  function hbar(label, value, frac, color) {
    return el('div', { class: 'hbar' }, el('div', { class: 'hbar-top' }, el('span', { text: label }), el('span', { text: value })),
      el('div', { class: 'progress' }, el('span', { style: 'width:' + (frac * 100) + '%;background:' + color })));
  }
  // Stacked columns, last 12 entries of [month, value, value...].
  function columns(data, colors) {
    var last = data.slice(-12);
    var sums = last.map(function (d) { return d.slice(1).reduce(function (a, b) { return a + b; }, 0); });
    var max = Math.max.apply(null, sums.concat(1));
    return el('div', { class: 'cols' }, last.map(function (d, i) {
      var label = M().monthShort(d[0]) + ': ' + M().fmt(sums[i]);
      return el('button', { class: 'col', 'aria-label': label, onclick: function () { App.ui.toast(label); } },
        el('div', { class: 'col-stack' }, d.slice(1).map(function (v, j) {
          return el('span', { style: 'height:' + (Math.max(0, v) / max * 100) + '%;background:' + colors[j] });
        })),
        el('small', { text: d[0].slice(5) }));
    }));
  }

  function painel(s) {
    var c = s.carteira, p = M().portfolio(s);
    if (!p.costCents) return null;
    var diff = p.valueCents - p.costCents;
    var byCls = Object.keys(LABEL).map(function (k) {
      return [k, p.rows.reduce(function (a, r) { return a + (r.cls === k ? r.valueCents : 0); }, 0)];
    }).filter(function (x) { return x[1] > 0; });
    var out = [
      el('div', { class: 'grid2' },
        kpi('Patrimônio', M().fmt(p.valueCents), 'aplicado ' + M().fmt(p.costCents)),
        kpi('Variação', M().fmt(diff), pct(diff / p.costCents * 100, true) + ' sem proventos', signClass(diff)),
        kpi('Renda/mês (est.)', M().fmt(p.rendaCents), c ? pct(p.rendaCents / c.metaCents * 100) + ' da meta' : 'sem estimativa'),
        c ? kpi('Proventos (B3)', M().fmt(c.proventos.reduce(function (a, d) { return a + d[1] + d[2] + d[3]; }, 0)), 'até 15/10/26') : null),
      App.ui.card(el('h3', { class: 'section-title', text: 'Alocação' }), byCls.map(function (x) {
        return hbar(LABEL[x[0]], M().fmt(x[1]) + ' · ' + pct(x[1] / p.valueCents * 100), x[1] / p.valueCents, COLOR[x[0]]);
      }))
    ];
    if (c) out.push(
      App.ui.card(el('h3', { class: 'section-title', text: 'Proventos por mês' }),
        el('div', { class: 'row-sub', text: 'FIIs (dourado), Ações (azul), Tesouro (laranja). Outubro só até dia 15.' }),
        columns(c.proventos, ['var(--c1)', 'var(--c2)', 'var(--c3)'])),
      App.ui.card(el('h3', { class: 'section-title', text: 'Quem mais pagou em 2026' }), c.topAno.map(function (t) {
        return hbar(t[0], M().fmt(t[1]), t[1] / c.topAno[0][1], 'var(--c1)');
      })),
      App.ui.card(el('h3', { class: 'section-title', text: 'Compras por mês' }),
        el('div', { class: 'row-sub', text: 'Compras menos vendas. Toque numa barra para ver o valor.' }),
        columns(c.aportes, ['var(--c1)'])));
    var head = ['Ativo', 'Saldo', 'Variação', 'Qtd', 'PM', 'Cotação', '% cart.', 'Renda/mês'];
    out.push(App.ui.card(el('h3', { class: 'section-title', text: 'Meus ativos' }),
      el('div', { class: 'table-wrap' }, el('table', { class: 'assets' },
        el('tr', null, head.map(function (h) { return el('th', { text: h }); })),
        p.rows.slice().sort(function (a, b) { return b.valueCents - a.valueCents; }).map(function (r) {
          var d = r.valueCents - r.costCents;
          return el('tr', null, el('td', { text: r.name }), el('td', { text: M().fmt(r.valueCents) }),
            el('td', { class: signClass(d), text: pct(d / r.costCents * 100, true) }),
            el('td', { text: r.qty == null ? '-' : r.qty }),
            el('td', { text: r.pmCents == null ? '-' : M().fmt(r.pmCents) }),
            el('td', { text: r.priceCents == null ? '-' : M().fmt(r.priceCents) }),
            el('td', { text: pct(r.valueCents / p.valueCents * 100) }),
            el('td', { text: r.rendaCents ? M().fmt(r.rendaCents) : '-' }));
        }))),
      c ? el('div', { class: 'row-sub', text: 'Cotações de ' + dmy(c.data) + ' (não atualizam sozinhas). Tesouro com valores de 06/12. Alguns preços médios são aproximados.' }) : null));
    return out;
  }

  function importButton() {
    var file = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
    file.onchange = function () {
      var f = file.files[0];
      file.value = '';
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        if (!App.ui.confirm('Substituir ativos e renda fixa pelos do arquivo?')) return;
        try { M().importCarteira(App.state, JSON.parse(r.result)); }
        catch (e) { return App.ui.toast('Arquivo inválido'); }
        App.save();
        App.ui.toast('Carteira importada');
      };
      r.readAsText(f);
    };
    return el('div', { class: 'btn-row' }, file,
      el('button', { class: 'btn btn-ghost', text: 'Importar carteira', onclick: function () { file.click(); } }));
  }

  function quoteForm(a) {
    App.ui.form({
      title: 'Cotação de ' + a.ticker,
      fields: [{ name: 'price', label: 'Cotação atual', type: 'money', required: true }],
      onSubmit: function (v) {
        if (!(v.price > 0)) return 'Valor deve ser maior que zero';
        App.state.carteira.cot[a.ticker] = v.price;
        App.save();
      }
    });
  }

  // ---------- tab ----------
  App.registerTab('invest', function (box) {
    var s = App.state, t = M().classTotals(s), ms = M().monthSales(s, App.month);
    var carteira = App.ui.card(
      el('h3', { class: 'section-title', text: 'Carteira' }),
      el('div', { class: 'muted', text: 'valor investido (preço médio)' }),
      App.ui.row({ title: 'Fundos imobiliários', cents: t.FII }),
      App.ui.row({ title: 'Ações', cents: t.ACOES }),
      App.ui.row({ title: 'ETF', cents: t.ETF }),
      App.ui.row({ title: 'Renda fixa', cents: t.RF }),
      App.ui.row({ title: 'Total', cents: t.total }));
    var vendas = App.ui.card(
      el('h3', { class: 'section-title', text: 'Vendas em ' + M().monthLabel(App.month) }),
      el('div', { class: 'muted', text: 'Total vendido' }),
      el('div', { class: 'big-number', text: M().fmt(ms.soldCents) }),
      el('div', { class: 'hero-line ' + signClass(ms.realizedCents),
        text: (ms.realizedCents < 0 ? 'Prejuízo realizado: ' : 'Lucro realizado: ') + M().fmt(Math.abs(ms.realizedCents)) }),
      CLASSES.map(function (c) {
        var b = ms.byClass[c[0]];
        return App.ui.row({ title: c[1], sub: 'vendido ' + M().fmt(b.soldCents), cents: b.realizedCents, amountClass: signClass(b.realizedCents) });
      }),
      el('div', { class: 'muted', text: 'Ações: isenção de IR até R$ 20.000,00 em vendas no mês. FII: 20% sobre o lucro. O app só mostra os números.' }));
    var sections = CLASSES.map(function (c) {
      var rows = s.assets.filter(function (a) { return a.cls === c[0]; }).map(function (a) {
        var rp = M().replayAsset(a);
        return App.ui.row({
          title: a.ticker, sub: rp.qty + ' cotas · PM ' + M().fmt(rp.pmCents), cents: rp.costCents,
          onClick: function () { assetSheet(a); }
        });
      });
      return App.ui.section(c[1], rows.length ? rows : el('div', { class: 'empty', text: 'Nenhum ativo' }));
    });
    var rf = App.ui.section('Renda fixa', s.fixedIncome.length ? s.fixedIncome.map(function (fi) {
      return App.ui.row({
        title: fi.name, sub: fi.maturity ? 'vence ' + dmy(fi.maturity) : null,
        cents: M().fixedBalance(fi), onClick: function () { fixedSheet(fi); }
      });
    }) : el('div', { class: 'empty', text: 'Nenhuma renda fixa' }));
    box.appendChild(el('div', null, painel(s) || carteira, importButton(), vendas,
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn btn-primary', text: '+ Ativo', onclick: function () { assetForm(); } }),
        el('button', { class: 'btn btn-ghost', text: '+ Renda fixa', onclick: function () { fixedNewForm(); } })),
      sections, rf));
  });
})();
