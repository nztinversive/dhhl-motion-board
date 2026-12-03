(() => {
  const pages = [
    { file: 'Main.dc.html', name: 'Cost & Improvements' },
    { file: 'Mission.dc.html', name: 'The Mission' },
    { file: 'Factory.dc.html', name: 'Factory Planning' },
    { file: 'Homes.dc.html', name: 'Home Designs' },
  ];
  const headings = 'h1, h2, h3, h4';
  const parser = new DOMParser();
  const clean = (text) => text.replace(/{{[\s\S]*?}}/g, '').replace(/\s+/g, ' ').trim();
  const fold = (text) => text.toLowerCase().normalize('NFD').replace(/[ʻ\p{M}]/gu, '');

  async function fetchText(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${url}`);
    return response.text();
  }

  async function loadIndex() {
    const motionSource = fetchText('./sections/mh-sections.js').catch(() => '');
    const motion = motionSource.then((source) => {
      // The generated script stores its markup as a JSON object. Read it without executing it.
      const object = source.match(/\bconst HTML = (\{[\s\S]*?^\});/m);
      return object ? JSON.parse(object[1]) : {};
    }).catch(() => ({}));
    // The configurator builds its model cards in script, so read the models from its data instead.
    const models = motionSource.then((source) => {
      const found = [];
      const pattern = /\{ id: "([a-z]+)", name: "([^"]+)", beds: (\d+), baths: (\d+), sqft: (\d+)[\s\S]*?feats: \[([^\]]*)\][\s\S]*?colors: \[\["([a-z-]+)"/g;
      for (const m of source.matchAll(pattern)) {
        const [, id, name, beds, baths, sqft, feats, color] = m;
        const body = `${beds} bedrooms, ${baths} baths, ${Number(sqft).toLocaleString('en-US')} sq ft factory home. `
          + `${feats.replace(/"/g, '').split(',').map((f) => f.trim()).join('. ')}. Configure the exterior, roof and options.`;
        found.push({ file: 'Homes.dc.html', name: 'Home Designs', heading: `Configure the ${name}`, body,
          href: `./Homes.dc.html#configure=${id}.${color}:~:text=${encodeURIComponent(name)}`,
          headingKey: fold(`Configure the ${name} ${name}`), bodyKey: fold(body) });
      }
      return found;
    }).catch(() => []);

    const results = await Promise.allSettled(pages.map(async (page) => {
      const [source, sections] = await Promise.all([fetchText(page.file), motion]);
      const template = parser.parseFromString(source, 'text/html').querySelector('x-dc');
      if (!template) throw new Error(`Missing page content in ${page.file}`);

      for (const placeholder of template.querySelectorAll('[data-mhs]')) {
        placeholder.innerHTML = sections[placeholder.dataset.mhs] || '';
      }
      template.querySelectorAll('script, style, helmet, header, footer, nav, form, svg')
        .forEach((element) => element.remove());

      const entries = new Map();
      const title = clean(template.querySelector('h1')?.textContent || page.name);

      function entryFor(heading) {
        if (!entries.has(heading)) entries.set(heading, { ...page, heading, text: [] });
        return entries.get(heading);
      }

      function collect(container, entry) {
        for (const node of container.childNodes) {
          if (node.nodeType === Node.TEXT_NODE) {
            const text = clean(node.textContent);
            if (text) entry.text.push(text);
          } else if (node instanceof Element) {
            if (node.matches(headings)) {
              const heading = clean(node.textContent);
              if (heading) entry = entryFor(heading);
            } else if (node.matches('section')) {
              collect(node, entry);
            } else {
              entry = collect(node, entry);
            }
          }
        }
        return entry;
      }

      collect(template, entryFor(title));
      return Array.from(entries.values(), ({ text, ...entry }) => {
        const body = text.join(' ');
        return { ...entry, body, headingKey: fold(entry.heading), bodyKey: fold(body) };
      });
    }));

    const index = results.flatMap((result) => result.status === 'fulfilled' ? result.value : []).concat(await models);
    if (!index.length) throw new Error('Could not load site search');
    return index;
  }

  function snippet(text, query) {
    // Keep offsets into the original spelling when folding removes characters.
    const offsets = [];
    let key = '';
    let offset = 0;
    for (const character of text) {
      const folded = fold(character);
      for (let i = 0; i < folded.length; i++) offsets.push(offset);
      key += folded;
      offset += character.length;
    }
    const match = key.indexOf(query);
    if (match < 0) {
      const plain = document.createElement('span');
      plain.className = 'site-search-snippet';
      plain.textContent = text.length > 125 ? text.slice(0, 125) + '…' : text;
      return plain;
    }
    const from = offsets[match];
    const to = offsets[match + query.length] ?? text.length;
    const start = Math.max(0, from - 45);
    const end = Math.min(text.length, Math.max(to + 60, start + 125));
    const result = document.createElement('span');
    result.className = 'site-search-snippet';
    const bold = document.createElement('strong');
    bold.textContent = text.slice(from, to);
    result.append(
      (start ? '…' : '') + text.slice(start, from),
      bold,
      text.slice(to, end) + (end < text.length ? '…' : ''),
    );
    return result;
  }

  function init(input) {
    const form = input.form;
    form.classList.add('site-search-form');
    const style = document.createElement('style');
    style.textContent = `
      .site-search-form { position: relative; }
      .site-search-panel {
        position: absolute; top: calc(100% + 6px); z-index: 1000;
        box-sizing: border-box; max-height: min(55vh, 420px); overflow: auto;
        border: 1px solid #DCE2DE; border-radius: 6px; background: #fff;
        box-shadow: 0 6px 20px rgba(8, 58, 64, .16);
        font: 14px/1.4 'Noto Sans', sans-serif; color: #4A5654; overflow-wrap: anywhere;
      }
      .site-search-link { display: block; padding: 10px 12px; color: #0E4F57; text-decoration: none; }
      .site-search-link + .site-search-link { border-top: 1px solid #DCE2DE; }
      .site-search-link:hover, .site-search-link:focus { background: #EEF4EF; }
      .site-search-link:focus-visible { outline: 2px solid #0E4F57; outline-offset: -2px; }
      .site-search-page {
        display: block; color: #8A6516; font-size: 11px; font-weight: 800;
        text-transform: uppercase; letter-spacing: .07em;
      }
      .site-search-title { display: block; font-size: 15px; font-weight: 800; }
      .site-search-snippet { display: block; color: #4A5654; }
      .site-search-message { margin: 0; padding: 10px 12px; }
      .site-search-status {
        position: absolute; width: 1px; height: 1px; padding: 0;
        overflow: hidden; clip-path: inset(50%); white-space: nowrap;
      }
    `;
    document.head.append(style);

    const panel = document.createElement('div');
    panel.id = 'site-search-results';
    panel.className = 'site-search-panel';
    panel.hidden = true;
    input.setAttribute('aria-controls', panel.id);
    const status = document.createElement('div');
    status.className = 'site-search-status';
    status.setAttribute('aria-live', 'polite');
    status.setAttribute('aria-atomic', 'true');
    form.append(panel, status);

    const index = loadIndex().catch(() => null);
    const currentFile = location.pathname.split('/').pop();
    let timer;
    let revision = 0;

    function position() {
      const viewportWidth = document.documentElement.clientWidth;
      const width = Math.min(360, viewportWidth - 24);
      const anchor = input.getBoundingClientRect();
      const preferredLeft = anchor.right - width >= 12 ? anchor.right - width : anchor.left;
      const left = Math.max(12, Math.min(preferredLeft, viewportWidth - width - 12));
      panel.style.width = `${width}px`;
      panel.style.left = `${left - form.getBoundingClientRect().left}px`;
    }

    function close() {
      clearTimeout(timer);
      revision++;
      panel.hidden = true;
      status.textContent = '';
    }

    function resultLink(entry, query) {
      const link = document.createElement('a');
      const fragment = encodeURIComponent(entry.heading).replace(/-/g, '%2D');
      link.href = entry.href || `./${entry.file}#:~:text=${fragment}`;
      link.className = 'site-search-link';
      const page = document.createElement('span');
      page.className = 'site-search-page';
      page.textContent = entry.name;
      const title = document.createElement('span');
      title.className = 'site-search-title';
      title.textContent = entry.heading;
      // highlight the whole query when it appears as typed, otherwise its first word that does
      const words = query.split(' ');
      const hit = [query, ...words].find((word) => entry.bodyKey.includes(word));
      let matchingText = entry.body;
      if (!hit) {
        const label = words.some((word) => entry.headingKey.includes(word)) ? entry.heading : entry.name;
        matchingText = entry.body ? `${label} · ${entry.body}` : label;
      }
      const highlight = [query, ...words].find((word) => fold(matchingText).includes(word)) || query;
      link.append(page, title, snippet(matchingText, highlight));
      if (entry.file === currentFile) {
        link.addEventListener('click', (event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          const target = Array.from(document.querySelector('#dc-root').querySelectorAll(headings))
            .find((heading) => clean(heading.textContent) === entry.heading);
          if (!target) { close(); return; }
          event.preventDefault();
          close();
          if (!target.hasAttribute('tabindex')) {
            target.tabIndex = -1;
            target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
          }
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: 'start' });
        });
      }
      return link;
    }

    async function search() {
      close();
      // ignore quotes typed around a phrase
      const query = fold(input.value.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim().replace(/\s+/g, ' '));
      if (!query) return;
      const request = revision;
      const entries = await index;
      if (request !== revision) return;
      // the exact phrase ranks first; otherwise every word must appear somewhere in the entry
      const words = query.split(' ');
      const matches = (entries || []).map((entry) => {
        const all = `${entry.headingKey} ${entry.bodyKey} ${fold(entry.name)}`;
        const phrase = entry.headingKey === query ? 4 : entry.headingKey.includes(query) ? 3 :
          entry.bodyKey.includes(query) ? 2 : fold(entry.name).includes(query) ? 1 : 0;
        const everyWord = words.length > 1 && words.every((word) => all.includes(word));
        const inHeading = words.filter((word) => entry.headingKey.includes(word)).length;
        // within the same rank, sections that mention the query more often come first
        const mentions = Math.min(9, all.split(words[0]).length - 1);
        return { entry, rank: (phrase || (everyWord ? 0.5 + inHeading * 0.1 : 0)) + (phrase || everyWord ? mentions * 0.01 : 0) };
      }).filter(({ rank }) => rank > 0).sort((a, b) => b.rank - a.rank);
      const shown = matches.slice(0, 8);
      panel.replaceChildren(...shown.map(({ entry }) => resultLink(entry, query)));
      if (!shown.length) {
        const message = document.createElement('p');
        message.className = 'site-search-message';
        message.textContent = entries ? 'No results found.' : 'Search is unavailable.';
        panel.append(message);
      }
      position();
      panel.hidden = false;
      status.textContent = shown.length
        ? `Showing ${shown.length} of ${matches.length} search results.`
        : panel.textContent;
    }

    input.addEventListener('input', () => {
      close();
      timer = setTimeout(search, 160);
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!panel.hidden && panel.querySelector('a')) panel.querySelector('a').click();
      else search();
    });
    form.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        input.focus();
        return;
      }
      if (panel.hidden || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      const links = Array.from(panel.querySelectorAll('a'));
      if (!links.length) return;
      event.preventDefault();
      const selected = links.indexOf(document.activeElement);
      const next = event.key === 'ArrowDown' ? selected + 1 : (selected < 0 ? 0 : selected) - 1;
      links[(next + links.length) % links.length].focus();
    });
    document.addEventListener('pointerdown', (event) => {
      if (!form.contains(event.target)) close();
    });
    window.addEventListener('resize', () => {
      if (!panel.hidden) position();
    });
  }

  const mount = () => {
    const input = document.querySelector('#dc-root #site-search');
    if (!input) return false;
    init(input);
    return true;
  };
  if (!mount()) {
    const observer = new MutationObserver(() => {
      if (mount()) observer.disconnect();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
