(() => {
  'use strict';

  const data = window.ML_DATA;
  const {chapters, sections, pageCounts, notes, errata, noteLinks, pageToQuestions, groupToQuestions, explanations = {}} = data;
  const STORAGE = 'ml210.practice.v1';
  const TYPE = {选: '选择题', 填: '填空题', 算: '计算题', 补: '代码补全', 简: '简答题', 编: '完整编程'};
  const SOURCE = {'!': '依课件改编', '~': '换数据变式', '': '考点巩固'};
  const GROUP = {例: '编号例题', 实: '课堂示例', 码: '代码示例', 图: '图示', 讲: '讲义'};
  const TABS = ['reader', 'practice', 'review'];
  const STATUS = {all: '全部状态', fresh: '未作答', known: '已掌握', review: '待复习', star: '已收藏'};
  const $ = id => document.getElementById(id);
  const esc = (value = '') => {
    const text = (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') ? String(value) : '';
    return text.replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
  };
  const pad = n => String(n).padStart(2, '0');
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const own = (value, key) => Object.hasOwn(value, key);
  const range = (a, b) => Array.from({length: b - a + 1}, (_, i) => a + i);
  const pageLabel = g => g.a === g.b ? `P.${g.a}` : `P.${g.a}–${g.b}`;
  const imageSrc = (chapter, page) => {
    const key = `${chapter}_${page}`;
    return data.images ? `data:image/webp;base64,${data.images[key]}` : `ml_assets/pages/${key}.webp`;
  };

  const views = sections.map(groups => ({
    page: (groups.find(g => g.t === '例') || groups[0]).a,
    tab: 'reader', catalog: 'all', source: 'all', type: 'all', status: 'all', rapid: false,
    opens: {practice: new Set(), review: new Set()}, scroll: {}, groupLinks: false, catalogScroll: 0
  }));
  let ch = 1;
  let mountedChapter = 0;
  let activeTab = '';
  let pendingImport;
  let preview;
  let lightbox;
  let toastTimer;
  let storageProtected = false;
  let book = Object.create(null);
  try {
    const stored = localStorage.getItem(STORAGE);
    if (stored !== null) {
      const parsed = JSON.parse(stored);
      if (!isRecord(parsed)) throw new Error('invalid progress');
      book = parsed;
    }
  } catch {
    storageProtected = true;
    warn('无法读取原有进度。原存储已保留，本次改动仅保存在页面内。可先导出本次记录，或通过进度管理导入备份。');
  }

  const V = () => views[ch - 1];
  const C = () => chapters[ch - 1];
  const groupAt = (chapter, page) => sections[chapter - 1].find(g => g.a <= page && page <= g.b);
  const keyFor = (chapter, number) => `${chapter}-${number}`;
  const record = (chapter, number) => {
    const value = book[keyFor(chapter, number)];
    return isRecord(value) ? value : {};
  };
  const needsReview = z => z.g === -1 || Boolean(z.star);
  const stats = (chapter, questions) => ({
    known: questions.filter(q => record(chapter, q.n).g === 1).length,
    review: questions.filter(q => needsReview(record(chapter, q.n))).length
  });

  function warn(message) {
    $('storage-warning').textContent = message;
    $('storage-warning').hidden = !message;
  }

  function toast(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2300);
  }

  function save() {
    if (storageProtected) return;
    try {
      localStorage.setItem(STORAGE, JSON.stringify(book));
      warn('');
    } catch {
      warn('浏览器无法保存本次进度。可从进度管理导出 JSON。');
    }
  }

  function changeRecord(number, changes, remove = []) {
    const key = keyFor(ch, number);
    const next = {...record(ch, number), ...changes};
    remove.forEach(name => delete next[name]);
    book[key] = next;
    save();
    renderStats();
  }

  function button(text, action, value = '', style = '', extra = '') {
    return `<button type="button" class="${style}" data-action="${action}" data-value="${esc(value)}" ${extra}>${text}</button>`;
  }

  function pill(text, variant = '') {
    return `<span class="pill ${variant}">${esc(text)}</span>`;
  }

  const errorKeys = chapter => Object.keys(errata).filter(key => key.startsWith(`${chapter}_`));
  const exampleCount = chapter => sections[chapter - 1].filter(g => g.t === '例').length;

  function renderStats() {
    const totals = {known: 0, review: 0};
    chapters.forEach((chapter, i) => {
      const s = stats(i + 1, chapter.qs);
      totals.known += s.known;
      totals.review += s.review;
      const item = $('chapters').children[i];
      item.setAttribute('aria-current', i + 1 === ch ? 'true' : 'false');
      item.querySelector('progress').value = s.known;
      item.querySelector('.nav-progress').textContent = `${s.known}/${chapter.qs.length}`;
    });
    $('course-progress').innerHTML = `<div><strong>${totals.known}</strong><small>已掌握 / 210</small></div>
      <div><strong>${totals.review}</strong><small>待复习</small></div>`;
    const s = stats(ch, C().qs);
    $('chapter-stats').innerHTML = [
      [`${pageCounts[ch - 1]} 页 · ${exampleCount(ch)} 组`, '课件 / 编号例题'],
      [`${errorKeys(ch).length} 条`, '纠错与核对'],
      [`${s.known} / ${C().qs.length}`, '练习已掌握'],
      [`${s.review} 题`, '待复习']
    ].map(([count, label]) => `<div><strong>${count}</strong><small>${label}</small></div>`).join('');
  }

  function renderChapter() {
    $('breadcrumb').textContent = `第 ${ch} 讲 · ${C().name}`;
    $('chapter-number').textContent = `第 ${pad(ch)} 讲`;
    $('chapter-title').textContent = C().name;
    $('chapter-intro').textContent = C().intro;
    $('topics').innerHTML = C().topic.split(' · ').map(topic => pill(topic, 'blue')).join('');
    document.title = `${C().name} · 机器学习期末·分章练习`;
    mountReader();
    renderPractice();
    renderReview();
    renderStats();
  }

  function show(chapter, tab = views[chapter - 1].tab) {
    if (activeTab) V().scroll[activeTab] = window.scrollY;
    if (activeTab === 'reader') V().catalogScroll = $('catalog-list').scrollTop;
    ch = chapter;
    V().tab = tab;
    if (mountedChapter !== ch) {
      renderChapter();
      mountedChapter = ch;
    } else if (tab === 'review' && activeTab !== tab) {
      renderReview();
    } else if (tab === 'practice' && activeTab !== tab) {
      renderQuestions();
    }
    activeTab = tab;
    for (const name of TABS) {
      const selected = name === tab;
      $(name).hidden = !selected;
      $(`tab-${name}`).setAttribute('aria-selected', selected);
      $(`tab-${name}`).tabIndex = selected ? 0 : -1;
    }
    if (tab === 'reader') $('catalog-list').scrollTop = V().catalogScroll;
    window.scrollTo(0, V().scroll[tab] || 0);
    syncHash();
    closeMenu();
  }

  function errataCard(key, link = false) {
    const [kind, title, original, corrected, detail] = errata[key];
    const calculation = kind === '计算纠错';
    return `<section class="errata-card ${calculation ? 'calculation' : ''}" tabindex="-1">
      <div class="row wrap">${pill(kind, calculation ? 'amber' : 'cyan')}<small>AI 复核 · 非课件原文</small></div>
      <h3>${esc(title)}</h3>
      <dl><dt>课件原文摘述</dt><dd>${esc(original)}</dd>
        <dt>${calculation ? '更正结果' : '核对结果'}</dt><dd>${esc(corrected)}</dd>
        <dt>复核过程</dt><dd>${esc(detail)}</dd></dl>
      ${link ? button(`查看原页 P.${key.split('_')[1]}`, 'go-error', key) : ''}
    </section>`;
  }

  function mountReader() {
    $('reader').innerHTML = `<section class="card locator">
      <div class="row wrap"><h2>课件快速定位</h2><label>目录类型
        <select id="catalog-filter">${options({all: '全部页', 例: GROUP.例, 实: GROUP.实, 码: GROUP.码, error: '有纠错页'}, V().catalog)}</select>
      </label></div>
      <div class="chips">${sections[ch - 1].filter(g => g.t === '例').map(g =>
        button(`${esc(g.title.split(' · ')[0])} P.${g.a}`, 'go-page', `${ch}_${g.a}`, 'chip')).join('')}
        ${errorKeys(ch).map(key => button(`纠错 P.${key.split('_')[1]}`, 'go-error', key, 'chip amber')).join('')}</div>
    </section>
    <div class="reader-layout">
      <div class="reading-column"><div id="current-slide"></div><div id="page-errata"></div><div id="page-companions"></div></div>
      <aside class="card catalog" aria-label="本讲目录"><h2>本讲目录</h2><div id="catalog-list"></div></aside>
    </div>`;
    renderPage();
  }

  function renderCatalog() {
    const list = $('catalog-list');
    const scroll = list.scrollTop;
    const groups = sections[ch - 1];
    if (V().catalog === 'error') {
      list.innerHTML = errorKeys(ch).map(key => {
        const page = Number(key.split('_')[1]);
        return button(`<small>P.${page} · ${esc(errata[key][0])}</small><span>${esc(errata[key][1])}</span>`,
          'go-error', key, '', `aria-current="${V().page === page}"`);
      }).join('');
    } else {
      list.innerHTML = groups.filter(g => V().catalog === 'all' || V().catalog === g.t).map(g =>
        button(`<small>${pageLabel(g)} · ${GROUP[g.t]}</small><span>${esc(g.title)}</span>`,
          'go-page', `${ch}_${g.a}`, '', `aria-current="${g === groupAt(ch, V().page)}"`)).join('');
    }
    if (!list.innerHTML) list.textContent = '本讲暂无此类型的目录项。';
    list.scrollTop = scroll || V().catalogScroll;
  }

  function relatedRows(numbers, group = false) {
    if (!numbers.length) return group ? '<p>本组暂无其他关联练习。</p>' :
      `<p>本页暂无直接关联练习。</p>${button('进入本讲刷题', 'tab', 'practice')}`;
    return `<div class="linked-questions">${numbers.map(n => {
      const q = C().qs[n - 1];
      return button(`<strong>${pad(n)} · ${esc(q.title)}</strong><span>${pill(TYPE[q.k])} ${sourcePill(q.s)}</span>`,
        'go-question', `${ch}-${n}`);
    }).join('')}</div>`;
  }

  function renderPage() {
    const view = V();
    const page = view.page;
    const key = `${ch}_${page}`;
    const group = groupAt(ch, page);
    const count = pageCounts[ch - 1];
    $('current-slide').innerHTML = `<article class="card slide">
      <div class="slide-heading"><div class="row wrap">${pill(GROUP[group.t], 'blue')}<small>PDF 第 ${page} / ${count} 页</small></div>
        <h2>${esc(group.title)}</h2></div>
      <button class="slide-image" data-action="lightbox" aria-label="放大课件第 ${page} 页">
        <img src="${imageSrc(ch, page)}" alt="第 ${ch} 讲课件，第 ${page} 页"></button>
      <div class="slide-controls">
        <div class="row wrap">
          ${button('‹ 上一页', 'page-step', -1, '', page === 1 ? 'disabled' : '')}
          <label class="group-select">组内 <select id="group-page" aria-label="组内页码">${range(group.a, group.b).map(p =>
            `<option value="${p}" ${p === page ? 'selected' : ''}>${p - group.a + 1} / ${group.b - group.a + 1}（P.${p}）</option>`).join('')}</select></label>
          ${button('下一页 ›', 'page-step', 1, '', page === count ? 'disabled' : '')}
        </div>
        <form id="jump-form" class="row wrap"><label for="jump-page">跳至</label>
          <input type="number" id="jump-page" min="1" max="${count}" required value="${page}">
          <button>跳转</button>${button('放大 / 全屏', 'lightbox', '', 'ghost')}</form>
        <label class="dim-switch"><input type="checkbox" id="dim-pages" ${document.documentElement.classList.contains('dim-pages') ? 'checked' : ''}> 柔和亮度</label>
      </div></article>`;
    $('page-errata').innerHTML = errata[key] ? errataCard(key) : '';
    const noteKey = own(notes, key) ? key : `${ch}_${group.a}`;
    const groupOnly = groupToQuestions[`${ch}_${group.a}`].filter(n => !pageToQuestions[key].includes(n));
    const annotation = notes[noteKey] ? `<section class="card companion">
      <h2>AI 补充解析 <small>· 非课件原文</small></h2>
      ${noteKey !== key ? `<p class="caption">本组解析 · 原挂载 P.${group.a}</p>` : ''}
      ${prose(notes[noteKey])}${(noteLinks[noteKey] || []).map(target =>
        button(`查看关联纠错 P.${target.split('_')[1]}`, 'go-error', target, 'secondary')).join('')}
      </section>` : '';
    $('page-companions').innerHTML = `${annotation}
      <section class="card companion"><h2>关联练习</h2>${relatedRows(pageToQuestions[key])}
        ${group.b > group.a ? `<details id="group-links" ${view.groupLinks ? 'open' : ''}>
          <summary>本组其他关联练习（${groupOnly.length}）</summary>${relatedRows(groupOnly, true)}</details>` : ''}</section>
      <section class="card companion"><label for="page-note"><strong>本页个人笔记</strong></label>
        <textarea id="page-note" rows="3" placeholder="记录原页上的疑点或解题思路">${esc(book[`page${key}`])}</textarea></section>`;
    renderCatalog();
  }

  function goPage(chapter, page, error = false, scroll = true) {
    if (page < 1 || page > pageCounts[chapter - 1] || !Number.isInteger(page)) return;
    const wasReading = chapter === ch && activeTab === 'reader';
    const alreadyMounted = mountedChapter === chapter;
    const changed = views[chapter - 1].page !== page;
    views[chapter - 1].page = page;
    if (!wasReading) show(chapter, 'reader');
    if (changed && alreadyMounted) renderPage();
    syncHash();
    if (scroll) {
      const target = error ? $('page-errata').firstElementChild : $('current-slide');
      target?.scrollIntoView({block: 'start'});
    }
  }

  function options(values, selected) {
    return Object.entries(values).map(([value, label]) =>
      `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`).join('');
  }

  const sourcePill = source => pill(SOURCE[source], source === '~' ? 'amber' : source === '!' ? 'blue' : '');

  function prose(text) {
    if (!text) return '';
    const lines = text.split('\n');
    const blocks = [];
    let paragraph = [];
    const flush = () => {
      if (paragraph.length) blocks.push(`<p>${paragraph.map(esc).join('<br>')}</p>`);
      paragraph = [];
    };
    const cells = line => line.trim().split(/\s+/);
    const row = line => /^(?:\S+\s+){3,}\S+\s*$/.test(line.trim()) &&
      /^[\x20-\x7e±−＋×·]+$/.test(line) && (/\s{2,}/.test(line) || /^\s*(?:X\d*|Y)\s/.test(line));
    for (let i = 0; i < lines.length;) {
      if (row(lines[i])) {
        const width = cells(lines[i]).length;
        let end = i + 1;
        while (end < lines.length && row(lines[end]) && cells(lines[end]).length === width) end++;
        if (end - i >= 2) {
          flush();
          const rows = lines.slice(i, end).map(cells);
          const sampleTable = rows.every(([heading]) => /^(?:X\d*|Y)$/.test(heading));
          const head = sampleTable ? ['变量', ...range(1, width - 1).map(String)] : rows.shift();
          blocks.push(`<div class="table-wrap" tabindex="0"><table><thead><tr>${head.map(cell => `<th scope="col">${esc(cell)}</th>`).join('')}</tr></thead>
            <tbody>${rows.map(([first, ...rest]) => `<tr><th scope="row">${esc(first)}</th>${rest.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
          i = end;
          continue;
        }
      }
      if (lines[i].trim()) paragraph.push(lines[i]);
      else flush();
      i++;
    }
    flush();
    return blocks.join('');
  }

  function codeBlock(code) {
    const token = /#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|[①②③④⑤⑥⑦⑧⑨⑩]|\b(?:from|import|as|def|return|if|elif|else|for|in|while|and|or|not|is|True|False|None|lambda|with|class|raise|continue|break)\b|\b\d+(?:\.\d+)?(?:e[-+]?\d+)?\b/g;
    let highlighted = '';
    let start = 0;
    for (const match of code.matchAll(token)) {
      const value = match[0];
      const kind = /^[①-⑩]$/.test(value) ? 'hole' : /^[#'"]/.test(value) ? 'literal' :
        /^\d/.test(value) ? 'number' : 'keyword';
      highlighted += esc(code.slice(start, match.index)) + `<span class="token-${kind}">${esc(value)}</span>`;
      start = match.index + value.length;
    }
    return `<div class="code-block"><div class="code-heading"><span>Python</span>${button('复制代码', 'copy', '', 'ghost')}</div>
      <pre><code>${highlighted}${esc(code.slice(start))}</code></pre></div>`;
  }

  function questionBody(q) {
    if (q.k !== '补') return prose(q.body);
    const lines = q.body.split('\n');
    const firstCode = lines.findIndex((line, index) => index > 0 && /^\s*[\x20-\x7e①-⑩]+$/.test(line) && line.trim());
    if (firstCode === -1) return prose(q.body);
    const lastCode = lines.findIndex((line, index) => index > firstCode && /^\s*[\u3400-\u9fff]/.test(line));
    const end = lastCode === -1 ? lines.length : lastCode;
    return prose(lines.slice(0, firstCode).join('\n')) + codeBlock(lines.slice(firstCode, end).join('\n')) +
      prose(lines.slice(end).join('\n'));
  }

  function inline(text) {
    return esc(text).replace(/`([^`\n]+)`/g, '<code>$1</code>');
  }

  function questionAnswer(q, chapter = ch) {
    const exp = explanations[`${chapter}-${q.n}`];
    if (exp) {
      let answerHtml;
      if (q.k === '选') {
        answerHtml = `<p class="ref-choice"><strong>正确选项 ${q.correct} · ${inline(q.opts[q.correct.charCodeAt(0) - 65])}</strong></p>`;
      } else if (q.k === '编') {
        answerHtml = `${codeBlock(q.ans)}<p class="ref-summary">${inline(exp.answer)}</p>`;
      } else {
        answerHtml = `<div class="ref-value">${inline(exp.answer)}</div>`;
      }
      const stepsHtml = (exp.steps || []).map(step => `<li>${inline(step)}</li>`).join('');
      const tipHtml = exp.tip ? `<p class="explain-tip"><strong>易错提醒：</strong>${inline(exp.tip)}</p>` : '';
      return `<div class="ref-answer"><div class="ref-label">参考答案</div>${answerHtml}</div>
        <div class="ref-explain"><div class="ref-label">详细解析</div><ol class="explain-steps">${stepsHtml}</ol>${tipHtml}</div>`;
    }
    const answer = q.k === '编' ? codeBlock(q.ans) : prose(q.ans);
    const correct = q.k === '选' ? `<p><strong>正确选项 ${q.correct} · ${esc(q.opts[q.correct.charCodeAt(0) - 65])}</strong></p>` : '';
    return `<h4>参考答案与解析</h4>${correct}${answer}${prose(q.note)}`;
  }

  function questionCard(q, viewName) {
    const state = record(ch, q.n);
    const practice = viewName === 'practice';
    const open = V().opens[viewName].has(q.n) || (practice && V().rapid);
    const graded = state.g === 1 || state.g === -1;
    const code = q.k === '补' || q.k === '编';
    const fields = q.k === '选' ? `<fieldset class="choices"><legend class="sr-only">选择一个答案</legend>
      ${q.opts.map((opt, i) => {
        const letter = String.fromCharCode(65 + i);
        const feedback = graded && letter === q.correct ? 'right' : graded && letter === state.pick ? 'wrong' : '';
        return `<label class="choice ${feedback}"><input type="radio" name="${viewName}-q${q.n}" value="${letter}" ${letter === state.pick ? 'checked' : ''}>
          <b>${letter}</b> ${esc(opt)}</label>`;
      }).join('')}</fieldset>` :
      `<textarea class="answer-input ${code ? 'code-input' : ''}" aria-label="第 ${q.n} 题作答" spellcheck="${code ? 'false' : 'true'}"
        rows="${q.k === '编' ? 7 : q.k === '补' ? 4 : q.k === '填' ? 2 : 3}" placeholder="在这里写下你的作答">${esc(state.text)}</textarea>`;
    const status = state.g === 1 ? '已掌握' : state.g === -1 ? '待复习' : '';
    return `<article class="card question" id="${viewName}-q${q.n}" data-number="${q.n}" tabindex="-1">
      <header class="question-top"><div class="row wrap"><span class="question-number">${pad(q.n)}</span>${pill(TYPE[q.k])}${sourcePill(q.s)}</div>
        <div class="row wrap">${button(`参考课件 P.${esc(q.r)}`, 'preview', q.n, 'ghost')}
          ${button(state.star ? '★' : '☆', 'star', q.n, 'ghost star', `aria-label="收藏第 ${q.n} 题" aria-pressed="${Boolean(state.star)}"`)}</div></header>
      <h3>${esc(q.title)}</h3><div class="question-body">${questionBody(q)}</div>
      ${fields}
      <div class="question-actions row wrap">
        ${q.k === '选' ? button('提交判分', 'grade', q.n, 'primary', state.pick ? '' : 'disabled') : ''}
        ${button(open ? '收起参考答案' : '展开参考答案', 'answer', q.n, q.k === '选' ? '' : 'primary',
          `aria-expanded="${open}" ${practice && V().rapid ? 'disabled' : ''}`)}
        ${button('重置', 'reset', q.n, 'ghost')}
        ${!practice && needsReview(state) ? button('移出待复习', 'remove', q.n, 'ghost') : ''}
        ${status ? pill(status, state.g === 1 ? 'green' : 'red') : ''}
      </div>
      <section class="reference" ${open ? '' : 'hidden'} aria-label="参考答案与详细解析">
        ${questionAnswer(q, ch)}
        <div class="row wrap ref-grade">${button('✓ 已掌握', 'rate-known', q.n, 'secondary')}
          ${button('需复习', 'rate-review', q.n)}</div>
      </section></article>`;
  }

  function filtered(q) {
    const view = V();
    const state = record(ch, q.n);
    if (view.source !== 'all' && q.s !== view.source) return false;
    if (view.type !== 'all' && q.k !== view.type) return false;
    switch (view.status) {
      case 'fresh': return !state.g && !state.pick && !(typeof state.text === 'string' && state.text.trim());
      case 'known': return state.g === 1;
      case 'review': return needsReview(state);
      case 'star': return Boolean(state.star);
      default: return true;
    }
  }

  function renderPractice() {
    const view = V();
    $('practice').innerHTML = `<p class="notice">练习由 AI 整理，包含依课件改编、换数据变式和考点巩固。原题请查看「课件原题与示例」。</p>
      <section class="card practice-tools">
        <div class="filters"><label>来源<select id="source-filter">${options({all: '全部来源', ...SOURCE}, view.source)}</select></label>
        <label>题型<select id="type-filter">${options({all: '全部题型', ...TYPE}, view.type)}</select></label>
        <label>状态<select id="status-filter">${options(STATUS, view.status)}</select></label></div>
        <div id="practice-mode" class="segmented" aria-label="练习模式">
          ${button('刷题模式', 'mode', 'practice', '', `aria-pressed="${!view.rapid}"`)}
          ${button('背题速览模式', 'mode', 'rapid', '', `aria-pressed="${view.rapid}"`)}
        </div>
      </section><div id="question-list"></div>`;
    renderQuestions();
  }

  function renderQuestions() {
    const pinned = C().qs.find(q => q.n === V().pinned && !filtered(q));
    const list = C().qs.filter(q => q === pinned || filtered(q));
    const notice = pinned ? `<div class="notice pin-notice">第 ${pad(pinned.n)} 题来自直接定位，当前筛选仍然有效。
      ${button('收起定位题', 'clear-pin', '', 'ghost')}</div>` : '';
    $('question-list').innerHTML = notice + (list.length ? Object.entries(TYPE).map(([kind, name]) => {
      const questions = list.filter(q => q.k === kind);
      return questions.length ? `<section class="question-group"><h2>${name} <small>${questions.length} 题</small></h2>
        ${questions.map(q => questionCard(q, 'practice')).join('')}</section>` : '';
    }).join('') : '<p class="card empty">没有符合当前筛选条件的练习。</p>');
  }

  function renderReview() {
    const keys = errorKeys(ch);
    const queued = C().qs.filter(q => needsReview(record(ch, q.n)));
    $('review').innerHTML = `<section class="review-errors"><h2>本讲课件纠错与核对 <small>${keys.length} 条</small></h2>
      ${keys.length ? keys.map(key => errataCard(key, true)).join('') : '<p class="card empty">本讲课件暂未记录勘误。</p>'}</section>
      <section class="question-group"><h2>待复习练习 <small>${queued.length} 题</small></h2>
      ${queued.length ? queued.map(q => questionCard(q, 'review')).join('') : '<p class="card empty">本讲暂无待复习练习。</p>'}</section>`;
  }

  function refreshQuestion(q, action) {
    const tab = activeTab;
    const card = $(`${tab}-q${q.n}`);
    const scroll = window.scrollY;
    if (tab === 'review' && !needsReview(record(ch, q.n))) renderReview();
    else if (tab === 'practice' && (!filtered(q) || V().pinned === q.n)) renderQuestions();
    else if (card) card.outerHTML = questionCard(q, tab);
    const next = $(`${tab}-q${q.n}`);
    const focus = next?.querySelector(`[data-action="${action}"]:not([disabled])`) || next;
    focus?.focus({preventScroll: true});
    window.scrollTo(0, scroll);
  }

  function goQuestion(chapter, number) {
    views[chapter - 1].pinned = number;
    if (chapter === ch && activeTab === 'practice') {
      renderQuestions();
      syncHash();
    } else {
      show(chapter, 'practice');
    }
    const card = $(`practice-q${number}`);
    if (card) {
      card.classList.remove('highlight');
      card.getBoundingClientRect();
      card.classList.add('highlight');
      card.focus({preventScroll: true});
      card.scrollIntoView({block: 'start'});
    }
  }

  function actOnQuestion(action, number) {
    const question = C().qs[number - 1];
    const state = record(ch, number);
    const opened = V().opens[activeTab];
    if (action === 'star') changeRecord(number, {star: !state.star});
    if (action === 'answer') {
      if (opened.has(number)) opened.delete(number);
      else opened.add(number);
    }
    if (action === 'grade' && state.pick && question.k === '选') {
      changeRecord(number, {g: state.pick === question.correct ? 1 : -1});
      opened.add(number);
      toast(state.pick === question.correct ? '回答正确' : `回答有误，正确选项为 ${question.correct}`);
    }
    if (action === 'rate-known') changeRecord(number, {g: 1});
    if (action === 'rate-review') changeRecord(number, {g: -1});
    if (action === 'reset') {
      if ((state.text || state.pick) && !window.confirm('清除这道题的作答与判分？')) return;
      changeRecord(number, {g: 0}, ['text', 'pick']);
      opened.delete(number);
    }
    if (action === 'remove') changeRecord(number, {star: false, g: state.g === -1 ? 0 : state.g});
    refreshQuestion(question, action);
  }

  function dialogHeader(title, dialog, description = '') {
    return `<header class="dialog-head"><div><h2 id="${dialog}-title">${title}</h2>${description ? `<p>${description}</p>` : ''}</div>
      ${button('关闭 ×', 'close', dialog, 'ghost')}</header>`;
  }

  function openDialog(id, content) {
    const dialog = $(id);
    dialog.setAttribute('aria-labelledby', `${id}-title`);
    dialog.innerHTML = content;
    if (!dialog.open) dialog.showModal();
  }

  function renderPreview() {
    const {chapter, question, index} = preview;
    const page = question.p[index];
    const key = `${chapter}_${page}`;
    const group = groupAt(chapter, page);
    openDialog('preview', `${dialogHeader('参考课件', 'preview', `第 ${chapter} 讲 · 第 ${question.n} 题`)}
      <div class="dialog-body">
        <div class="row wrap">${pill(GROUP[group.t], 'blue')}<span>P.${page} · ${index + 1} / ${question.p.length}</span></div>
        <h3>${esc(group.title)}</h3>
        <img class="preview-image" alt="第 ${chapter} 讲课件第 ${page} 页" src="${imageSrc(chapter, page)}">
        <div class="row wrap preview-tools">
          ${button('‹ 上一参考页', 'preview-step', -1, '', index ? '' : 'disabled')}
          ${button('下一参考页 ›', 'preview-step', 1, '', index + 1 < question.p.length ? '' : 'disabled')}
          ${button('在原页视图打开', 'preview-go', key, 'primary')}
        </div>${errata[key] ? errataCard(key) : ''}</div>`);
  }

  function renderLightbox() {
    const {chapter, page, zoom} = lightbox;
    const count = pageCounts[chapter - 1];
    openDialog('lightbox', `${dialogHeader(`第 ${chapter} 讲 · P.${page} / ${count}`, 'lightbox')}
      <div class="row wrap lightbox-tools">
        ${button('‹ 上一页', 'light-step', -1, '', page === 1 ? 'disabled' : '')}
        ${button('下一页 ›', 'light-step', 1, '', page === count ? 'disabled' : '')}
        ${button(zoom ? '适合窗口' : '原始尺寸', 'light-zoom', '', 'secondary', `aria-pressed="${zoom}"`)}
        ${button('全屏', 'fullscreen')}</div>
      <div class="lightbox-image ${zoom ? 'native' : ''}" tabindex="0" aria-label="课件原图，可滚动平移">
        <img src="${imageSrc(chapter, page)}" alt="第 ${chapter} 讲课件第 ${page} 页"></div>`);
  }

  function stepLightbox(delta) {
    const next = lightbox.page + delta;
    if (next >= 1 && next <= pageCounts[lightbox.chapter - 1]) {
      lightbox.page = next;
      goPage(lightbox.chapter, next, false, false);
      renderLightbox();
    }
  }

  const normalize = text => String(text).normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const searchGroups = [
    ['课件原页', sections.flatMap((groups, i) => groups.flatMap(g => range(g.a, g.b).map(page => ({
      chapter: i + 1, page, badge: GROUP[g.t], title: g.title,
      action: 'go-page', value: `${i + 1}_${page}`
    }))))],
    ['纠错条目', Object.entries(errata).map(([key, entry]) => {
      const [chapter, page] = key.split('_').map(Number);
      return {chapter, page, badge: entry[0], title: entry[1], extra: entry.join(' '), action: 'go-error', value: key};
    })],
    ['练习题', chapters.flatMap(({qs}, i) => qs.map(q => ({
      chapter: i + 1, pages: q.p, badge: TYPE[q.k], title: `${pad(q.n)} · ${q.title}`, extra: q.body,
      action: 'go-question', value: `${i + 1}-${q.n}`
    })))]
  ];
  function search(value) {
    const query = normalize(value);
    const pageQuery = /^(?:第(\d+)讲(?:p\.?)?|p\.?)(\d+)(?:页)?$/.exec(query);
    if (!query) {
      $('search-results').innerHTML = '<p class="caption">试试「例3.1」「P.22」或「第2讲 22」。</p>';
      return;
    }
    const html = searchGroups.map(([title, entries]) => {
      const seen = new Set();
      const found = entries.filter(entry => {
        if (pageQuery) return (!pageQuery[1] || entry.chapter === Number(pageQuery[1])) &&
          (entry.page === Number(pageQuery[2]) || entry.pages?.includes(Number(pageQuery[2])));
        const haystack = normalize(`第${entry.chapter}讲${chapters[entry.chapter - 1].name} ${entry.badge} ${entry.title} ${entry.extra || ''}`);
        const id = `${entry.chapter}:${entry.title}:${entry.action}`;
        if (seen.has(id) || !haystack.includes(query)) return false;
        seen.add(id);
        return true;
      });
      return found.length ? `<section class="search-group"><h3>${title} <small>${found.length} 项</small></h3>
        ${found.map(entry => button(`<small>第 ${entry.chapter} 讲${entry.page ? ` · P.${entry.page}` : ''} · ${esc(entry.badge)}</small><strong>${esc(entry.title)}</strong>`,
          entry.action, entry.value)).join('')}</section>` : '';
    }).join('');
    $('search-results').innerHTML = html || '<p>没有找到匹配结果。</p>';
  }

  function showSearch() {
    openDialog('overlay', `${dialogHeader('全局搜索', 'overlay')}
      <div class="dialog-body"><label class="sr-only" for="search-input">例题号、页码或关键词</label>
        <input id="search-input" class="search-input" type="search" placeholder="搜索例题号、页码、纠错或题干" autofocus>
        <div id="search-results" aria-live="polite"></div></div>`);
    search('');
    $('search-input').focus();
  }

  function showErrata() {
    openDialog('overlay', `${dialogHeader('纠错与核对', 'overlay', '3 处计算纠错 · 5 处图文、符号或精度说明')}
      <div class="dialog-body search-group">
        ${Object.entries(errata).map(([key, entry]) => {
          const [chapter, page] = key.split('_');
          return button(`<small>第 ${chapter} 讲 · P.${page} · ${esc(entry[0])}</small><strong>${esc(entry[1])}</strong>`, 'go-error', key);
        }).join('')}
      </div>`);
  }

  function showProgress() {
    pendingImport = undefined;
    openDialog('overlay', `${dialogHeader('导出 / 导入进度', 'overlay')}
      <div class="dialog-body"><p>进度 JSON 包含作答、收藏、掌握状态和课件页笔记，可在不同浏览器或离线包之间迁移。</p>
        <div class="row wrap">${button('导出进度 JSON', 'export', '', 'primary')}
          ${button('选择 JSON 文件', 'pick-import')}
          <input id="import-file" type="file" accept=".json,application/json" hidden></div>
        <div id="import-preview" aria-live="polite"></div></div>`);
  }

  function exportProgress() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(book, null, 2)], {type: 'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = '机器学习期末-进度.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function mergeRecords(previous, incoming) {
    const entries = Object.entries(incoming).map(([key, value]) => [
      key, own(previous, key) && isRecord(previous[key]) && isRecord(value) ? mergeRecords(previous[key], value) : value
    ]);
    return {...previous, ...Object.fromEntries(entries)};
  }

  async function inspectImport(file) {
    pendingImport = undefined;
    const target = $('import-preview');
    if (!file || !target) return;
    try {
      const incoming = JSON.parse(await file.text());
      if (!target.isConnected || $('import-file').files[0] !== file) return;
      if (!isRecord(incoming)) throw new Error('invalid JSON');
      const keys = Object.keys(incoming);
      const conflict = keys.filter(key => own(book, key) && JSON.stringify(book[key]) !== JSON.stringify(incoming[key])).length;
      const added = keys.filter(key => !own(book, key)).length;
      const retained = Object.keys(book).filter(key => !own(incoming, key)).length;
      pendingImport = incoming;
      target.innerHTML = `<section class="notice import-summary"><h3>${esc(file.name)}</h3>
        <p>文件含 ${keys.length} 项记录。新增 ${added} 项，内容冲突 ${conflict} 项，本地独有 ${retained} 项。</p>
        <p>合并将保留本地独有的记录和字段，同名冲突以导入文件为准。覆盖将采用文件内的整份进度。</p>
        <div class="row wrap">${button('合并进度', 'import', 'merge', 'primary')}
        ${button('覆盖进度', 'import', 'replace')}</div></section>`;
    } catch {
      if (target.isConnected && $('import-file').files[0] === file) target.textContent = '文件无法读取，或顶层不是 JSON 对象。';
    }
  }

  function restoreProgress(operation) {
    if (!pendingImport) return;
    if ((operation === 'replace' || storageProtected) && !window.confirm('确认写入导入后的进度？建议先导出当前记录。')) return;
    book = operation === 'merge' ? mergeRecords(book, pendingImport) : pendingImport;
    pendingImport = undefined;
    storageProtected = false;
    save();
    const scroll = window.scrollY;
    if (activeTab === 'reader') V().catalogScroll = $('catalog-list').scrollTop;
    renderChapter();
    if (activeTab === 'reader') $('catalog-list').scrollTop = V().catalogScroll;
    $('overlay').close();
    window.scrollTo(0, scroll);
    toast('进度已导入本页');
  }

  function showHelp() {
    openDialog('overlay', `${dialogHeader('使用说明', 'overlay')}
      <div class="dialog-body help"><ol>
        <li>从左侧选择讲次。课件视图可点击例题编号、纠错页或目录进入原页，原页图下方可查看相关解析和练习。</li>
        <li>练习按考试题型分组。单选题提交后自动判分，其他题型可对照答案自评。参考课件抽屉关闭后会回到正在做的题。</li>
        <li>本章错题与纠错本汇总答错、标为需复习或已收藏的题目。可直接重做或移出待复习。</li>
        <li>用 <kbd>Ctrl</kbd> + <kbd>K</kbd> 搜索全课程。课件放大后用左右方向键翻页，用 <kbd>Esc</kbd> 关闭。</li>
        <li>进度保存在当前浏览器中。更换文件位置、浏览器或离线包前可导出 JSON，再从新页面导入。</li>
      </ol></div>`);
  }

  async function printContent(mode) {
    const output = $('print-output');
    if (output.childElementCount) return;
    $('print-menu').open = false;
    let body;
    const chapter = ch;
    if (mode === 'page' || mode === 'group') {
      const group = groupAt(chapter, V().page);
      const pages = mode === 'page' ? [V().page] : range(group.a, group.b);
      body = pages.map(page => {
        const key = `${chapter}_${page}`;
        return `<section class="print-slide"><h2>第 ${chapter} 讲 · ${esc(group.title)} · P.${page}</h2>
          <img alt="课件原页 P.${page}" src="${imageSrc(chapter, page)}">${errata[key] ? errataCard(key) : ''}</section>`;
      }).join('');
    } else {
      const answers = mode === 'answers';
      const selected = activeTab === 'review'
        ? C().qs.filter(q => needsReview(record(chapter, q.n)))
        : C().qs.filter(q => q.n === V().pinned || filtered(q));
      if (!selected.length) {
        toast('当前筛选范围内没有可打印的题目。');
        return;
      }
      body = `<h1>第 ${chapter} 讲 · ${esc(C().name)}${answers ? '（含解析）' : '（空白练习卷）'}</h1>${Object.entries(TYPE).map(([kind, label]) => {
        const questions = selected.filter(q => q.k === kind);
        return questions.length ? `<section><h2>${label}</h2>${questions.map(q => `<article class="print-question">
          <h3>${pad(q.n)} · ${esc(q.title)} <small>参考课件 P.${esc(q.r)}</small></h3>${questionBody(q)}
          ${q.opts ? `<ol type="A">${q.opts.map(opt => `<li>${esc(opt)}</li>`).join('')}</ol>` : ''}
          ${answers ? `<section class="reference">${questionAnswer(q, chapter)}</section>` :
            `<div class="answer-lines">${range(1, kind === '编' ? 6 : kind === '选' || kind === '填' ? 1 : 3).map(() => '<div></div>').join('')}</div>`}
          </article>`).join('')}</section>` : '';
      }).join('')}`;
    }
    output.innerHTML = body;
    try {
      await Promise.all([...output.querySelectorAll('img')].map(img => img.decode()));
    } catch {
      output.replaceChildren();
      toast('课件图片加载失败，无法打印。');
      return;
    }
    window.addEventListener('afterprint', () => output.replaceChildren(), {once: true});
    window.print();
  }

  async function copyCode(element) {
    const code = element.closest('.code-block').querySelector('code');
    try {
      await navigator.clipboard.writeText(code.textContent);
      toast('代码已复制');
    } catch {
      const selection = window.getSelection();
      const selected = document.createRange();
      selected.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(selected);
      toast(document.execCommand('copy') ? '代码已复制' : '代码已选中，可按 Ctrl+C 复制');
    }
  }

  function closeMenu() {
    document.body.classList.remove('menu-open');
    document.querySelector('.sidebar-scrim').hidden = true;
    document.querySelector('.menu-toggle').setAttribute('aria-expanded', 'false');
  }

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const toggle = document.querySelector('.theme');
    toggle.textContent = theme === 'dark' ? '☀' : '☾';
    toggle.setAttribute('aria-pressed', theme === 'dark');
    toggle.setAttribute('aria-label', theme === 'dark' ? '切换浅色主题' : '切换深色主题');
  }

  const actions = {
    chapter: value => show(Number(value)),
    tab: value => show(ch, value),
    theme: () => {
      const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      setTheme(theme);
      try { localStorage.setItem('ml210.theme', theme); } catch { /* theme is still applied */ }
    },
    menu: () => {
      if (document.body.classList.contains('menu-open')) closeMenu();
      else {
        document.body.classList.add('menu-open');
        document.querySelector('.sidebar-scrim').hidden = false;
        document.querySelector('.menu-toggle').setAttribute('aria-expanded', 'true');
      }
    },
    'go-page': value => {
      $('overlay').close();
      goPage(...value.split('_').map(Number));
    },
    'go-error': value => {
      $('overlay').close();
      goPage(...value.split('_').map(Number), true);
    },
    'go-question': value => {
      $('overlay').close();
      goQuestion(...value.split('-').map(Number));
    },
    'page-step': value => goPage(ch, V().page + Number(value)),
    mode: value => {
      V().rapid = value === 'rapid';
      [...$('practice-mode').children].forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.value === value));
      renderQuestions();
    },
    'clear-pin': () => {
      delete V().pinned;
      renderQuestions();
    },
    preview: value => {
      preview = {chapter: ch, question: C().qs[Number(value) - 1], index: 0};
      renderPreview();
    },
    'preview-step': value => {
      preview.index += Number(value);
      renderPreview();
    },
    'preview-go': value => {
      $('preview').close();
      goPage(...value.split('_').map(Number));
    },
    lightbox: () => {
      lightbox = {chapter: ch, page: V().page, zoom: false};
      renderLightbox();
    },
    'light-step': value => stepLightbox(Number(value)),
    'light-zoom': () => {
      lightbox.zoom = !lightbox.zoom;
      renderLightbox();
    },
    fullscreen: async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await $('lightbox').requestFullscreen();
      } catch {
        toast('浏览器未开放系统全屏，仍可在灯箱中查看课件。');
      }
    },
    close: value => $(value).close(),
    search: showSearch,
    errata: showErrata,
    help: showHelp,
    progress: showProgress,
    export: exportProgress,
    'pick-import': () => $('import-file').click(),
    import: restoreProgress,
    print: printContent,
    copy: (_, element) => copyCode(element)
  };

  document.addEventListener('click', event => {
    const element = event.target.closest('[data-action]');
    if (!element) {
      if (!event.target.closest('#print-menu')) $('print-menu').open = false;
      return;
    }
    const {action, value} = element.dataset;
    if (own(actions, action)) actions[action](value, element);
    else actOnQuestion(action, Number(value));
  });

  document.addEventListener('submit', event => {
    if (event.target.id === 'jump-form') {
      event.preventDefault();
      goPage(ch, Number($('jump-page').value));
    }
  });

  document.addEventListener('input', event => {
    const element = event.target;
    if (element.id === 'page-note') {
      book[`page${ch}_${V().page}`] = element.value;
      save();
    } else if (element.id === 'search-input') {
      search(element.value);
    } else if (element.matches('.answer-input')) {
      const number = Number(element.closest('.question').dataset.number);
      const state = record(ch, number);
      changeRecord(number, {text: element.value, ...(state.g === 1 ? {g: 0} : {})});
      if (state.g === 1) element.closest('.question').querySelector('.question-actions .green')?.remove();
    }
  });

  document.addEventListener('change', event => {
    const element = event.target;
    const filters = {'source-filter': 'source', 'type-filter': 'type', 'status-filter': 'status'};
    if (own(filters, element.id)) {
      V()[filters[element.id]] = element.value;
      delete V().pinned;
      renderQuestions();
    } else if (element.id === 'catalog-filter') {
      V().catalog = element.value;
      V().catalogScroll = 0;
      $('catalog-list').scrollTop = 0;
      renderCatalog();
    } else if (element.id === 'group-page') {
      goPage(ch, Number(element.value), false, false);
      $('group-page').focus();
    } else if (element.id === 'dim-pages') {
      document.documentElement.classList.toggle('dim-pages', element.checked);
    } else if (element.id === 'import-file') {
      inspectImport(element.files[0]);
    } else if (element.matches('.choices input')) {
      const card = element.closest('.question');
      const number = Number(card.dataset.number);
      changeRecord(number, {pick: element.value, g: 0});
      card.querySelectorAll('.choice').forEach(choice => choice.classList.remove('right', 'wrong'));
      card.querySelector('.question-actions .green, .question-actions .red')?.remove();
      card.querySelector('[data-action="grade"]').disabled = false;
    }
  });

  document.addEventListener('toggle', event => {
    if (event.target.id === 'group-links' && event.target.isConnected) V().groupLinks = event.target.open;
  }, true);

  document.addEventListener('keydown', event => {
    const {key, target} = event;
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'k') {
      event.preventDefault();
      $('preview').close();
      $('lightbox').close();
      showSearch();
    } else if (key === 'Escape' && $('overlay').open) {
      event.preventDefault();
      $('overlay').close();
    } else if (key === 'Escape' && document.body.classList.contains('menu-open')) {
      closeMenu();
      document.querySelector('.menu-toggle').focus();
    } else if (key === 'Escape' && $('print-menu').open) {
      $('print-menu').open = false;
      $('print-menu').querySelector('summary').focus();
    } else if (target.matches('.code-input') && key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      target.setRangeText('    ', target.selectionStart, target.selectionEnd, 'end');
      target.dispatchEvent(new Event('input', {bubbles: true}));
    } else if (key === 'Enter' && target.id === 'search-input') {
      $('search-results').querySelector('button')?.click();
    } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const delta = key === 'ArrowLeft' ? -1 : 1;
      if ($('lightbox').open) {
        if (lightbox.zoom && target.matches('.lightbox-image')) return;
        event.preventDefault();
        stepLightbox(delta);
      } else if (target.getAttribute('role') === 'tab') {
        event.preventDefault();
        const name = TABS[(TABS.indexOf(activeTab) + delta + TABS.length) % TABS.length];
        show(ch, name);
        $(`tab-${name}`).focus({preventScroll: true});
      } else if (
        activeTab === 'reader' &&
        !document.querySelector('dialog[open]') &&
        !target.matches('input, textarea, select, [contenteditable]')
      ) {
        event.preventDefault();
        goPage(ch, V().page + delta);
      }
    }
  });

  $('lightbox').addEventListener('close', () => {
    if (document.fullscreenElement === $('lightbox')) document.exitFullscreen().catch(() => {});
    $('current-slide').querySelector('.slide-image')?.focus({preventScroll: true});
  });

  $('chapters').innerHTML = chapters.map((chapter, i) => {
    const number = i + 1;
    return button(`<span class="nav-number">${pad(number)}</span><span class="nav-chapter">
      <strong>${esc(chapter.name)}</strong><small>例题 ${exampleCount(number)} · 纠错 ${errorKeys(number).length}</small>
      <progress max="${chapter.qs.length}" value="0" aria-label="本讲练习掌握进度"></progress></span>
      <span class="nav-progress"></span>`, 'chapter', number, 'nav-item');
  }).join('');

  window.addEventListener('beforeprint', () => {
    const output = $('print-output');
    if (output.childElementCount) return;
    const chapter = ch;
    if (activeTab === 'reader') {
      const page = V().page;
      const group = groupAt(chapter, page);
      const key = `${chapter}_${page}`;
      output.innerHTML = `<section class="print-slide"><h2>第 ${chapter} 讲 · ${esc(group.title)} · P.${page}</h2>
        <img alt="课件原页 P.${page}" src="${imageSrc(chapter, page)}">${errata[key] ? errataCard(key) : ''}</section>`;
    } else {
      const selected = activeTab === 'review'
        ? C().qs.filter(q => needsReview(record(chapter, q.n)))
        : C().qs.filter(q => q.n === V().pinned || filtered(q));
      const answers = activeTab === 'practice' && V().rapid;
      output.innerHTML = `<h1>第 ${chapter} 讲 · ${esc(C().name)}${answers ? '（含解析）' : '（空白练习卷）'}</h1>${Object.entries(TYPE).map(([kind, label]) => {
        const questions = selected.filter(q => q.k === kind);
        return questions.length ? `<section><h2>${label}</h2>${questions.map(q => `<article class="print-question">
          <h3>${pad(q.n)} · ${esc(q.title)} <small>参考课件 P.${esc(q.r)}</small></h3>${questionBody(q)}
          ${q.opts ? `<ol type="A">${q.opts.map(opt => `<li>${esc(opt)}</li>`).join('')}</ol>` : ''}
          ${answers ? `<section class="reference">${questionAnswer(q, chapter)}</section>` :
            `<div class="answer-lines">${range(1, kind === '编' ? 6 : kind === '选' || kind === '填' ? 1 : 3).map(() => '<div></div>').join('')}</div>`}
          </article>`).join('')}</section>` : '';
      }).join('')}`;
    }
    window.addEventListener('afterprint', () => output.replaceChildren(), {once: true});
  });

  function syncHash() {
    const next = activeTab === 'reader'
      ? `#ch${ch}-p${V().page}`
      : activeTab === 'practice' && V().pinned
        ? `#ch${ch}-q${V().pinned}`
        : `#ch${ch}-${activeTab}`;
    if (window.location.hash !== next) {
      try { history.replaceState(null, '', next); } catch { /* ignore in restricted origins */ }
    }
  }

  function applyHash() {
    const m = /^#ch(10|[1-9])(?:-(p(\d+)|q(\d+)|practice|review))?$/.exec(window.location.hash);
    if (!m) {
      if (!activeTab) show(1);
      return;
    }
    const targetCh = Number(m[1]);
    const sub = m[2];
    if (m[3]) {
      const targetPage = Number(m[3]);
      if (targetPage >= 1 && targetPage <= pageCounts[targetCh - 1]) {
        goPage(targetCh, targetPage);
        return;
      }
      toast(`第 ${targetCh} 讲共 ${pageCounts[targetCh - 1]} 页，已定位到有效页。`);
      show(targetCh, 'reader');
    } else if (m[4]) {
      const targetQ = Number(m[4]);
      if (targetQ >= 1 && targetQ <= chapters[targetCh - 1].qs.length) {
        goQuestion(targetCh, targetQ);
        return;
      }
      show(targetCh, 'practice');
    } else if (sub === 'practice' || sub === 'review') {
      show(targetCh, sub);
    } else {
      show(targetCh, activeTab || 'reader');
    }
  }

  let theme = 'light';
  try { if (localStorage.getItem('ml210.theme') === 'dark') theme = 'dark'; } catch { /* default applies */ }
  setTheme(theme);
  window.addEventListener('hashchange', applyHash);
  applyHash();
})();
