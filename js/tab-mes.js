// Tab Mês. Totals come only from Money.monthSummary; mutations go through Money.monthData + App.save().
(function () {
  'use strict';
  var el = App.ui.el;
  var ZERO = 'Valor deve ser maior que zero';
  var KIND = { ferias: 'Férias', '13': '13º', outro: 'Outro' };
  var SEARCH_KIND = { conta: 'Conta', despesa: 'Despesa', entrada: 'Entrada', salario: 'Salário', caixinha: 'Caixinha' };
  var BOX_TYPE = { guardar: 'Guardar', 'retirar-mes': 'Retirar (mês)', 'retirar-gasto': 'Retirar p/ gasto' };

  function dm(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); }
  function when(d) { return d === 0 ? 'hoje' : d === 1 ? 'amanhã' : 'em ' + d + ' dias'; }
  function btn(text, fn, cls) {
    return el('button', { type: 'button', class: 'btn btn-small ' + (cls || 'btn-ghost'), text: text, onclick: fn });
  }
  function mutate(fn) { fn(Money.monthData(App.state, App.month)); App.save(); }

  function render(container) {
    var s = Money.monthSummary(App.state, App.month, App.today());
    var m = App.state.months[App.month] || { incomes: [], expenses: [], boxMoves: [] };
    container.appendChild(el('div', null, [hero(s), search(), entradas(s, m), contas(s), avulsas(m), caixinhas(m)]));
  }

  function hero(s) {
    var stat = function (label, value) {
      return el('div', null, el('div', { class: 'hero-line', text: label }), el('div', { text: value }));
    };
    var nb = s.nextBill;
    return el('div', { class: 'card card-hero' },
      el('div', { class: 'hero-line', text: 'Previsto sobrar' }),
      el('div', { class: 'big-number' + (s.sobraPrevistaCents < 0 ? ' neg' : ''), text: Money.fmt(s.sobraPrevistaCents) }),
      el('div', { class: 'hero-line', text: 'Entram ' + Money.fmt(s.entramCents) + ', saem ' + Money.fmt(s.saemCents) +
        (s.guardadoNetCents ? ', guardado ' + Money.fmt(s.guardadoNetCents) : '') +
        ', sobram ' + Money.fmt(s.sobraPrevistaCents) }),
      el('div', { class: 'grid2' },
        stat('Falta pagar', Money.fmt(s.faltaPagarCents)),
        stat('Próxima conta', nb ? nb.bill.name + ' · ' + dm(nb.dueDate) + ' · ' + when(nb.daysUntil) : 'Nenhuma')),
      el('div', { class: 'progress' }, el('span', { style: 'width:' + s.pctPagas + '%' })),
      el('div', { class: 'hero-line', text: s.pctPagas + '% das despesas pagas' }),
      s.apertado ? el('div', { class: 'warn-bar', text: 'Saldo apertado: o dinheiro em conta não cobre o que falta pagar' }) : null,
      s.closed ? el('div', { class: 'hero-line', text: s.rolloverCents >= 0
        ? 'Mês fechado: sobra de ' + Money.fmt(s.rolloverCents) + ' foi para Gasto imediato'
        : 'Mês fechado: faltaram ' + Money.fmt(-s.rolloverCents) + ', tirados do Gasto imediato' }) : null);
  }

  function search() {
    var results = el('div');
    var list = el('datalist', { id: 'dl-busca' },
      Money.nameSuggestions(App.state).map(function (n) { return el('option', { value: n }); }));
    var input = el('input', {
      type: 'search', class: 'search-box', placeholder: 'Buscar lançamento', list: 'dl-busca', autocomplete: 'off',
      oninput: function () {
        var q = input.value;
        results.textContent = '';
        var hits = Money.searchEntries(App.state, q).slice(0, 30);
        if (q.trim() && !hits.length) results.appendChild(el('div', { class: 'empty', text: 'Nada encontrado' }));
        hits.forEach(function (e) {
          results.appendChild(App.ui.row({
            title: e.name, sub: Money.monthShort(e.ym) + ' · ' + SEARCH_KIND[e.kind], cents: e.amountCents,
            onClick: function () { App.goTo('mes', e.ym); }
          }));
        });
      }
    });
    return el('div', null, input, list, results);
  }

  function entradas(s, m) {
    var rec = s.salaryReceived, rows = [];
    if (s.salaryDate) rows.push(App.ui.row({
      title: 'Salário',
      sub: rec ? 'Recebido em ' + dm(rec.date) : 'Previsto para ' + dm(s.salaryDate),
      cents: rec ? rec.amountCents : s.salaryExpectedCents,
      amountClass: 'pos',
      right: rec ? null : btn('Recebi', function () { salaryForm(s); }, 'btn-primary'),
      onClick: rec ? function () { salaryForm(s); } : null
    }));
    m.incomes.forEach(function (i) {
      rows.push(App.ui.row({
        title: i.name, sub: KIND[i.kind] + ' · ' + dm(i.date), cents: i.amountCents, amountClass: 'pos',
        onClick: function () { incomeForm(i); }
      }));
    });
    return App.ui.section('Entradas', rows,
      el('div', { class: 'btn-row' }, btn('+ Entrada extra', function () { incomeForm(null); }, 'btn-primary')));
  }

  function salaryForm(s) {
    var rec = s.salaryReceived;
    App.ui.form({
      title: 'Salário', submitText: 'Salvar',
      fields: [
        { name: 'money', label: 'Valor recebido', type: 'money', required: true, value: rec ? rec.amountCents : s.salaryExpectedCents },
        { name: 'date', label: 'Data', type: 'date', value: rec ? rec.date : undefined }],
      extraButtons: rec ? [{ text: 'Desfazer', onClick: function () { mutate(function (x) { x.salaryReceived = null; }); } }] : [],
      onSubmit: function (v) {
        if (v.money <= 0) return ZERO;
        mutate(function (x) { x.salaryReceived = { amountCents: v.money, date: v.date }; });
      }
    });
  }

  function incomeForm(i) {
    App.ui.form({
      title: i ? 'Entrada' : 'Nova entrada extra',
      fields: [
        { name: 'kind', label: 'Tipo', type: 'select', value: i ? i.kind : 'ferias',
          options: [{ value: 'ferias', label: 'Férias' }, { value: '13', label: '13º' }, { value: 'outro', label: 'Outro' }] },
        { name: 'name', label: 'Nome', type: 'text', value: i ? i.name : '', placeholder: 'Vazio = nome do tipo' },
        { name: 'money', label: 'Valor', type: 'money', required: true, value: i ? i.amountCents : undefined },
        { name: 'date', label: 'Data', type: 'date', value: i ? i.date : undefined }],
      extraButtons: i ? [{ text: 'Apagar', class: 'btn-danger', onClick: function () {
        if (!App.ui.confirm('Apagar esta entrada?')) return false;
        mutate(function (x) { x.incomes = x.incomes.filter(function (y) { return y !== i; }); });
      } }] : [],
      onSubmit: function (v) {
        if (v.money <= 0) return ZERO;
        var item = { kind: v.kind, name: v.name || KIND[v.kind], amountCents: v.money, date: v.date };
        mutate(function (x) {
          if (i) Object.assign(i, item);
          else x.incomes.push(Object.assign({ id: Money.uid() }, item));
        });
      }
    });
  }

  function contas(s) {
    var rows = s.bills.map(function (b) {
      var paid = b.paid, id = b.bill.id;
      var status = paid ? 'Paga em ' + dm(paid.date) : b.status === 'vencida' ? 'Vencida' : when(b.daysUntil);
      var r = App.ui.row({
        title: b.bill.name,
        sub: 'vence ' + dm(b.dueDate) + ' · ' + Money.catName(App.state, b.bill.categoryId) + ' · ' + status,
        cents: b.amountCents, amountClass: 'neg',
        right: paid ? null : btn('Paguei', function () { payForm(b); }, 'btn-primary'),
        onClick: paid ? function () {
          if (App.ui.confirm('Desfazer pagamento de ' + b.bill.name + '?')) mutate(function (x) { delete x.billPayments[id]; });
        } : null
      });
      if (b.status === 'vencida') r.classList.add('overdue');
      return r;
    });
    if (!rows.length) rows = [el('div', { class: 'empty', text: 'Cadastre contas fixas em Ajustes' }),
      btn('Abrir Ajustes', function () { App.goTo('ajustes'); })];
    return App.ui.section('Contas fixas', rows);
  }

  function payForm(b) {
    App.ui.form({
      title: 'Pagar ' + b.bill.name, submitText: 'Pagar',
      fields: [
        { name: 'money', label: 'Valor pago', type: 'money', required: true, value: b.bill.amountCents },
        { name: 'date', label: 'Data do pagamento', type: 'date' }],
      onSubmit: function (v) {
        if (v.money <= 0) return ZERO;
        mutate(function (x) { x.billPayments[b.bill.id] = { amountCents: v.money, date: v.date }; });
      }
    });
  }

  function avulsas(m) {
    var rows = m.expenses.map(function (e) {
      return App.ui.row({
        title: e.name, sub: Money.catName(App.state, e.categoryId) + ' · ' + dm(e.date), cents: e.amountCents,
        amountClass: 'neg', onClick: function () { expenseForm(e); }
      });
    });
    return App.ui.section('Despesas avulsas', rows,
      el('div', { class: 'btn-row' }, btn('+ Despesa', function () { expenseForm(null); }, 'btn-primary')),
      el('p', { class: 'muted', text: 'Fatura do cartão: categoria Cartão. Aporte: categoria Investimento.' }));
  }

  function expenseForm(e) {
    App.ui.form({
      title: e ? 'Despesa' : 'Nova despesa',
      fields: [
        { name: 'name', label: 'Nome', type: 'text', required: true, value: e ? e.name : '', suggestions: Money.nameSuggestions(App.state) },
        { name: 'money', label: 'Valor', type: 'money', required: true, value: e ? e.amountCents : undefined },
        { name: 'categoryId', label: 'Categoria', type: 'select', value: e ? Money.normalizeCat(App.state, e.categoryId) : 'outros',
          options: App.ui.catOptions() },
        { name: 'date', label: 'Data', type: 'date', value: e ? e.date : undefined }],
      extraButtons: e ? [{ text: 'Apagar', class: 'btn-danger', onClick: function () {
        if (!App.ui.confirm('Apagar esta despesa?')) return false;
        mutate(function (x) { x.expenses = x.expenses.filter(function (y) { return y !== e; }); });
      } }] : [],
      onSubmit: function (v) {
        if (v.money <= 0) return ZERO;
        var item = { name: v.name, amountCents: v.money, categoryId: v.categoryId, date: v.date };
        mutate(function (x) {
          if (e) Object.assign(e, item);
          else x.expenses.push(Object.assign({ id: Money.uid() }, item));
        });
      }
    });
  }

  function caixinhas(m) {
    if (!m.boxMoves.length) return null;
    return App.ui.section('Caixinhas neste mês', m.boxMoves.map(function (mv) {
      var box = App.state.boxes.find(function (b) { return b.id === mv.boxId; });
      return App.ui.row({ title: box ? box.name : mv.boxId, sub: BOX_TYPE[mv.type] + ' · ' + dm(mv.date), cents: mv.amountCents });
    }));
  }

  App.registerTab('mes', render);
})();
