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
        el('button', { class: 'btn btn-ghost', text: 'Vender', onclick: function () { tradeForm(a, 'venda'); } })),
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
    box.appendChild(el('div', null, carteira, vendas,
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn btn-primary', text: '+ Ativo', onclick: function () { assetForm(); } }),
        el('button', { class: 'btn btn-ghost', text: '+ Renda fixa', onclick: function () { fixedNewForm(); } })),
      sections, rf));
  });
})();
