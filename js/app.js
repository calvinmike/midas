// window.App: state, shell, UI helpers, setup, Ajustes, backup. Loads after js/money.js.
// App.state, App.month (ym), App.tab, App.save(), App.render(), App.today(), App.currentYm()
// App.registerTab(id, fn(container)), App.goTo(tab, ym?), App.start() (on DOMContentLoaded)
// App.ui: el(tag, props, ...children), form({title, fields, submitText, onSubmit, extraButtons}),
//   close(), confirm(msg), toast(msg), row({title, sub, cents, amountClass, right, onClick}),
//   card(...), section(title, ...), download(name, text, mime), catOptions()
//   sheet({title, children, full}), chips(options, value, onChange), barChart({items, label, selected})
(function () {
  'use strict';
  var KEY = 'financas.v1';
  var App = window.App = { ui: {} };
  var tabs = {};
  var corrupt = false;
  var toastTimer = null;
  var M = function () { return window.Money; };
  var $ = function (id) { return document.getElementById(id); };
  var kids = function (args, from) { return Array.prototype.slice.call(args, from || 0); };

  function append(node, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) return c.forEach(function (x) { append(node, x); });
    node.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }

  var el = App.ui.el = function (tag, props) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'class') node.className = v;
      else if (k === 'style') node.setAttribute('style', v);
      else if (k.indexOf('on') === 0) node[k] = v;
      else node.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) append(node, arguments[i]);
    return node;
  };

  function field(label, input) { return el('div', { class: 'field' }, el('label', { text: label }), input); }
  function btn(text, fn, cls) { return el('button', { class: 'btn btn-small ' + (cls || 'btn-ghost'), text: text, onclick: fn }); }

  App.today = function () {
    var m = /[?&]hoje=(\d{4}-\d{2}-\d{2})(?:&|$)/.exec(location.search);
    return m && !isNaN(Date.parse(m[1] + 'T00:00:00Z')) ? m[1] : M().todayISO();
  };
  App.currentYm = function () { return M().currentYm(App.state, App.today()); };

  App.save = function () {
    try { localStorage.setItem(KEY, JSON.stringify(App.state)); }
    catch (e) { App.ui.toast('Não foi possível salvar'); }
    App.render();
  };

  App.registerTab = function (id, fn) { tabs[id] = fn; };
  App.goTo = function (tab, ym) {
    if (ym) App.month = ym;
    App.tab = tab;
    App.render();
  };

  // ---------- UI helpers ----------
  App.ui.toast = function (msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2500);
  };
  App.ui.close = function () { $('sheet-root').textContent = ''; };
  App.ui.confirm = function (msg) { return window.confirm(msg); };
  App.ui.card = function () { return el('div', { class: 'card' }, kids(arguments)); };
  App.ui.section = function (title) {
    return el('section', {}, el('h3', { class: 'section-title', text: title }), kids(arguments, 1));
  };
  App.ui.catOptions = function () {
    return App.state.categories.map(function (c) { return { value: c.id, label: c.name }; });
  };
  App.ui.row = function (o) {
    var parts = [el('div', { class: 'row-main' },
      el('div', { class: 'row-title', text: o.title }),
      o.sub ? el('div', { class: 'row-sub', text: o.sub }) : null)];
    if (o.cents != null) parts.push(el('div', { class: 'row-amount ' + (o.amountClass || '') }, M().fmt(o.cents)));
    if (o.right) parts.push(el('div', { class: 'row-right', onclick: function (e) { e.stopPropagation(); } }, o.right));
    return el('div', { class: 'row', onclick: o.onClick || null }, parts);
  };
  App.ui.download = function (name, text, mime) {
    var url = URL.createObjectURL(new Blob([text], { type: mime }));
    var a = el('a', { href: url, download: name });
    document.body.appendChild(a);
    if (a.download === undefined) window.open(url);
    else a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 10000);
  };

  App.ui.sheet = function (o) {
    var backdrop = el('div', {
      class: 'sheet-backdrop',
      onclick: function (e) { if (e.target === backdrop) App.ui.close(); }
    }, el('div', { class: o.full ? 'sheet sheet-full' : 'sheet' },
      el('h2', { text: o.title }), o.children,
      el('div', { class: 'btn-row' }, el('button', { class: 'btn btn-ghost', text: 'Fechar', onclick: App.ui.close }))));
    $('sheet-root').textContent = '';
    $('sheet-root').appendChild(backdrop);
  };
  App.ui.chips = function (options, value, onChange) {
    return el('div', { class: 'chips' }, options.map(function (op) {
      var on = op.value === value;
      return el('button', {
        type: 'button', class: 'chip' + (on ? ' active' : ''), 'aria-pressed': on ? 'true' : 'false',
        text: op.label, onclick: function () { onChange(op.value); }
      });
    }));
  };
  // Hand-drawn SVG bars: each column has a full-height tap target, 48 units wide.
  var SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs, text) {
    var n = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }
  function barValue(c) {
    if (!c) return '–';
    if (c < 100000) return M().fmtPlain(c);
    return String(Math.round(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  App.ui.barChart = function (o) {
    var items = o.items, n = items.length, W = 48, H = 170, BASE = 150, TOP = 40;
    var max = Math.max.apply(null, items.map(function (it) { return it.cents; }).concat(0));
    var svg = svgEl('svg', {
      viewBox: '0 0 ' + n * W + ' ' + H, role: 'group', 'aria-label': o.label,
      style: 'width:100%;min-width:' + n * W + 'px;max-width:' + n * 80 + 'px;height:auto'
    });
    svg.appendChild(svgEl('line', { x1: 0, x2: n * W, y1: BASE, y2: BASE, style: 'stroke:var(--border)' }));
    items.forEach(function (it, i) {
      var x = i * W, h = max ? it.cents / max * (BASE - TOP) : 0;
      var g = svgEl('g', { opacity: o.selected == null || o.selected === i ? 1 : 0.55 });
      if (h > 0) g.appendChild(svgEl('rect', { x: x + 10, y: BASE - h, width: 28, height: h, rx: 6, style: 'fill:var(--gold)' }));
      g.appendChild(svgEl('text', { x: x + 24, y: h > 0 ? BASE - h - 6 : BASE - 6, 'text-anchor': 'middle', 'font-size': 11, style: 'fill:var(--text)' }, barValue(it.cents)));
      g.appendChild(svgEl('text', { x: x + 24, y: 166, 'text-anchor': 'middle', 'font-size': 11, style: 'fill:var(--muted)' }, it.label));
      var hit = svgEl('rect', { x: x, y: 0, width: W, height: H, fill: 'transparent', role: 'button', tabindex: 0, 'aria-label': it.title + ': ' + M().fmt(it.cents) });
      if (it.onClick) {
        hit.onclick = function () { it.onClick(); };
        hit.onkeydown = function (e) { if (e.key === 'Enter') it.onClick(); };
      }
      g.appendChild(hit);
      svg.appendChild(g);
    });
    var wrap = el('div', { class: 'chart-scroll' }, svg);
    requestAnimationFrame(function () { wrap.scrollLeft = wrap.scrollWidth; });
    return wrap;
  };

  App.ui.form = function (o) {
    var fields = o.fields || [], inputs = {}, errs = {};
    var general = el('div', { class: 'field-error' });
    var nodes = fields.map(function (f) {
      var id = 'f-' + f.name, v = f.value, input, list = null;
      if (f.type === 'select') {
        input = el('select', { id: id }, (f.options || []).map(function (op) {
          return el('option', { value: op.value, text: op.label });
        }));
      } else if (f.type === 'textarea') {
        input = el('textarea', { id: id });
      } else {
        input = el('input', {
          id: id,
          type: f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text',
          inputmode: f.type === 'money' ? 'decimal' : f.type === 'number' ? 'numeric' : null,
          placeholder: f.placeholder,
          autocomplete: 'off',
          list: f.suggestions ? 'dl-' + f.name : null
        });
        if (f.suggestions) list = el('datalist', { id: 'dl-' + f.name }, f.suggestions.map(function (s) {
          return el('option', { value: s });
        }));
      }
      input.value = f.type === 'money' ? (v == null ? '' : M().fmtPlain(v))
        : f.type === 'date' ? (v || App.today())
        : (v == null ? '' : String(v));
      inputs[f.name] = input;
      errs[f.name] = el('div', { class: 'field-error' });
      return el('div', { class: 'field' }, el('label', { for: id, text: f.label }), input, list, errs[f.name]);
    });

    function parse(f) {
      var r = inputs[f.name].value.trim(), c;
      if (r === '') {
        if (f.required) throw new Error('Campo obrigatório');
        return f.type === 'money' || f.type === 'number' ? null : '';
      }
      if (f.type === 'money') {
        c = M().parseBRL(r);
        if (c === null) throw new Error('Valor inválido');
        return c;
      }
      if (f.type === 'number') {
        if (!/^-?\d+$/.test(r)) throw new Error('Número inválido');
        return parseInt(r, 10);
      }
      if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(r)) throw new Error('Data inválida');
      return r;
    }
    function setErr(msg) { general.textContent = msg; }
    // false = keep the sheet open silently; string = show as error; otherwise close
    function finish(res) {
      if (res === false) return;
      if (typeof res === 'string') return setErr(res);
      App.ui.close();
    }
    function submit(e) {
      e.preventDefault();
      var values = {}, bad = false;
      general.textContent = '';
      fields.forEach(function (f) {
        errs[f.name].textContent = '';
        try { values[f.name] = parse(f); }
        catch (err) { errs[f.name].textContent = err.message; bad = true; }
      });
      if (bad) return;
      try { finish(o.onSubmit(values)); }
      catch (err) { setErr(err.message); }
    }

    var extras = (o.extraButtons || []).map(function (b) {
      return el('button', {
        type: 'button', class: 'btn ' + (b.class || 'btn-ghost'), text: b.text,
        onclick: function () {
          general.textContent = '';
          try { finish(b.onClick()); }
          catch (err) { setErr(err.message); }
        }
      });
    });
    var backdrop = el('div', {
      class: 'sheet-backdrop',
      onclick: function (e) { if (e.target === backdrop) App.ui.close(); }
    }, el('div', { class: 'sheet' },
      el('h2', { text: o.title }),
      el('form', { onsubmit: submit }, nodes, general,
        el('div', { class: 'btn-row' }, extras,
          el('button', { type: 'button', class: 'btn btn-ghost', text: 'Cancelar', onclick: App.ui.close }),
          el('button', { type: 'submit', class: 'btn btn-primary', text: o.submitText || 'Salvar' })))));
    $('sheet-root').textContent = '';
    $('sheet-root').appendChild(backdrop);
  };

  // ---------- shell ----------
  function clampMonth() {
    var lo = M().firstMonth(App.state), hi = M().addMonths(App.currentYm(), 12);
    if (App.month < lo) App.month = lo;
    if (App.month > hi) App.month = hi;
  }
  function updateHeader() {
    var lbl = M().monthLabel(App.month);
    $('month-label').textContent = lbl.charAt(0).toUpperCase() + lbl.slice(1);
    $('prev-month').disabled = App.month <= M().firstMonth(App.state);
    $('next-month').disabled = App.month >= M().addMonths(App.currentYm(), 12);
  }

  App.render = function () {
    clampMonth();
    updateHeader();
    kids(document.querySelectorAll('.tabbar button[data-tab]')).forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === App.tab);
    });
    var view = $('view');
    view.textContent = '';
    if (!App.state.setupDone) return renderSetup(view);
    if (App.tab === 'ajustes') return renderSettings(view);
    var fn = tabs[App.tab];
    if (!fn) return view.appendChild(el('div', { class: 'empty', text: 'Em construção' }));
    var box = el('div');
    view.appendChild(box);
    fn(box);
  };

  function load() {
    var raw;
    try { raw = localStorage.getItem(KEY); } catch (e) { return M().newState(); }
    if (raw === null) return M().newState();
    try { return M().migrate(JSON.parse(raw)); }
    catch (e) {
      corrupt = true;
      try { localStorage.setItem(KEY + '.corrompido', raw); } catch (e2) { /* state falls back to new anyway */ }
      return M().newState();
    }
  }

  App.start = function () {
    App.state = load();
    App.month = App.currentYm();
    App.tab = 'mes';
    $('prev-month').onclick = function () { App.month = M().addMonths(App.month, -1); App.render(); };
    $('next-month').onclick = function () { App.month = M().addMonths(App.month, 1); App.render(); };
    $('btn-settings').onclick = function () { App.goTo('ajustes'); };
    kids(document.querySelectorAll('.tabbar button[data-tab]')).forEach(function (b) {
      b.onclick = function () { App.goTo(b.getAttribute('data-tab')); };
    });
    if (location.protocol.indexOf('http') === 0 && 'serviceWorker' in navigator) {
      // A new version takes over in the background: reload once so the open app shows it.
      var hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (hadController) location.reload();
      });
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
    App.render();
    if (corrupt) App.ui.toast('Dados salvos estavam inválidos: cópia em financas.v1.corrompido');
  };

  // ---------- setup ----------
  function renderSetup(view) {
    var s = App.state;
    var boxIn = s.boxes.map(function (b) {
      var money = el('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00' });
      money.value = b.initialCents ? M().fmtPlain(b.initialCents) : '';
      var bank = el('input', { type: 'text' });
      bank.value = b.bank || '';
      return {
        box: b, money: money, bank: bank,
        node: el('div', { class: 'card' }, el('h3', { text: b.name }),
          field('Saldo atual', money), field('Banco (anotação)', bank))
      };
    });
    var salary = el('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00' });
    view.appendChild(el('form', {
      class: 'setup',
      onsubmit: function (e) {
        e.preventDefault();
        var bad = false;
        var cents = boxIn.map(function (x) {
          var r = x.money.value.trim(), c = r ? M().parseBRL(r) : 0;
          if (c === null) bad = true;
          return c;
        });
        var sr = salary.value.trim(), sal = sr ? M().parseBRL(sr) : null;
        if (bad || (sr && sal === null)) return App.ui.toast('Valor inválido');
        boxIn.forEach(function (x, i) { x.box.initialCents = cents[i]; x.box.bank = x.bank.value.trim(); });
        if (sal !== null) s.salary = { amountCents: sal, startMonth: s.startMonth };
        s.setupDone = true;
        App.tab = 'mes';
        App.save();
        App.ui.toast('Cadastre contas fixas em Ajustes e seus ativos em Investimentos');
      }
    },
      el('h2', { text: 'Bem-vindo' }),
      boxIn.map(function (x) { return x.node; }),
      el('div', { class: 'card' }, field('Salário líquido mensal (opcional)', salary)),
      el('button', { type: 'submit', class: 'btn btn-primary', text: 'Começar' })));
  }

  // ---------- Ajustes ----------
  function renderSettings(view) {
    var s = App.state, ym = App.month, cats = App.ui.catOptions();
    var bills = s.bills.filter(function (b) { return b.startMonth <= ym && (!b.endMonth || ym <= b.endMonth); });
    var file = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
    file.onchange = function () {
      var f = file.files[0];
      file.value = '';
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        var obj;
        try { obj = M().migrate(JSON.parse(r.result)); }
        catch (e) { return App.ui.toast('Arquivo inválido'); }
        // Nothing is written until migrate passes and the user confirms.
        if (App.ui.confirm('Substituir todos os dados pelos do backup?')) {
          App.state = obj;
          App.save();
          App.ui.toast('Backup restaurado');
        }
      };
      r.onerror = function () { App.ui.toast('Arquivo inválido'); };
      r.readAsText(f);
    };

    function salaryForm() {
      var old = s.salary;
      App.ui.form({
        title: 'Salário líquido',
        fields: [{ name: 'amount', label: 'Valor mensal (vazio = sem salário)', type: 'money', value: old ? old.amountCents : null }],
        onSubmit: function (v) {
          s.salary = v.amount === null ? null : { amountCents: v.amount, startMonth: old ? old.startMonth : ym };
          App.save();
        }
      });
    }

    function billForm(b) {
      var isNew = !b;
      App.ui.form({
        title: isNew ? 'Nova conta fixa' : 'Editar conta fixa',
        fields: [
          { name: 'name', label: 'Nome', type: 'text', required: true, value: b ? b.name : '', suggestions: M().nameSuggestions(s) },
          { name: 'amount', label: 'Valor', type: 'money', required: true, value: b ? b.amountCents : null },
          { name: 'dueDay', label: 'Dia do vencimento', type: 'number', required: true, value: b ? b.dueDay : '' },
          { name: 'cat', label: 'Categoria', type: 'select', options: cats, value: b ? M().normalizeCat(s, b.categoryId) : 'outros' }
        ],
        onSubmit: function (v) {
          if (v.dueDay < 1 || v.dueDay > 31) return 'Dia entre 1 e 31';
          if (isNew) {
            s.bills.push({ id: M().uid(), name: v.name, amountCents: v.amount, dueDay: v.dueDay, categoryId: v.cat, startMonth: ym, endMonth: null });
          } else {
            b.name = v.name; b.amountCents = v.amount; b.dueDay = v.dueDay; b.categoryId = v.cat;
          }
          App.save();
        },
        extraButtons: isNew ? [] : [{
          text: 'Apagar', class: 'btn-danger',
          onClick: function () {
            if (!App.ui.confirm('Apagar conta fixa a partir deste mês?')) return false;
            var prev = M().addMonths(ym, -1);
            if (prev < b.startMonth) s.bills.splice(s.bills.indexOf(b), 1);
            else b.endMonth = prev;
            App.save();
          }
        }]
      });
    }

    function catForm(c) {
      App.ui.form({
        title: c ? 'Editar categoria' : 'Nova categoria',
        fields: [{ name: 'name', label: 'Nome', type: 'text', required: true, value: c ? c.name : '' }],
        onSubmit: function (v) {
          if (c) c.name = v.name;
          else s.categories.push({ id: M().uid(), name: v.name });
          App.save();
        },
        extraButtons: c && c.id !== 'outros' ? [{
          text: 'Apagar', class: 'btn-danger',
          onClick: function () {
            if (!App.ui.confirm('Apagar categoria? Lançamentos vão para Outros.')) return false;
            M().deleteCategory(s, c.id);
            App.save();
          }
        }] : []
      });
    }

    function boxForm(b) {
      App.ui.form({
        title: b.name,
        fields: [
          { name: 'bank', label: 'Banco (anotação)', type: 'text', value: b.bank || '' },
          { name: 'initial', label: 'Saldo inicial', type: 'money', value: b.initialCents }
        ],
        onSubmit: function (v) {
          b.bank = v.bank;
          b.initialCents = v.initial || 0;
          App.save();
        }
      });
    }

    view.appendChild(el('h2', { text: 'Ajustes' }));
    view.appendChild(App.ui.section('Salário', App.ui.card(App.ui.row({
      title: s.salary ? 'Salário líquido mensal' : 'Sem salário',
      sub: s.salary ? 'desde ' + M().monthShort(s.salary.startMonth) : '',
      cents: s.salary ? s.salary.amountCents : null,
      onClick: salaryForm,
      right: btn('Editar', salaryForm)
    }))));
    view.appendChild(App.ui.section('Contas fixas', App.ui.card(
      bills.length ? bills.map(function (b) {
        return App.ui.row({
          title: b.name,
          sub: 'vence dia ' + b.dueDay + ' · ' + M().catName(s, b.categoryId),
          cents: b.amountCents,
          onClick: function () { billForm(b); }
        });
      }) : el('div', { class: 'empty', text: 'Nenhuma conta fixa neste mês' }),
      el('div', { class: 'btn-row' }, btn('+ Conta fixa', function () { billForm(null); }, 'btn-primary'))
    )));
    view.appendChild(App.ui.section('Categorias', App.ui.card(
      s.categories.map(function (c) {
        return App.ui.row({ title: c.name, onClick: function () { catForm(c); } });
      }),
      el('div', { class: 'btn-row' }, btn('+ Categoria', function () { catForm(null); }, 'btn-primary'))
    )));
    view.appendChild(App.ui.section('Caixinhas (saldo inicial)', App.ui.card(
      s.boxes.map(function (b) {
        return App.ui.row({
          title: b.name,
          sub: (b.bank || 'sem banco') + ' · saldo inicial',
          cents: b.initialCents,
          onClick: function () { boxForm(b); }
        });
      })
    )));
    view.appendChild(App.ui.section('Backup', App.ui.card(
      el('div', { class: 'btn-row' },
        btn('Fazer backup', function () {
          App.ui.download('midas-backup-' + App.today() + '.json', JSON.stringify(s, null, 2), 'application/json');
        }, 'btn-primary'),
        btn('Restaurar', function () { file.click(); })),
      file
    )));
    view.appendChild(el('div', { class: 'btn-row' }, btn('Voltar', function () { App.goTo('mes'); })));
  }

  document.addEventListener('DOMContentLoaded', App.start);
})();
