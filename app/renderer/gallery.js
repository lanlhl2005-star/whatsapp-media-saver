'use strict';
/* Gallery tab + viewer. Shares `lang`/`t()`/`$` globals from renderer.js. */
(function () {
  let items = [];
  let filtered = [];
  let selectedTags = new Set();
  let loaded = false;
  let viewerIndex = -1;
  let zoom = 1, panX = 0, panY = 0, rotation = 0;
  let slideshowTimer = null;
  const thumbCache = new Map();

  const grid = () => $('gal-grid');

  function autoTags(item) {
    const tags = [];
    if (item.chatName) tags.push(item.chatName);
    if (item.sender) tags.push(String(item.sender));
    if (item.kind) tags.push(item.kind);
    if (item.viewOnce) tags.push('view-once');
    if (item.deleted) tags.push('deleted');
    return tags;
  }
  function allTags(item) {
    const seen = new Set(); const out = [];
    for (const tag of [...autoTags(item), ...(item.tags || [])]) {
      const k = String(tag).toLowerCase();
      if (!seen.has(k)) { seen.add(k); out.push(String(tag)); }
    }
    return out;
  }
  function matches(item) {
    const q = $('gal-search').value.trim().toLowerCase();
    if (q) {
      const hay = [item.fileName, item.caption, item.sender, item.chatName, item.chatId,
        ...allTags(item), ...(item.lines || []).map((l) => l && l.text)]
        .filter(Boolean).join('\n').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    const chat = $('gal-chat').value;
    if (chat && item.chatName !== chat) return false;
    const kind = $('gal-kind').value;
    if (kind && item.kind !== kind) return false;
    const from = $('gal-from').value;
    if (from && item.ts < new Date(from + 'T00:00:00').getTime()) return false;
    const to = $('gal-to').value;
    if (to && item.ts > new Date(to + 'T23:59:59').getTime()) return false;
    if (selectedTags.size) {
      const have = new Set(allTags(item).map((x) => x.toLowerCase()));
      for (const tag of selectedTags) if (!have.has(tag.toLowerCase())) return false;
    }
    return true;
  }

  function kindIcon(kind) {
    return { video: '▶', audio: '♪', document: '▤', image: '▦' }[kind] || '▤';
  }

  async function loadThumb(img, item) {
    if (item.kind !== 'image') return;
    if (thumbCache.has(item.id)) { img.src = thumbCache.get(item.id); return; }
    const url = await window.wms.galleryThumb(item.id);
    if (url) { thumbCache.set(item.id, url); img.src = url; }
  }

  const observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) {
        const img = e.target;
        const item = filtered[Number(img.dataset.index)];
        if (item) loadThumb(img, item);
        observer.unobserve(img);
      }
    }
  }, { rootMargin: '400px' });

  function render() {
    filtered = items.filter(matches);
    $('gal-count').textContent = t().galCount(filtered.length, items.length);
    $('gal-empty').classList.toggle('hidden', filtered.length > 0);
    const wrap = grid();
    wrap.innerHTML = '';
    let lastDate = '';
    filtered.forEach((item, index) => {
      const date = new Date(item.ts).toLocaleDateString(lang === 'zh-TW' ? 'zh-Hant' : 'en');
      if (date !== lastDate) {
        lastDate = date;
        const h = document.createElement('h3');
        h.className = 'gal-date';
        h.textContent = date;
        wrap.appendChild(h);
        const g = document.createElement('div');
        g.className = 'gal-grid';
        wrap.appendChild(g);
      }
      const cell = document.createElement('div');
      cell.className = 'gal-cell';
      cell.tabIndex = 0;
      cell.setAttribute('role', 'button');
      cell.title = [item.fileName, item.caption, item.sender].filter(Boolean).join('\n');
      if (item.kind === 'image') {
        const img = document.createElement('img');
        img.alt = item.fileName;
        img.dataset.index = String(index);
        cell.appendChild(img);
        observer.observe(img);
      } else {
        const icon = document.createElement('span');
        icon.className = 'gal-icon';
        icon.textContent = kindIcon(item.kind);
        cell.appendChild(icon);
      }
      const label = document.createElement('span');
      label.className = 'gal-label';
      label.textContent = item.caption || item.fileName;
      cell.appendChild(label);
      const showBtn = document.createElement('button');
      showBtn.type = 'button';
      showBtn.className = 'gal-show-folder';
      showBtn.textContent = `📁 ${t().vShowFolder}`;
      showBtn.title = t().vShowFolder;
      showBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.wms.galleryShowInFolder(item.id);
        // Don't leave the button focused (focus-within would keep it visible
        // after the mouse leaves); keyboard focus still shows it via CSS.
        e.currentTarget.blur();
      });
      cell.appendChild(showBtn);
      cell.addEventListener('click', () => openViewer(index));
      cell.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openViewer(index); }
      });
      cell.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        window.wms.galleryShowInFolder(item.id);
      });
      wrap.lastElementChild.appendChild(cell);
    });
  }

  function renderTagChips(tags) {
    const box = $('gal-tags');
    box.innerHTML = '';
    for (const { tag, count } of tags.slice(0, 60)) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'gal-chip' + (selectedTags.has(tag) ? ' active' : '');
      chip.textContent = `${tag} (${count})`;
      chip.addEventListener('click', () => {
        if (selectedTags.has(tag)) selectedTags.delete(tag); else selectedTags.add(tag);
        chip.classList.toggle('active');
        render();
      });
      box.appendChild(chip);
    }
  }

  async function load(refresh) {
    $('gal-count').textContent = t().galLoading;
    const data = await window.wms.galleryList(refresh);
    items = data.items;
    const chatSelect = $('gal-chat');
    const current = chatSelect.value;
    chatSelect.innerHTML = '';
    const all = document.createElement('option');
    all.value = '';
    all.textContent = t().galAllChats;
    chatSelect.appendChild(all);
    for (const chat of data.chats) {
      const opt = document.createElement('option');
      opt.value = chat;
      opt.textContent = chat;
      chatSelect.appendChild(opt);
    }
    chatSelect.value = current;
    renderTagChips(data.tags);
    render();
    loaded = true;
  }

  // ---- Viewer ----
  function currentItem() { return filtered[viewerIndex]; }

  function clampPan() {
    const stageEl = $('viewer-stage');
    const maxX = Math.max(0, (zoom - 1) * stageEl.clientWidth / 2);
    const maxY = Math.max(0, (zoom - 1) * stageEl.clientHeight / 2);
    panX = Math.min(maxX, Math.max(-maxX, panX));
    panY = Math.min(maxY, Math.max(-maxY, panY));
  }
  function applyTransform(smooth) {
    const el = $('viewer-media').firstElementChild;
    if (!el) return;
    clampPan();
    el.style.transition = smooth ? 'transform 0.15s ease-out' : 'none';
    el.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom}) rotate(${rotation}deg)`;
    const stageEl = $('viewer-stage');
    if (stageEl && stageEl.style.cursor !== 'grabbing') {
      stageEl.style.cursor = zoom > 1 ? 'grab' : '';
    }
  }
  function resetView() { zoom = 1; panX = 0; panY = 0; rotation = 0; applyTransform(true); }
  // Zoom keeping the point under the cursor fixed (Windows Photos style).
  function zoomAt(clientX, clientY, newZoom) {
    const clamped = Math.min(8, Math.max(1, newZoom));
    if (clamped === zoom) return;
    const rect = $('viewer-media').getBoundingClientRect();
    const cx = clientX - (rect.left + rect.width / 2);
    const cy = clientY - (rect.top + rect.height / 2);
    const ratio = clamped / zoom;
    panX = cx - (cx - panX) * ratio;
    panY = cy - (cy - panY) * ratio;
    zoom = clamped;
    if (zoom === 1) { panX = 0; panY = 0; }
    applyTransform(true);
  }

  async function showViewerItem() {
    const item = currentItem();
    if (!item) return;
    resetView();
    $('viewer-title').textContent =
      `${viewerIndex + 1} / ${filtered.length} · ${item.caption || item.fileName}`;
    const media = $('viewer-media');
    media.innerHTML = '';
    const url = await window.wms.galleryFileUrl(item.id);
    if (item.kind === 'image' && url) {
      const img = document.createElement('img');
      img.src = url;
      img.alt = item.fileName;
      img.draggable = false;
      media.appendChild(img);
    } else if (item.kind === 'video' && url) {
      const video = document.createElement('video');
      video.src = url;
      video.controls = true;
      video.autoplay = true;
      media.appendChild(video);
    } else if (item.kind === 'audio' && url) {
      const audio = document.createElement('audio');
      audio.src = url;
      audio.controls = true;
      media.appendChild(audio);
    } else {
      const div = document.createElement('div');
      div.className = 'viewer-doc';
      div.textContent = `${kindIcon(item.kind)} ${item.fileName}`;
      media.appendChild(div);
    }
    renderFilmstrip();
    renderInfo();
  }

  function renderFilmstrip() {
    const film = $('viewer-film');
    film.innerHTML = '';
    const start = Math.max(0, viewerIndex - 10);
    const end = Math.min(filtered.length, viewerIndex + 11);
    for (let i = start; i < end; i++) {
      const item = filtered[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'film-cell' + (i === viewerIndex ? ' active' : '');
      if (item.kind === 'image') {
        const img = document.createElement('img');
        img.alt = item.fileName;
        btn.appendChild(img);
        loadThumb(img, item);
      } else {
        btn.textContent = kindIcon(item.kind);
      }
      btn.addEventListener('click', () => { viewerIndex = i; showViewerItem(); });
      film.appendChild(btn);
    }
  }

  function renderInfo() {
    const item = currentItem();
    const box = $('viewer-info');
    if (!item) { box.innerHTML = ''; return; }
    box.innerHTML = '';
    const rows = [
      [t().vChat, item.chatName], [t().vSender, item.sender],
      [t().vTime, new Date(item.ts).toLocaleString()],
      [t().vCaption, item.caption], [t().vPath, item.filePath],
    ];
    for (const [label, value] of rows) {
      if (!value) continue;
      const p = document.createElement('p');
      const b = document.createElement('b');
      b.textContent = label + ': ';
      p.appendChild(b);
      p.appendChild(document.createTextNode(String(value)));
      box.appendChild(p);
    }
    const tagTitle = document.createElement('p');
    tagTitle.innerHTML = '';
    const tb = document.createElement('b');
    tb.textContent = t().vTags + ': ';
    tagTitle.appendChild(tb);
    box.appendChild(tagTitle);
    const tagBox = document.createElement('div');
    tagBox.className = 'gal-tags';
    for (const tag of allTags(item)) {
      const chip = document.createElement('span');
      chip.className = 'gal-chip static';
      chip.textContent = tag;
      tagBox.appendChild(chip);
    }
    for (const tag of item.tags || []) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'gal-chip manual';
      chip.textContent = `${tag} ✕`;
      chip.title = tag;
      chip.addEventListener('click', async () => {
        item.tags = await window.wms.gallerySetTags(
          item.id, (item.tags || []).filter((x) => x !== tag));
        renderInfo();
      });
      tagBox.appendChild(chip);
    }
    box.appendChild(tagBox);
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = t().vAddTag;
    input.className = 'tag-input';
    input.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter') return;
      const tag = input.value.trim();
      if (!tag) return;
      item.tags = await window.wms.gallerySetTags(item.id, [...(item.tags || []), tag]);
      renderInfo();
    });
    box.appendChild(input);
    if (item.lines && item.lines.length) {
      const h = document.createElement('p');
      const hb = document.createElement('b');
      hb.textContent = t().vNearby;
      h.appendChild(hb);
      box.appendChild(h);
      for (const line of item.lines) {
        const p = document.createElement('p');
        p.className = 'hint';
        p.textContent = line.text || '';
        box.appendChild(p);
      }
    }
  }

  function openViewer(index) {
    viewerIndex = index;
    $('viewer').classList.remove('hidden');
    showViewerItem();
  }
  function closeViewer() {
    stopSlideshow();
    $('viewer').classList.add('hidden');
    $('viewer-media').innerHTML = '';
    viewerIndex = -1;
  }
  function step(delta) {
    if (!filtered.length) return;
    viewerIndex = (viewerIndex + delta + filtered.length) % filtered.length;
    showViewerItem();
  }
  function stopSlideshow() {
    if (slideshowTimer) { clearInterval(slideshowTimer); slideshowTimer = null; }
  }

  $('v-close').addEventListener('click', closeViewer);
  $('v-prev').addEventListener('click', () => step(-1));
  $('v-next').addEventListener('click', () => step(1));
  $('v-rotate').addEventListener('click', () => { rotation = (rotation + 90) % 360; applyTransform(); });
  $('v-slideshow').addEventListener('click', () => {
    if (slideshowTimer) stopSlideshow();
    else slideshowTimer = setInterval(() => step(1), 3000);
  });
  $('v-copy').addEventListener('click', async () => {
    const item = currentItem();
    if (item && await window.wms.galleryCopyImage(item.id)) {
      $('viewer-title').textContent += ` · ${t().vCopied}`;
    }
  });
  $('v-show-folder').addEventListener('click', () => {
    const item = currentItem();
    if (item) window.wms.galleryShowInFolder(item.id);
  });
  $('v-open').addEventListener('click', () => {
    const item = currentItem();
    if (item) window.wms.galleryOpenExternal(item.id);
  });
  $('v-info-btn').addEventListener('click', () => $('viewer-info').classList.toggle('hidden'));

  const stage = $('viewer-stage');
  stage.addEventListener('wheel', (e) => {
    if (viewerIndex < 0) return;
    e.preventDefault();
    const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; // lines -> px
    zoomAt(e.clientX, e.clientY, zoom * Math.exp(-delta * 0.0015));
  }, { passive: false });
  stage.addEventListener('dblclick', (e) => {
    if (zoom > 1) resetView(); else zoomAt(e.clientX, e.clientY, 2.5);
  });
  let dragging = null;
  function endDrag() {
    dragging = null;
    stage.style.cursor = zoom > 1 ? 'grab' : '';
  }
  // Middle-button press would start browser autoscroll; suppress it and
  // treat middle-drag as pan, same as left-drag.
  stage.addEventListener('mousedown', (e) => {
    if (e.button === 1) e.preventDefault();
  });
  stage.addEventListener('auxclick', (e) => {
    if (e.button === 1) e.preventDefault();
  });
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    if (e.button === 1) e.preventDefault();
    if (zoom <= 1) return;
    if (e.target.closest('video, audio, button, input, select, textarea')) return;
    dragging = { x: e.clientX - panX, y: e.clientY - panY, pointerId: e.pointerId };
    stage.setPointerCapture(e.pointerId);
    stage.style.cursor = 'grabbing';
  });
  stage.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== dragging.pointerId) return;
    if (e.buttons === 0) { endDrag(); return; }
    panX = e.clientX - dragging.x;
    panY = e.clientY - dragging.y;
    applyTransform();
  });
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', () => { if (!dragging) stage.style.cursor = ''; });

  document.addEventListener('keydown', (e) => {
    if (viewerIndex < 0) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Escape') closeViewer();
  });

  // Filters
  for (const id of ['gal-search', 'gal-chat', 'gal-kind', 'gal-from', 'gal-to']) {
    $(id).addEventListener('input', render);
    $(id).addEventListener('change', render);
  }
  $('gal-refresh').addEventListener('click', () => load(true));

  // Load lazily when gallery tab first opened; refresh labels on language change.
  document.querySelector('[data-tab="gallery"]').addEventListener('click', () => {
    $('gal-search').placeholder = t().galSearch;
    if (!loaded) load(false); else render();
  });
})();
