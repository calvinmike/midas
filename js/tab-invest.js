// Tab Investimentos: Carteira, Proventos, página de cada ativo ou renda fixa, importação. Registers 'invest'.
(function () {
  'use strict';
  var M = function () { return window.Money; };
  var el = App.ui.el;
  var ASSET_CLASSES = [['FII', 'Fundos imobiliários'], ['ACOES', 'Ações'], ['ETF', 'ETF']];
  var CLASSES = ASSET_CLASSES.concat([['RF', 'Renda fixa']]);
  var CLASS_LABEL = { FII: 'Fundos imobiliários', ACOES: 'Ações', ETF: 'ETF', RF: 'Renda fixa' };
  var TRADE_LABEL = { inicial: 'Inicial', compra: 'Compra', venda: 'Venda' };
  var FI_LABEL = { inicial: 'Inicial', aplicacao: 'Aplicação', resgate: 'Resgate' };
  var KIND_LABEL = { JUROS: 'Juros', REND: 'Rendimento', DIV: 'Dividendo', JCP: 'JCP' };
  var GENERIC = {
    FII: 'Fundo imobiliário: investe em imóveis ou em papéis ligados a imóveis.',
    ACOES: 'Ação de empresa negociada na B3.',
    ETF: 'Fundo de índice negociado na B3, que acompanha uma cesta de ativos.',
    RF: 'Aplicação de renda fixa, com saldo e vencimento informados pelo banco.'
  };
  var subTab = 'carteira', incView = '6', incSel = null;

  function dmy(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4); }
  // Fixed income shows month and year only (its payment days are nominal).
  function mesAno(iso) { return iso.slice(5, 7) + '/' + iso.slice(0, 4); }
  function shortYm(ym) { return M().monthShort(ym).split('/')[0] + '/' + ym.slice(0, 4); }
  function signClass(c) { return c < 0 ? 'neg' : 'pos'; }
  function pct(n) { return n.toFixed(1).replace('.', ',') + '%'; }
  function signed(c) { return (c < 0 ? '-' : '+') + M().fmt(Math.abs(c)); }
  function sum(arr, f) { return arr.reduce(function (a, x) { return a + f(x); }, 0); }
  function unitOf(cls, qty) {
    var acao = cls === 'ACOES';
    return qty === 1 ? (acao ? 'ação' : 'cota') : (acao ? 'ações' : 'cotas');
  }
  function gainText(r) {
    if (r.gainCents === null) return null;
    return signed(r.gainCents) + (r.gainPct === null ? '' : ' (' + (r.gainPct < 0 ? '' : '+') + pct(r.gainPct) + ')');
  }
  function rawOf(r) {
    return (r.type === 'asset' ? App.state.assets : App.state.fixedIncome).find(function (h) { return h.id === r.ref; });
  }

  // ---------- assets ----------
  function quoteForm(a) {
    App.ui.form({
      title: 'Cotação de ' + a.ticker,
      fields: [{ name: 'price', label: 'Cotação atual', type: 'money', required: true }],
      submitText: 'Salvar',
      onSubmit: function (v) {
        if (!(v.price > 0)) return 'Valor deve ser maior que zero';
        a.quote = { priceCents: v.price, date: App.today() };
        App.save();
      }
    });
  }

  function tradeForm(a, type) {
    var acao = a.cls === 'ACOES';
    App.ui.form({
      title: (type === 'compra' ? 'Comprar ' : 'Vender ') + a.ticker,
      fields: [
        { name: 'qty', label: acao ? 'Ações' : 'Cotas', type: 'number', required: true },
        { name: 'price', label: acao ? 'Preço por ação' : 'Preço por cota', type: 'money', required: true }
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
    sheetOf(a, 'asset');
  }

  function deleteAsset(a) {
    if (!App.ui.confirm('Apagar ' + a.ticker + ' e todos os seus lançamentos?')) return;
    var s = App.state;
    s.assets.splice(s.assets.indexOf(a), 1);
    App.ui.close();
    App.save();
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
        { name: 'qty', label: 'Quantidade', type: 'number', required: true },
        { name: 'pm', label: 'Preço médio', type: 'money', required: true }
      ],
      submitText: 'Salvar',
      onSubmit: function (v) {
        var a = M().newAsset(v.cls, v.ticker.toUpperCase());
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
    var i = fi.moves.indexOf(mv);
    fi.moves.splice(i, 1);
    if (M().fixedBalance(fi) < 0) {
      fi.moves.splice(i, 0, mv); // restore: balance would go negative
      return App.ui.toast('Saldo ficaria negativo');
    }
    App.save();
    sheetOf(fi, 'fixed');
  }

  function deleteFixed(fi) {
    if (!App.ui.confirm('Apagar ' + fi.name + '?')) return;
    var s = App.state;
    s.fixedIncome.splice(s.fixedIncome.indexOf(fi), 1);
    App.ui.close();
    App.save();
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
        var f = M().newFixed(v.name, v.maturity);
        f.moves.push({ id: M().uid(), type: 'inicial', amountCents: v.amount, ym: App.month });
        App.state.fixedIncome.push(f);
        App.save();
      }
    });
  }

  // ---------- page of one asset or fixed income ----------
  function incomeParts(h, isAsset) {
    var inc = M().incomeOf(h), evs = inc.events, b = inc.before, today = App.today().slice(0, 7);
    var dates = evs.map(function (e) { return e.date; }).sort();
    var first = dates.length ? dates[0].slice(0, 7) : null;
    var last = dates.length ? dates[dates.length - 1].slice(0, 7) : null;
    // Chart starts at the first event, unless a lump remains and no event falls inside its period.
    var useFirst = !b || inc.restCents === 0 || evs.some(function (e) { return e.date <= b.until; });
    var start = useFirst ? first : M().addMonths(b.until.slice(0, 7), 1);
    var end = last && last > today ? last : today;
    var items = start && M().cmpYm(start, end) <= 0 ? M().holdingIncomeByMonth(h, start, end) : [];
    var sel = null, chart = el('div'), detail = el('div');
    function paid(ym) {
      detail.textContent = '';
      detail.appendChild(el('div', { class: 'muted', text: M().monthLabel(ym) }));
      var list = evs.filter(function (e) { return e.date.slice(0, 7) === ym; });
      if (!list.length) detail.appendChild(el('div', { class: 'empty', text: 'Sem pagamento neste mês' }));
      list.forEach(function (e) {
        detail.appendChild(App.ui.row({ title: KIND_LABEL[e.kind] || e.kind, sub: isAsset ? dmy(e.date) : mesAno(e.date), cents: e.cents }));
      });
    }
    function draw() {
      chart.textContent = '';
      if (!items.length) {
        chart.appendChild(el('div', { class: 'empty', text: 'Sem proventos registrados' }));
        return;
      }
      var idx = null;
      var bars = items.map(function (it, i) {
        if (it.ym === sel) idx = i;
        return { label: M().monthShort(it.ym), title: M().monthLabel(it.ym), cents: it.cents,
          onClick: function () { sel = it.ym; draw(); paid(it.ym); } };
      });
      chart.appendChild(App.ui.barChart({ items: bars, label: 'Proventos por mês', selected: idx }));
    }
    draw();
    var rest = inc.restCents > 0 ? [App.ui.row({
      title: 'Antes de ' + shortYm(M().addMonths(b.until.slice(0, 7), 1)),
      sub: 'total do período, sem detalhe por mês', cents: inc.restCents })] : [];
    return [
      el('div', { class: 'muted', text: 'Total recebido' }),
      el('div', { class: 'big-number', text: M().fmt(inc.totalCents) }),
      chart, detail,
      items.filter(function (it) { return it.cents > 0; }).reverse().map(function (it) { return App.ui.row({ title: M().monthLabel(it.ym), cents: it.cents }); }),
      rest
    ];
  }

  function helpParts(h, r) {
    var out = [el('div', { text: 'Peso na carteira: ' + pct(r.weightPct) })];
    if (r.returnPct !== null) {
      out.push(el('div', { text: 'Proventos recebidos: ' + pct(r.returnPct) + ' do que está investido hoje' }));
      out.push(el('div', { class: 'muted', text: 'Soma todo o histórico, inclusive de quando você tinha outra quantidade.' }));
    }
    if (h.estMonthlyCents != null) out.push(el('div', { text: 'Estimativa por mês: ' + M().fmt(h.estMonthlyCents) + ' (estimativa)' }));
    return out;
  }

  function priceParts(h, r, rp) {
    if (r.sold) {
      var vendas = rp.trades.filter(function (t) { return t.type === 'venda'; });
      if (vendas.length) return [el('div', { text: 'Lucro ou prejuízo realizado: ' + signed(sum(vendas, function (t) { return t.realizedCents; })) })];
      return [el('div', { class: 'muted', text: 'Preço de compra desconhecido, por isso não mostramos lucro ou prejuízo.' })];
    }
    var q = h.quote, out = [];
    out.push(el('div', { text: rp ? rp.qty + ' ' + unitOf(h.cls, rp.qty) + ' · preço médio ' + M().fmt(rp.pmCents) + (h.snap && h.snap.approx ? ' (aproximado)' : '')
      : 'Saldo aplicado ' + M().fmt(r.costCents) }));
    if (!q) out.push(el('div', { class: 'muted', text: 'Sem cotação: o valor usa o custo.' }));
    else out.push(el('div', { text: rp ? 'Cotação ' + M().fmt(q.priceCents) + ' de ' + dmy(q.date)
      : 'Valor atual ' + M().fmt(q.valueCents) + ' de ' + dmy(q.date) }));
    if (r.gainCents !== null) out.push(el('div', { text: 'Lucro ou prejuízo: ' + gainText(r) }));
    return out;
  }

  function opRows(h) {
    return h.ops.slice().reverse().map(function (o) {
      return App.ui.row({
        title: (o.side === 'venda' ? 'Venda' : 'Compra') + ' · ' + o.qty + ' ' + unitOf(h.cls, o.qty),
        sub: dmy(o.date) + ' · ' + (o.cents == null ? 'valor não informado' : M().fmt(o.cents)) + (o.prov ? ' · informado por você' : '')
      });
    });
  }

  function sheetOf(h, kind) {
    var r = M().holdings(App.state).find(function (x) { return x.ref === h.id; });
    var isAsset = kind === 'asset', rp = isAsset ? M().replayAsset(h) : null;
    var actions = isAsset ? [
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn btn-primary', text: 'Comprar', onclick: function () { tradeForm(h, 'compra'); } }),
        r.sold ? null : el('button', { class: 'btn btn-ghost', text: 'Vender', onclick: function () { tradeForm(h, 'venda'); } }),
        r.sold ? null : el('button', { class: 'btn btn-ghost', text: 'Cotação', onclick: function () { quoteForm(h); } })),
      App.ui.section('Lançamentos', rp.trades.map(function (t) {
        var venda = t.type === 'venda';
        return App.ui.row({
          title: TRADE_LABEL[t.type],
          sub: t.qty + ' × ' + M().fmt(t.priceCents) + ' · ' + M().monthShort(t.ym),
          cents: venda ? t.realizedCents : null,
          amountClass: venda ? signClass(t.realizedCents) : '',
          right: el('button', { class: 'btn btn-small btn-danger', text: 'Apagar', onclick: function () { deleteTrade(h, t); } })
        });
      })),
      el('button', { class: 'btn btn-danger', text: 'Apagar ativo', onclick: function () { deleteAsset(h); } })
    ] : [
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn btn-primary', text: 'Aplicar', onclick: function () { fixedForm(h, 'aplicacao'); } }),
        el('button', { class: 'btn btn-ghost', text: 'Resgatar', onclick: function () { fixedForm(h, 'resgate'); } })),
      App.ui.section('Movimentos', h.moves.map(function (mv) {
        return App.ui.row({
          title: FI_LABEL[mv.type], sub: M().monthShort(mv.ym), cents: mv.amountCents,
          right: el('button', { class: 'btn btn-small btn-danger', text: 'Apagar', onclick: function () { deleteFixedMove(h, mv); } })
        });
      })),
      el('button', { class: 'btn btn-danger', text: 'Apagar', onclick: function () { deleteFixed(h); } })
    ];
    App.ui.sheet({ title: r.title, full: true, children: [
      el('div', { class: 'muted', text: (isAsset && h.name ? h.name + ' · ' : '') + CLASS_LABEL[r.cls] }),
      r.sold ? el('span', { class: 'pill', text: 'Vendido' }) : null,
      el('p', { text: h.about || GENERIC[r.cls] }),
      App.ui.section('Proventos', incomeParts(h, isAsset)),
      r.sold ? null : App.ui.section('Como está te ajudando', helpParts(h, r)),
      App.ui.section('Preço', priceParts(h, r, rp)),
      isAsset && h.ops.length ? App.ui.section('Compras e vendas do extrato', opRows(h)) : null,
      actions
    ] });
  }

  // ---------- Carteira ----------
  function holdingRow(r) {
    var raw = rawOf(r);
    var sub = [r.type === 'asset' ? r.qty + ' ' + unitOf(r.cls, r.qty) : raw.maturity ? 'vence ' + dmy(raw.maturity) : null,
      pct(r.weightPct) + ' da carteira', gainText(r)];
    return App.ui.row({ title: r.title, sub: sub.filter(Boolean).join(' · '), cents: r.valueCents,
      onClick: function () { sheetOf(raw, r.type); } });
  }

  function importFile() {
    var file = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
    file.onchange = function () {
      var f = file.files[0];
      file.value = '';
      if (!f) return;
      var r = new FileReader();
      r.onload = function () { App.investImport(r.result); };
      r.onerror = function () { App.ui.toast('Arquivo inválido'); };
      r.readAsText(f);
    };
    file.click();
  }

  // Nothing is written until the file passes merge and the user confirms.
  App.investImport = function (text) {
    var file, res;
    try { file = JSON.parse(text); }
    catch (e) { return App.ui.toast('Arquivo inválido'); }
    try { res = M().mergeInvestments(App.state, file); }
    catch (e) { return App.ui.toast(e.message); }
    var rep = res.report, lines = [];
    if (rep.created.length) lines.push('Novos: ' + rep.created.join(', '));
    rep.replaced.forEach(function (x) {
      lines.push(x.rf ? x.label + ': ' + M().fmt(x.from) + ' para ' + M().fmt(x.to)
        : x.label + ': ' + x.from + ' para ' + x.to + ' ' + unitOf((file.assets.filter(function (f) { return f.ticker === x.label; })[0] || {}).cls, x.to));
    });
    if (rep.kept.length) lines.push('Sem mudança de posição: ' + rep.kept.join(', '));
    if (rep.untouched.length) lines.push('Fora do arquivo, ficam como estão: ' + rep.untouched.join(', '));
    lines.push('Proventos no arquivo: ' + rep.events + ' lançamentos.');
    lines.push('Salário, contas, gastos e caixinhas não mudam.');
    if (rep.replaced.length) lines.push('Lançamentos manuais dos ativos alterados serão trocados pela posição do arquivo. Faça um backup antes.');
    if (!App.ui.confirm(lines.join('\n'))) return;
    App.state = res.state;
    App.save();
    App.ui.toast('Investimentos atualizados');
  };

  function carteiraTab(s, rows) {
    var live = rows.filter(function (r) { return !r.sold; });
    var value = sum(live, function (r) { return r.valueCents; });
    var cost = sum(live, function (r) { return r.costCents; });
    var quoted = live.filter(function (r) { return r.hasQuote; });
    var gain = sum(quoted, function (r) { return r.gainCents; });
    var base = sum(quoted, function (r) { return r.costCents; });
    var aDates = s.assets.filter(function (a) { return a.quote; }).map(function (a) { return a.quote.date; }).sort();
    var fDates = s.fixedIncome.filter(function (f) { return f.quote; }).map(function (f) { return f.quote.date; }).sort();
    var hero = [
      el('div', { class: 'muted', text: 'Valor hoje' }),
      el('div', { class: 'big-number', text: M().fmt(value) }),
      el('div', { class: 'hero-line', text: 'Investido ' + M().fmt(cost) })
    ];
    if (quoted.length) hero.push(el('div', { class: 'hero-line', text: (gain < 0 ? 'Prejuízo: ' : 'Lucro: ')
      + M().fmt(Math.abs(gain)) + (base ? ' (' + pct(Math.abs(gain) / base * 100) + ')' : '') }));
    var est = sum(live, function (r) { return rawOf(r).estMonthlyCents || 0; }), meta = s.carteira && s.carteira.metaCents;
    if (est) hero.push(el('div', { class: 'hero-line', text: 'Renda estimada: ' + M().fmt(est) + ' por mês' + (meta > 0 ? ' · ' + pct(est / meta * 100) + ' da meta' : '') }));
    var dates = [];
    if (aDates.length) dates.push('Preços de ' + dmy(aDates[aDates.length - 1]));
    if (fDates.length) dates.push('Renda fixa de ' + dmy(fDates[fDates.length - 1]));
    if (dates.length) hero.push(el('div', { class: 'hero-line', text: dates.join('. ') + '. O app não busca cotação sozinho.' }));

    var ms = M().monthSales(s, App.month);
    var classCard = App.ui.card(el('h3', { class: 'section-title', text: 'Por classe' }),
      CLASSES.map(function (c) {
        var v = sum(live.filter(function (r) { return r.cls === c[0]; }), function (r) { return r.valueCents; });
        return App.ui.row({ title: c[1], sub: pct(value ? v / value * 100 : 0) + ' da carteira', cents: v });
      }));
    var vendas = App.ui.card(
      el('h3', { class: 'section-title', text: 'Vendas em ' + M().monthLabel(App.month) }),
      el('div', { class: 'muted', text: 'Total vendido' }),
      el('div', { class: 'big-number', text: M().fmt(ms.soldCents) }),
      el('div', { class: 'hero-line ' + signClass(ms.realizedCents),
        text: (ms.realizedCents < 0 ? 'Prejuízo realizado: ' : 'Lucro realizado: ') + M().fmt(Math.abs(ms.realizedCents)) }),
      ASSET_CLASSES.map(function (c) {
        var b = ms.byClass[c[0]];
        return App.ui.row({ title: c[1], sub: 'vendido ' + M().fmt(b.soldCents), cents: b.realizedCents, amountClass: signClass(b.realizedCents) });
      }),
      el('div', { class: 'muted', text: 'Ações: isenção de IR até R$ 20.000,00 em vendas no mês. FII: 20% sobre o lucro. O app só mostra os números.' }),
      s.assets.some(function (a) { return (a.ops || []).some(function (o) { return o.side === 'venda'; }); }) ?
        el('div', { class: 'muted', text: 'Vendas importadas do extrato aparecem na página de cada ativo, sem lucro, porque o preço de compra é desconhecido.' }) : null);
    var buys = M().netBuysByMonth(s, M().addMonths(App.month, -5), App.month);
    var missing = sum(buys, function (b) { return b.missing; });
    var compras = buys.some(function (b) { return b.cents || b.missing; }) ? App.ui.section('Compras por mês',
      // shortcut: a month with more sales than purchases shows as zero, change barChart if negative bars are needed
      App.ui.barChart({ label: 'Compras menos vendas por mês', items: buys.map(function (b) {
        return { label: M().monthShort(b.ym), title: M().monthLabel(b.ym), cents: Math.max(0, b.cents) };
      }) }),
      el('div', { class: 'muted', text: 'Compras menos vendas.' + (missing ? ' Compras sem valor informado, fora da conta: ' + missing + '.' : '') })) : null;
    var sections = CLASSES.map(function (c) {
      var rowsC = live.filter(function (r) { return r.cls === c[0]; }).map(holdingRow);
      return App.ui.section(c[1], rowsC.length ? rowsC : el('div', { class: 'empty', text: c[0] === 'RF' ? 'Nenhuma renda fixa' : 'Nenhum ativo' }));
    });
    return el('div', null, el('div', { class: 'card card-hero' }, hero), classCard, compras, vendas,
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn btn-primary', text: '+ Ativo', onclick: function () { assetForm(); } }),
        el('button', { class: 'btn btn-ghost', text: '+ Renda fixa', onclick: function () { fixedNewForm(); } })),
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn btn-ghost', text: 'Importar investimentos', onclick: importFile })),
      sections);
  }

  // ---------- Proventos ----------
  function firstIncomeYm(s) {
    var yms = Object.keys(s.incomeHist || {});
    s.assets.concat(s.fixedIncome).forEach(function (h) {
      M().incomeOf(h).events.forEach(function (e) { yms.push(e.date.slice(0, 7)); });
    });
    return yms.sort()[0] || null;
  }

  // Groups of the chart: 6 or 12 months ending at App.month, or calendar years from the first year with income.
  function incomeGroups(s) {
    var app = App.month, appYear = +app.slice(0, 4), n = incView === '6' ? 6 : incView === '12' ? 12 : 0;
    var firstYm = firstIncomeYm(s), y0 = Math.min(firstYm ? +firstYm.slice(0, 4) : appYear, appYear);
    var rows = M().portfolioIncomeByMonth(s, n ? M().addMonths(app, 1 - n) : y0 + '-01', app);
    var groups = [];
    if (n) rows.forEach(function (x) { groups.push({ key: x.ym, label: M().monthShort(x.ym), title: M().monthLabel(x.ym), rows: [x] }); });
    for (var y = y0; !n && y <= appYear; y++) {
      var yy = String(y);
      groups.push({ key: yy, label: yy, title: 'Ano ' + yy, rows: rows.filter(function (x) { return x.ym.slice(0, 4) === yy; }) });
    }
    return groups.map(function (g) {
      var t = { key: g.key, label: g.label, title: g.title, FII: 0, ACOES: 0, ETF: 0, RF: 0, total: 0 };
      g.rows.forEach(function (x) {
        CLASSES.forEach(function (c) { t[c[0]] += x[c[0]]; });
        t.total += x.total;
      });
      return t;
    });
  }

  function proventosTab(s, rows) {
    var total = sum(rows, function (r) { return r.totalCents; });
    var month = M().portfolioIncomeByMonth(s, App.month, App.month)[0];
    var groups = incomeGroups(s);
    var sel = groups.filter(function (g) { return g.key === incSel; })[0];
    var chart = App.ui.barChart({ label: 'Recebido por mês', selected: sel ? groups.indexOf(sel) : null,
      items: groups.map(function (g) {
        return { label: g.label, title: g.title, cents: g.total, onClick: function () { incSel = g.key; App.render(); } };
      }) });
    var switcher = App.ui.chips([{ value: '6', label: '6 meses' }, { value: '12', label: '12 meses' }, { value: 'ano', label: 'Por ano' }],
      incView, function (v) { incView = v; incSel = null; App.render(); });
    var split = sel ? el('div', { class: 'muted', text: sel.title + ': FII ' + M().fmt(sel.FII) + ' · Ações ' + M().fmt(sel.ACOES)
      + ' · ETF ' + M().fmt(sel.ETF) + ' · Renda fixa ' + M().fmt(sel.RF) }) : null;
    var sorted = rows.slice().sort(function (a, b) { return b.totalCents - a.totalCents; });
    var top = sorted.length ? sorted[0].totalCents : 0;
    var perAsset = sorted.map(function (r) {
      var sub = [CLASS_LABEL[r.cls], r.sold ? 'vendido' : null, r.totalCents === 0 ? 'ainda não pagou' : null];
      return el('button', { class: 'cat-row', type: 'button', onclick: function () { sheetOf(rawOf(r), r.type); } },
        el('div', { class: 'cat-line' }, el('span', { text: r.title }), el('span', { class: 'row-amount', text: M().fmt(r.totalCents) })),
        el('div', { class: 'row-sub', text: sub.filter(Boolean).join(' · ') }),
        el('div', { class: 'cat-track' }, el('div', { class: 'cat-bar', style: 'width:' + (top ? r.totalCents / top * 100 : 0) + '%' })));
    });
    var hero = el('div', { class: 'card card-hero' },
      el('div', { class: 'muted', text: 'Total recebido' }),
      el('div', { class: 'big-number', text: M().fmt(total) }),
      el('div', { class: 'hero-line', text: 'Em ' + M().monthLabel(App.month) + ': ' + M().fmt(month.total) }),
      s.investInfo ? el('div', { class: 'hero-line', text: 'Extrato até ' + dmy(s.investInfo.incomeTo) }) : null);
    return el('div', null, hero,
      App.ui.section('Recebido por mês', switcher, chart, split),
      App.ui.section('Quanto cada ativo pagou', perAsset.length ? perAsset : el('div', { class: 'empty', text: 'Nenhum ativo cadastrado' })));
  }

  // ---------- tab ----------
  App.registerTab('invest', function (box) {
    var s = App.state, rows = M().holdings(s);
    var switcher = App.ui.chips([{ value: 'carteira', label: 'Carteira' }, { value: 'proventos', label: 'Proventos' }],
      subTab, function (v) { subTab = v; App.render(); });
    box.appendChild(el('div', null, switcher, subTab === 'carteira' ? carteiraTab(s, rows) : proventosTab(s, rows)));
  });
})();
