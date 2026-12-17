// Tab Caixinhas: box balances (derived by Money.boxBalance), guardar/retirar moves, history. Registers 'caixinhas'.
(function () {
  'use strict';
  var M = function () { return window.Money; };
  var el = App.ui.el;
  var TYPE_LABEL = { guardar: 'Guardado', 'retirar-mes': 'Voltou para o mês', 'retirar-gasto': 'Gasto' };

  function dm(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); }

  function addMove(boxId, type, v, extra) {
    if (!(v.amount > 0)) return 'Valor deve ser maior que zero';
    var mv = Object.assign({ id: M().uid(), boxId: boxId, type: type, amountCents: v.amount, date: v.date }, extra);
    M().monthData(App.state, App.month).boxMoves.push(mv);
    App.save();
  }

  // Removes the stored move matching a history row (history rows carry no id).
  function removeMove(boxId, r) {
    if (!App.ui.confirm('Apagar este movimento?')) return;
    var list = M().monthData(App.state, r.ym).boxMoves;
    var i = list.findIndex(function (mv) {
      return mv.boxId === boxId && mv.type === r.type && mv.amountCents === r.amountCents &&
        mv.date === r.date && (mv.name || '') === r.name;
    });
    if (i >= 0) { list.splice(i, 1); App.save(); }
  }

  function guardarForm(b) {
    App.ui.form({
      title: 'Guardar em ' + b.name,
      fields: [
        { name: 'amount', label: 'Valor', type: 'money', required: true },
        { name: 'date', label: 'Data', type: 'date' }
      ],
      submitText: 'Guardar',
      onSubmit: function (v) { return addMove(b.id, 'guardar', v); }
    });
  }

  function retirarForm(b) {
    App.ui.form({
      title: 'Retirar de ' + b.name,
      fields: [
        { name: 'type', label: 'Destino', type: 'select', value: 'retirar-mes', options: [
          { value: 'retirar-mes', label: 'Voltar para o mês' },
          { value: 'retirar-gasto', label: 'Paguei um gasto com ela' }
        ] },
        { name: 'name', label: 'Nome do gasto', type: 'text', suggestions: M().nameSuggestions(App.state), placeholder: 'Ex.: Passagem' },
        { name: 'categoryId', label: 'Categoria', type: 'select', value: 'outros', options: App.ui.catOptions() },
        { name: 'amount', label: 'Valor', type: 'money', required: true },
        { name: 'date', label: 'Data', type: 'date' }
      ],
      submitText: 'Retirar',
      onSubmit: function (v) {
        if (v.type === 'retirar-gasto' && !v.name) return 'Informe o nome do gasto';
        return addMove(b.id, v.type, v, v.type === 'retirar-gasto' ? { name: v.name, categoryId: v.categoryId } : {});
      }
    });
  }

  function boxCard(b, bal) {
    var today = App.today();
    var hist = M().boxHistory(App.state, b.id, today).map(function (r) {
      var virada = r.type === 'virada';
      return App.ui.row({
        title: virada ? 'Sobra de ' + M().monthShort(r.ym) : TYPE_LABEL[r.type] + (r.name ? ' · ' + r.name : ''),
        sub: dm(r.date) + ' · ' + M().monthShort(r.ym),
        cents: r.amountCents,
        amountClass: virada ? (r.amountCents < 0 ? 'neg' : 'pos') : '',
        onClick: virada ? null : function () { removeMove(b.id, r); }
      });
    });
    return App.ui.card(
      el('h3', { class: 'section-title', text: b.name }),
      b.bank ? el('div', { class: 'muted', text: b.bank }) : null,
      el('div', { class: 'big-number' + (bal < 0 ? ' neg' : ''), text: M().fmt(bal) }),
      b.id === 'imediato' ? el('div', { class: 'muted', text: 'Recebe automaticamente a sobra não guardada quando o mês vira.' }) : null,
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn btn-small btn-primary', text: 'Guardar', onclick: function () { guardarForm(b); } }),
        el('button', { class: 'btn btn-small btn-ghost', text: 'Retirar', onclick: function () { retirarForm(b); } })),
      el('details', null, el('summary', { text: 'Histórico' }),
        hist.length ? hist : el('div', { class: 'empty', text: 'Sem movimentos' })));
  }

  App.registerTab('caixinhas', function (box) {
    var s = App.state, today = App.today();
    var sobra = M().monthSummary(s, App.month, today).sobraPrevistaCents;
    var total = 0;
    var cards = s.boxes.map(function (b) {
      var bal = M().boxBalance(s, b.id, today);
      total += bal;
      return boxCard(b, bal);
    });
    box.appendChild(el('div', null,
      el('div', { class: 'card card-hero' },
        el('div', { class: 'hero-line', text: 'Total nas caixinhas' }),
        el('div', { class: 'big-number' + (total < 0 ? ' neg' : ''), text: M().fmt(total) }),
        el('div', { class: 'hero-line', text: 'Sobra do mês: ' + M().fmt(sobra) })),
      cards));
  });
})();
