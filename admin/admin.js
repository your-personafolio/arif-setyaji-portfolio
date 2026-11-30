/* Editor konten: builds controls from content.json, saves through /api/save.
   Plain script, no dependencies, no build step. */
(function () {
  'use strict';

  var PASS_KEY = 'cms-pass';
  var SAVED_KEY = 'cms-saved-at';
  var COMMIT_KEY = 'cms-last-commit';
  var CONTENT_URL = '/content.json';
  var SAVE_URL = '/api/save';
  var MAX_IMAGE_BYTES = 2 * 1024 * 1024;
  var IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

  var LABELS = {
    title: 'Judul',
    description: 'Deskripsi',
    name: 'Nama',
    role: 'Peran',
    location: 'Lokasi',
    kicker: 'Label kecil',
    lead: 'Paragraf pembuka',
    note: 'Catatan',
    eyebrow: 'Sapaan',
    stack: 'Teknologi',
    stats: 'Statistik',
    primaryCta: 'Tombol utama',
    secondaryCta: 'Tombol kedua',
    label: 'Label',
    href: 'Tautan',
    src: 'Sumber gambar',
    alt: 'Teks alternatif',
    items: 'Item',
    tag: 'Tag',
    text: 'Teks',
    meta: 'Baris meta',
    link: 'Tautan',
    linkLabel: 'Label tautan',
    jobs: 'Pekerjaan',
    period: 'Periode',
    company: 'Perusahaan',
    points: 'Poin',
    education: 'Pendidikan',
    school: 'Kampus',
    detail: 'Detail',
    score: 'Nilai',
    scoreNote: 'Keterangan nilai',
    scoreLabel: 'Label nilai',
    cta: 'Tombol',
    allButtonLabel: 'Label tombol semua proyek',
    indexTitle: 'Judul daftar proyek',
    indexText: 'Teks daftar proyek',
    projects: 'Proyek',
    cover: 'Pola sampul',
    id: 'ID',
    category: 'Kategori',
    line: 'Deskripsi singkat',
    principles: 'Prinsip',
    skills: 'Keahlian',
    actions: 'Aksi',
    rows: 'Baris kontak',
    value: 'Nilai',
    suffix: 'Akhiran',
    siteLabel: 'Label situs',
    siteHref: 'Tautan situs',
    copyright: 'Hak cipta'
  };

  var CAPTION_KEYS = ['title', 'label', 'company', 'name', 'role', 'period'];
  var URL_KEYS = ['href', 'src', 'link', 'siteHref'];
  var ITEM_UNITS = {
    stats: 'statistik', items: 'item', jobs: 'pekerjaan', projects: 'proyek',
    skills: 'keahlian', actions: 'aksi', rows: 'baris', points: 'poin', stack: 'teknologi'
  };
  var ORDINAL_UNITS = { stack: 'Teknologi', points: 'Poin' };

  var SECTIONS = [
    {
      key: 'meta', label: 'Meta',
      blurb: 'Judul dan deskripsi dipakai di tab browser dan hasil pencarian.'
    },
    {
      key: 'sections', label: 'Navigasi & label',
      blurb: 'Satu label dipakai di navbar, menu, dan judul kecil section. Ubah sekali, semuanya ikut.'
    },
    {
      key: 'images', label: 'Foto',
      count: function () { return '2 slot'; },
      blurb: 'PNG, JPEG, atau WebP. Maksimal 2 MB per gambar.'
    },
    {
      key: 'hero', label: 'Hero',
      count: function (c) { return countLabel(len(c.hero && c.hero.stats), 'statistik'); }
    },
    {
      key: 'services', label: 'Layanan',
      count: function (c) { return countLabel(len(c.services && c.services.items), 'layanan'); }
    },
    {
      key: 'experience', label: 'Pengalaman',
      count: function (c) { return countLabel(len(c.experience && c.experience.jobs), 'pekerjaan'); }
    },
    {
      key: 'why', label: 'Kenapa saya',
      count: function (c) { return countLabel(len(c.why && c.why.stats), 'statistik'); }
    },
    {
      key: 'work', label: 'Karya',
      count: function (c) { return countLabel(len(c.work && c.work.projects), 'proyek'); },
      blurb: 'Judul, kategori, dan tautan tampil di kartu proyek.'
    },
    {
      key: 'principles', label: 'Prinsip & keahlian',
      count: function (c) {
        var p = c.principles || {};
        return countLabel(len(p.items), 'prinsip') + ' · ' + countLabel(len(p.skills), 'keahlian');
      }
    },
    {
      key: 'contact', label: 'Kontak',
      count: function (c) { return countLabel(len(c.contact && c.contact.rows), 'baris kontak'); }
    },
    { key: 'footer', label: 'Footer' }
  ];

  var state = {
    content: null,
    baseline: '',
    password: '',
    saving: false,
    rendered: false,
    savedAt: 0,
    lastCommit: null,
    statusKind: ''
  };

  var els = {};
  var activeNavId = '';
  var spySync = null;
  var statusTimer = null;

  /* ---------- small helpers ---------- */

  function h(tag, props, children) {
    var node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = String(v);
        else node.setAttribute(k, v === true ? '' : String(v));
      });
    }
    (children || []).forEach(function (child) {
      if (child == null || child === false) return;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    return node;
  }

  function len(v) { return Array.isArray(v) ? v.length : 0; }
  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function lastKey(path) { var p = path.split('.'); return p[p.length - 1]; }

  function countLabel(n, unit) {
    if (!n) return 'Kosong';
    return n + ' ' + unit;
  }

  function labelFor(key) {
    if (LABELS[key]) return LABELS[key];
    var s = String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function fid(path) {
    return 'f-' + path.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function stripTags(value) {
    return String(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function getPath(root, path) {
    var parts = path.split('.');
    var cur = root;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function setPath(root, path, value) {
    var parts = path.split('.');
    var cur = root;
    for (var i = 0; i < parts.length - 1; i++) {
      if (cur[parts[i]] == null) return false;
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
    return true;
  }

  function storeGet(key) {
    try { return window.sessionStorage.getItem(key); } catch (err) { return null; }
  }
  function storeSet(key, value) {
    try { window.sessionStorage.setItem(key, value); } catch (err) { /* private mode */ }
  }
  function storeRemove(key) {
    try { window.sessionStorage.removeItem(key); } catch (err) { /* private mode */ }
  }

  function prefersReduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function throttleRAF(fn) {
    var queued = false;
    return function () {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(function () {
        queued = false;
        fn();
      });
    };
  }

  function timeLabel(ts) {
    try {
      return new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    } catch (err) {
      return '';
    }
  }

  function bytesLabel(n) {
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }

  /* ---------- content loading ---------- */

  function loadContent() {
    var hadForm = state.rendered;
    if (!hadForm) showView('loading');

    fetch(CONTENT_URL, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        if (!json || typeof json !== 'object' || Array.isArray(json)) {
          throw new Error('DATA');
        }
        state.content = json;
        state.baseline = JSON.stringify(json);
        state.rendered = false;
        renderAll();
        showView('form');
        ['hero', 'why'].forEach(updatePreview);
        syncBar();
        focusHash();
        if (typeof spySync === 'function') spySync();
        window.requestAnimationFrame(function () {
          if (activeNavId) scrollNavTo(activeNavId, true);
          updateNavScrollHints();
        });
      })
      .catch(function (err) {
        var msg = loadErrorMessage(err);
        if (hadForm) {
          setStatus('error', 'Gagal memuat ulang. ' + msg);
          syncBar();
        } else {
          els.loadErrorText.textContent = msg;
          showView('error');
        }
      });
  }

  function loadErrorMessage(err) {
    var msg = err && err.message ? String(err.message) : '';
    if (/^HTTP \d+$/.test(msg)) {
      return 'Server mengembalikan kode ' + msg.replace('HTTP ', '') + '. Coba lagi.';
    }
    if (msg === 'DATA') return 'Isi content.json tidak berbentuk objek. Coba lagi.';
    if (err instanceof SyntaxError) return 'content.json tidak bisa dibaca sebagai JSON. Coba lagi.';
    return 'Tidak bisa menghubungi server. Periksa koneksi, lalu coba lagi.';
  }

  function showView(name) {
    els.loading.hidden = name !== 'loading';
    els.loadError.hidden = name !== 'error';
    els.formRoot.hidden = name !== 'form';
    els.nav.hidden = name !== 'form';
    els.navWrap.hidden = name !== 'form';
  }

  /* ---------- rendering ---------- */

  function renderAll() {
    var root = els.formRoot;
    root.textContent = '';
    SECTIONS.forEach(function (def) {
      var data = state.content[def.key];
      if (!data || typeof data !== 'object' || Array.isArray(data)) return;
      if (def.key === 'images') root.appendChild(renderImagesSection(def, data));
      else root.appendChild(renderSection(def, data));
    });
    state.rendered = true;
    updateNavAvailability();
    syncBar();
  }

  function renderSection(def, data) {
    var sec = h('section', {
      class: 'sec',
      id: 'sec-' + def.key,
      'aria-labelledby': 'h-sec-' + def.key
    });
    var count = typeof def.count === 'function' ? def.count(state.content) : '';
    var head = h('div', { class: 'sec-head' }, [
      h('h2', { id: 'h-sec-' + def.key, text: def.label }),
      count ? h('span', { class: 'sec-count', text: count }) : null,
      def.blurb ? h('p', { class: 'sec-blurb', text: def.blurb }) : null
    ]);
    sec.appendChild(head);
    sec.appendChild(renderFields(data, def.key));
    return sec;
  }

  function renderFields(obj, basePath) {
    var grid = h('div', { class: 'fields' });
    Object.keys(obj).forEach(function (key) {
      grid.appendChild(renderEntry(key, obj[key], basePath + '.' + key));
    });
    return grid;
  }

  function renderEntry(key, val, path) {
    if (Array.isArray(val)) return renderArray(key, val, path);
    if (val && typeof val === 'object') {
      var box = h('div', { class: 'group group--sub' });
      box.appendChild(h('div', { class: 'group-head' }, [
        h('h3', { class: 'group-title', text: labelFor(key) })
      ]));
      box.appendChild(renderFields(val, path));
      return box;
    }
    return scalarEntry(key, val, path);
  }

  function scalarEntry(key, val, path) {
    var str = val == null ? '' : String(val);
    var isUrl = URL_KEYS.indexOf(key) !== -1;
    var hasHtml = !isUrl && str.indexOf('<') !== -1;
    var long = hasHtml || str.length > 60;
    var id = fid(path);
    var control;
    var hint = null;

    if (isUrl) {
      control = h('input', {
        class: 'input', id: id, type: 'url', value: str,
        'data-path': path, spellcheck: 'false', autocomplete: 'off', inputmode: 'url'
      });
    } else if (long) {
      control = h('textarea', {
        class: 'input' + (hasHtml ? ' is-code' : ''), id: id,
        rows: String(clamp(Math.ceil(str.length / 64), 3, 12)),
        'data-path': path, spellcheck: hasHtml ? 'false' : 'true'
      });
      control.value = str;
    } else {
      control = h('input', {
        class: 'input', id: id, type: 'text', value: str,
        'data-path': path, autocomplete: 'off'
      });
    }

    if (hasHtml) {
      hint = h('p', { class: 'hint', id: id + '-hint' }, [
        'Boleh HTML sederhana: ',
        h('code', { text: '<strong>' }),
        ', ',
        h('code', { text: '<br>' }),
        '.'
      ]);
      control.setAttribute('aria-describedby', id + '-hint');
    }

    return h('div', { class: 'field' + (long ? ' field--wide' : '') }, [
      h('label', { class: 'flabel', for: id, text: labelFor(key) }),
      control,
      hint
    ]);
  }

  function renderArray(key, arr, path) {
    var strings = arr.length > 0 && typeof arr[0] === 'string';

    if (key === 'skills' && Array.isArray(arr)) return skillsBlock(arr, path);

    if (!arr.length) {
      return h('div', { class: 'field field--wide' }, [
        h('p', { class: 'flabel', text: labelFor(key) }),
        h('p', { class: 'hint', text: 'Belum ada isi di content.json.' })
      ]);
    }

    if (strings) return stringListBlock(key, arr, path);

    var unit = ITEM_UNITS[key] || 'item';
    var box = h('div', { class: 'group' });
    box.appendChild(h('div', { class: 'group-head' }, [
      h('h3', { class: 'group-title', text: labelFor(key) }),
      h('span', { class: 'group-count', text: arr.length + ' ' + unit })
    ]));

    var items = h('div', { class: 'items' });
    arr.forEach(function (item, i) {
      var capPath = path + '.' + i;
      var capId = 'cap-' + fid(capPath);
      var cap = captionOf(item);
      items.appendChild(h('div', { class: 'item', role: 'group', 'aria-labelledby': capId }, [
        h('div', { class: 'item-head' }, [
          h('span', { class: 'item-num', 'aria-hidden': 'true', text: pad2(i + 1) }),
          h('span', {
            class: 'item-cap' + (cap ? '' : ' is-empty'),
            id: capId,
            'data-cap-path': capPath,
            text: cap || 'Tanpa judul'
          })
        ]),
        renderFields(item, capPath)
      ]));
    });
    box.appendChild(items);
    return box;
  }

  function stringListBlock(key, arr, path) {
    var box = h('div', { class: 'group' });
    box.appendChild(h('div', { class: 'group-head' }, [
      h('h3', { class: 'group-title', text: labelFor(key) }),
      h('span', { class: 'group-count', text: arr.length + ' baris' })
    ]));
    var rows = h('div', { class: 'srows' });
    arr.forEach(function (value, i) {
      var id = fid(path + '.' + i);
      rows.appendChild(h('div', { class: 'srow' }, [
        h('label', { class: 'flabel', for: id, text: singleLabel(key, i) }),
        h('input', {
          class: 'input', id: id, type: 'text', value: value,
          'data-path': path + '.' + i, autocomplete: 'off'
        })
      ]));
    });
    box.appendChild(rows);
    return box;
  }

  function skillsBlock(arr, path) {
    var box = h('div', { class: 'group' });
    box.appendChild(h('div', { class: 'group-head' }, [
      h('h3', { class: 'group-title', text: 'Keahlian' }),
      h('span', { class: 'group-count', text: countLabel(arr.length, 'keahlian'), 'data-skills-count': '' })
    ]));
    var list = h('div', { class: 'srows', 'data-skills-list': '' });
    box.appendChild(list);
    box.appendChild(h('div', { class: 'group-foot' }, [
      h('button', { class: 'btn-add', type: 'button', 'data-skill-add': '', text: 'Tambah keahlian' }),
      h('p', { class: 'hint', text: 'Baris kosong tidak ikut disimpan.' })
    ]));
    fillSkillRows(list);
    return box;
  }

  function fillSkillRows(list) {
    var skills = (state.content.principles && state.content.principles.skills) || [];
    list.textContent = '';
    if (!skills.length) {
      list.appendChild(h('p', { class: 'hint', text: 'Belum ada keahlian. Tambah satu untuk mulai.' }));
      return;
    }
    skills.forEach(function (value, i) {
      var id = fid('principles.skills.' + i);
      list.appendChild(h('div', { class: 'srow srow--skill' }, [
        h('label', { class: 'flabel', for: id, text: 'Keahlian ' + (i + 1) }),
        h('input', {
          class: 'input', id: id, type: 'text', value: value,
          'data-path': 'principles.skills.' + i, autocomplete: 'off'
        }),
        h('button', {
          class: 'btn-remove', type: 'button',
          'data-skill-remove': String(i),
          'aria-label': 'Hapus keahlian ' + (i + 1),
          text: 'Hapus'
        })
      ]));
    });
  }

  function singleLabel(key, i) {
    var unit = ORDINAL_UNITS[key] || labelFor(key);
    return unit + ' ' + (i + 1);
  }

  function captionOf(item) {
    if (!item || typeof item !== 'object') return '';
    for (var i = 0; i < CAPTION_KEYS.length; i++) {
      var v = item[CAPTION_KEYS[i]];
      if (typeof v === 'string' && v.trim()) {
        var text = stripTags(v);
        return text.length > 90 ? text.slice(0, 88) + '…' : text;
      }
    }
    return '';
  }

  function refreshCaption(path) {
    var itemPath = path.split('.').slice(0, -1).join('.');
    var el = document.querySelector('[data-cap-path="' + itemPath + '"]');
    if (!el) return;
    var cap = captionOf(getPath(state.content, itemPath));
    el.textContent = cap || 'Tanpa judul';
    el.classList.toggle('is-empty', !cap);
  }

  /* ---------- images ---------- */

  function renderImagesSection(def, data) {
    var sec = h('section', {
      class: 'sec', id: 'sec-' + def.key, 'aria-labelledby': 'h-sec-' + def.key
    });
    sec.appendChild(h('div', { class: 'sec-head' }, [
      h('h2', { id: 'h-sec-' + def.key, text: def.label }),
      h('span', { class: 'sec-count', text: def.count(state.content) }),
      h('p', { class: 'sec-blurb', text: def.blurb })
    ]));
    var grid = h('div', { class: 'images' });
    ['hero', 'why'].forEach(function (slot) {
      grid.appendChild(imageSlot(slot, data[slot] || {}));
    });
    sec.appendChild(grid);
    return sec;
  }

  function imageSlot(slot, data) {
    var title = slot === 'hero' ? 'Foto hero' : 'Foto bagian kenapa saya';
    var altId = 'f-images-' + slot + '-alt';
    var fileId = 'file-' + slot;

    var img = h('img', { alt: '', width: '320', height: '240', 'data-preview': slot });
    var empty = h('p', { class: 'shot-empty', 'data-empty': slot, text: 'Belum ada gambar.' });
    var shot = h('div', { class: 'shot', 'data-shot': slot }, [img, empty]);
    return h('div', { class: 'slot' }, [
      h('h3', { class: 'slot-title', text: title }),
      shot,
      h('p', { class: 'slot-src', 'data-src-line': slot, text: data.src || 'Belum ada gambar.' }),
      h('label', { class: 'flabel', for: altId, text: 'Teks alternatif' }),
      h('input', {
        class: 'input', id: altId, type: 'text', value: data.alt || '',
        'data-path': 'images.' + slot + '.alt', autocomplete: 'off'
      }),
      h('p', { class: 'hint', text: 'Deskripsi gambar untuk pembaca layar.' }),
      h('div', { class: 'slot-actions' }, [
        h('input', {
          class: 'visually-hidden file-input', id: fileId, type: 'file',
          accept: 'image/png,image/jpeg,image/webp', 'data-slot': slot
        }),
        h('label', { class: 'btn', for: fileId, 'data-pick-label': slot, text: 'Pilih gambar' }),
        h('span', { class: 'file-name', 'data-file-name': slot })
      ]),
      h('p', { class: 'slot-status', 'data-slot-status': slot })
    ]);
  }

  function previewSrc(src) {
    if (!src) return '';
    if (/^(data:|https?:\/\/|\/\/)/.test(src)) return src;
    if (src.charAt(0) === '/') return src;
    return '../' + src.replace(/^\.\//, '');
  }

  function updatePreview(slot) {
    var img = document.querySelector('[data-preview="' + slot + '"]');
    var empty = document.querySelector('[data-empty="' + slot + '"]');
    var srcLine = document.querySelector('[data-src-line="' + slot + '"]');
    var pick = document.querySelector('[data-pick-label="' + slot + '"]');
    var images = (state.content && state.content.images) || {};
    var data = images[slot] || {};
    var src = typeof data.src === 'string' ? data.src : '';

    if (srcLine) srcLine.textContent = src || 'Belum ada gambar.';
    if (pick) pick.textContent = src ? 'Ganti gambar' : 'Pilih gambar';
    if (!img || !empty) return;

    img.onerror = function () {
      img.hidden = true;
      empty.hidden = false;
      empty.textContent = 'Gambar tidak ditemukan. Cek nama file di content.json.';
    };
    img.onload = function () {
      img.hidden = false;
      empty.hidden = true;
    };

    var view = previewSrc(src);
    if (!view) {
      img.hidden = true;
      img.removeAttribute('src');
      empty.hidden = false;
      empty.textContent = 'Belum ada gambar.';
      return;
    }
    img.hidden = true;
    empty.hidden = true;
    img.src = view;
  }

  function setSlotStatus(slot, text, kind) {
    var el = document.querySelector('[data-slot-status="' + slot + '"]');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'slot-status' + (kind ? ' is-' + kind : '');
  }

  function setFileName(slot, name) {
    var el = document.querySelector('[data-file-name="' + slot + '"]');
    if (el) el.textContent = name || '';
  }

  function slotLabel(slot) {
    return slot === 'hero' ? 'foto hero' : 'foto bagian kenapa saya';
  }

  function validateImage(file) {
    var typeOk = IMAGE_TYPES.indexOf(file.type) !== -1;
    if (!typeOk) typeOk = /\.(png|jpe?g|webp)$/i.test(file.name || '');
    if (!typeOk) return 'Format harus PNG, JPEG, atau WebP.';
    if (!file.size) return 'File kosong, tidak ada yang bisa diunggah.';
    if (file.size > MAX_IMAGE_BYTES) {
      return 'Ukuran maksimal 2 MB. File ini ' + bytesLabel(file.size) + ' (di atas batas).';
    }
    return '';
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('File tidak bisa dibaca.')); };
      reader.readAsDataURL(file);
    });
  }

  function pickImage(slot, input) {
    var file = input.files && input.files[0];
    if (!file) return;

    var problem = validateImage(file);
    if (problem) {
      input.value = '';
      setSlotStatus(slot, problem, 'error');
      setStatus('error', 'Gambar tidak jadi diunggah. ' + problem);
      return;
    }

    setFileName(slot, file.name);
    setSlotStatus(slot, 'Mengunggah ' + file.name + '…', '');

    readFile(file)
      .then(function (dataUrl) {
        return requestSave({ type: 'image', slot: slot, dataUrl: dataUrl });
      })
      .then(function (out) {
        if (!out.res.ok) throw new Error(serverMessage(out.json, out.res.status));
        var path = extractImagePath(out.json);
        if (!path) throw new Error('Server tidak mengembalikan path gambar.');
        if (!state.content.images || !state.content.images[slot]) {
          throw new Error('Slot gambar tidak ada di content.json.');
        }
        state.content.images[slot].src = path + '?v=' + Date.now();
        updatePreview(slot);
        setSlotStatus(slot, 'Terunggah. Klik Simpan agar perubahan ini ikut tersimpan.', 'ok');
        setStatus('ok', 'Gambar ' + slotLabel(slot) + ' terunggah. Klik Simpan untuk menyimpan perubahan ke situs.');
        syncBar();
      })
      .catch(function (err) {
        if (err && err.code === 'unauthorized') {
          setSlotStatus(slot, '', '');
          return;
        }
        var msg = err && err.message ? err.message : 'Terjadi kesalahan.';
        setSlotStatus(slot, 'Gagal mengunggah: ' + msg, 'error');
        setStatus('error', 'Gagal mengunggah gambar. ' + msg + ' Isian form tidak hilang.');
      })
      .then(function () {
        input.value = '';
      });
  }

  function extractImagePath(json) {
    if (!json) return '';
    var candidates = [json.path, json.url, json.src, json.file, json.image && json.image.path];
    for (var i = 0; i < candidates.length; i++) {
      if (typeof candidates[i] === 'string' && candidates[i].trim()) return candidates[i].trim();
    }
    return '';
  }

  /* ---------- saving ---------- */

  function isDirty() {
    return !!(state.content && JSON.stringify(state.content) !== state.baseline);
  }

  function requestSave(payload) {
    return fetch(SAVE_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-admin-password': state.password
      },
      body: JSON.stringify(payload)
    })
      .then(function (res) {
        return res.text().then(function (text) {
          var json = {};
          if (text) {
            try { json = JSON.parse(text); } catch (err) { json = {}; }
          }
          return { res: res, json: json, text: text };
        });
      })
      .then(function (out) {
        if (out.res.status === 401) {
          handleUnauthorized();
          var err = new Error('unauthorized');
          err.code = 'unauthorized';
          throw err;
        }
        return out;
      });
  }

  function save() {
    if (!state.content || state.saving) return;
    if (!isDirty()) return;

    var dropped = dropEmptySkills();
    var payload = JSON.stringify(state.content);
    state.saving = true;
    setStatus('', '');
    syncBar();

    requestSave({ type: 'content', content: state.content })
      .then(function (out) {
        state.saving = false;
        if (out.res.ok) {
          onSaved(out.json, payload, dropped);
          return;
        }
        var tail = out.res.status >= 500 || out.res.status === 0
          ? ' Isian tidak hilang, coba lagi.'
          : '';
        var msg = serverMessage(out.json, out.res.status);
        if (!/[.!?]$/.test(msg)) msg += '.';
        setStatus('error', 'Gagal menyimpan. ' + msg + tail);
        syncBar();
      })
      .catch(function (err) {
        state.saving = false;
        syncBar();
        if (err && err.code === 'unauthorized') return;
        setStatus('error',
          'Gagal menyimpan. Tidak bisa menghubungi server. Periksa koneksi, lalu coba lagi. Isian tidak hilang.');
      });
  }

  function onSaved(json, payload, dropped) {
    state.baseline = payload;
    state.savedAt = Date.now();
    storeSet(SAVED_KEY, String(state.savedAt));

    var info = commitInfoFrom(json);
    if (info) {
      state.lastCommit = info;
      storeSet(COMMIT_KEY, JSON.stringify(info));
    } else {
      state.lastCommit = null;
      storeRemove(COMMIT_KEY);
    }

    var links = [{ label: 'Buka situs', href: '../' }];
    if (info && info.url) links.unshift({ label: 'Lihat commit', href: info.url });

    var text = 'Tersimpan. Situs live dalam ±15 detik.';
    if (dropped) {
      text += ' ' + dropped + ' baris keahlian kosong dilewati.';
    }
    setStatus('ok', text, links);
    syncBar();
  }

  function commitInfoFrom(json) {
    if (!json) return null;
    var commit = json.commit;
    var sha = typeof commit === 'string' ? commit : (commit && typeof commit.sha === 'string' ? commit.sha : '');
    if (!/^[0-9a-f]{7,40}$/i.test(sha)) {
      var alt = [json.commitUrl, json.commit_url, json.html_url, json.url];
      for (var i = 0; i < alt.length; i++) {
        if (typeof alt[i] === 'string' && /^https:\/\//.test(alt[i])) {
          var tail = alt[i].split('/').pop();
          if (/^[0-9a-f]{7,40}$/i.test(tail)) { sha = tail; break; }
        }
      }
    }
    if (!sha) return null;
    var url = typeof (commit && commit.url) === 'string' ? commit.url
      : (typeof (commit && commit.html_url) === 'string' ? commit.html_url : '');
    if (!/^https:\/\//.test(url)) url = '';
    return { sha: sha, url: url };
  }

  function serverMessage(json, status) {
    var code = json && typeof json.error === 'string' ? json.error.trim() : '';
    var detail = json && (json.message || json.detail);
    if (typeof detail === 'string' && detail.trim() && !/^[a-z_]+$/.test(detail.trim())) {
      return detail.trim();
    }
    var codes = {
      unauthorized: 'Kata sandi tidak diterima.',
      invalid_json: 'Data yang dikirim tidak bisa dibaca server.',
      invalid_body: 'Data yang dikirim tidak lengkap.',
      unknown_type: 'Jenis permintaan tidak dikenal.',
      method_not_allowed: 'Metode permintaan tidak diizinkan.',
      missing_token: 'Token GitHub belum diatur di server.',
      save_failed: 'Server gagal menyimpan.'
    };
    if (codes[code]) return codes[code];
    if (typeof detail === 'string' && detail.trim()) return detail.trim();
    if (status === 400) return 'Data ditolak server (400). Periksa kolom yang kosong atau format tautan.';
    if (status === 413) return 'Kiriman terlalu besar untuk server (413).';
    if (status === 502) return 'Server gagal menyimpan (502).';
    if (status >= 500) return 'Server bermasalah (' + status + ').';
    return 'Permintaan ditolak (' + status + ').';
  }

  function handleUnauthorized() {
    state.password = '';
    state.saving = false;
    storeRemove(PASS_KEY);
    setStatus('', '');
    showGate('Kata sandi tidak diterima. Masukkan kata sandi lagi, lalu simpan ulang. Isian tetap ada di tab ini.');
    syncBar();
  }

  function dropEmptySkills() {
    var p = state.content.principles;
    if (!p || !Array.isArray(p.skills)) return 0;
    var kept = p.skills.filter(function (s) { return String(s).trim() !== ''; });
    var dropped = p.skills.length - kept.length;
    if (dropped) {
      p.skills = kept;
      paintSkills();
    }
    return dropped;
  }

  /* ---------- skills editing ---------- */

  function paintSkills() {
    if (!state.content || !state.content.principles) return;
    var list = document.querySelector('[data-skills-list]');
    if (list) fillSkillRows(list);
    var counter = document.querySelector('[data-skills-count]');
    if (counter && Array.isArray(state.content.principles.skills)) {
      counter.textContent = countLabel(state.content.principles.skills.length, 'keahlian');
    }
  }

  function addSkill() {
    var p = state.content && state.content.principles;
    if (!p || !Array.isArray(p.skills)) return;
    p.skills.push('');
    paintSkills();
    if (state.statusKind === 'ok') setStatus('', '');
    syncBar();
    var inputs = document.querySelectorAll('[data-skills-list] input');
    if (inputs.length) inputs[inputs.length - 1].focus();
  }

  function removeSkill(index) {
    var p = state.content && state.content.principles;
    if (!p || !Array.isArray(p.skills)) return;
    if (index < 0 || index >= p.skills.length) return;
    p.skills.splice(index, 1);
    paintSkills();
    if (state.statusKind === 'ok') setStatus('', '');
    syncBar();

    var inputs = document.querySelectorAll('[data-skills-list] input');
    if (inputs.length) {
      var next = Math.min(index, inputs.length - 1);
      inputs[next].focus();
    } else {
      var add = document.querySelector('[data-skill-add]');
      if (add) add.focus();
    }
  }

  /* ---------- status + bar ---------- */

  function setStatus(kind, text, links) {
    var box = els.status;
    if (!box) return;
    if (statusTimer) {
      window.clearTimeout(statusTimer);
      statusTimer = null;
    }
    state.statusKind = kind || '';
    box.classList.remove('is-leaving');
    box.textContent = '';
    box.className = 'bar-status' + (kind ? ' is-' + kind : '');
    if (!kind || !text) return;
    box.appendChild(h('p', { class: 'status-text', text: text }));
    if (links && links.length) {
      var row = h('p', { class: 'status-links' });
      links.forEach(function (link) {
        row.appendChild(document.createTextNode(' '));
        row.appendChild(h('a', {
          href: link.href,
          target: '_blank',
          rel: 'noopener noreferrer',
          text: link.label
        }));
      });
      box.appendChild(row);
    }
    // Success is a toast; the bar keeps the durable saved state. Errors stay.
    if (kind === 'ok') statusTimer = window.setTimeout(hideStatus, 8000);
  }

  function hideStatus() {
    var box = els.status;
    if (!box || !state.statusKind) return;
    // Never pull the toast out from under a pointer or keyboard focus.
    var hovering = window.matchMedia && window.matchMedia('(hover:hover)').matches && box.matches(':hover');
    if (box.contains(document.activeElement) || hovering) {
      statusTimer = window.setTimeout(hideStatus, 2000);
      return;
    }
    box.classList.add('is-leaving');
    statusTimer = window.setTimeout(function () { setStatus('', ''); }, 190);
  }

  function syncBar() {
    if (!els.save) return;
    var dirty = isDirty();
    var savedClean = !!(state.savedAt && state.content && !dirty);
    els.stateLine.classList.toggle('is-dirty', dirty);
    els.stateLine.classList.toggle('is-saved', savedClean);

    var stateText = dirty
      ? 'Belum disimpan'
      : (savedClean ? 'Tersimpan' : (state.content ? 'Tidak ada perubahan' : 'Konten belum dimuat'));
    if (els.stateText.textContent !== stateText) els.stateText.textContent = stateText;

    var savedText = state.savedAt
      ? (savedClean ? timeLabel(state.savedAt) : 'Terakhir tersimpan ' + timeLabel(state.savedAt))
      : (dirty ? '' : 'Belum disimpan di tab ini');
    if (els.saved.textContent !== savedText) els.saved.textContent = savedText;

    renderSavedDetail(savedClean);

    var busy = state.saving;
    var disabled = !dirty || busy || !state.content;
    els.save.disabled = disabled;
    els.save.setAttribute('aria-disabled', disabled ? 'true' : 'false');
    els.reload.disabled = busy;
    els.reload.setAttribute('aria-disabled', busy ? 'true' : 'false');
    var label = busy ? 'Menyimpan…' : 'Simpan';
    if (els.save.textContent !== label) els.save.textContent = label;
    els.save.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  function renderSavedDetail(show) {
    var box = els.savedDetail;
    if (!box) return;
    box.textContent = '';
    box.hidden = !show;
    if (!show) return;
    box.appendChild(document.createTextNode('Live dalam ±15 detik'));
    if (state.lastCommit) {
      box.appendChild(document.createTextNode(' · '));
      var label = 'commit ' + state.lastCommit.sha.slice(0, 7);
      if (state.lastCommit.url) {
        box.appendChild(h('a', {
          class: 'state-commit',
          href: state.lastCommit.url,
          title: state.lastCommit.sha,
          target: '_blank',
          rel: 'noopener noreferrer',
          text: label
        }));
      } else {
        box.appendChild(h('span', { class: 'state-commit', title: state.lastCommit.sha, text: label }));
      }
    }
    box.appendChild(document.createTextNode(' · '));
    box.appendChild(h('a', {
      href: '../',
      target: '_blank',
      rel: 'noopener',
      text: 'Buka situs'
    }));
  }

  /* ---------- gate ---------- */

  function showGate(message) {
    els.app.hidden = true;
    els.gate.hidden = false;
    els.gateError.textContent = message || '';
    els.pass.value = '';
    els.pass.focus();
  }

  function showApp() {
    els.gate.hidden = true;
    els.app.hidden = false;
    els.gateError.textContent = '';
  }

  function focusAppTitle() {
    var heading = els.app.querySelector('h1');
    if (!heading) return;
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }

  function enterEditor(event) {
    if (event) event.preventDefault();
    var pass = els.pass.value;
    if (!pass.trim()) {
      els.gateError.textContent = 'Kata sandi belum diisi.';
      els.pass.focus();
      return;
    }
    state.password = pass;
    storeSet(PASS_KEY, pass);
    showApp();
    focusAppTitle();
    if (state.rendered) {
      showView('form');
      syncBar();
    } else {
      loadContent();
    }
  }

  function signOut() {
    if (isDirty() && !window.confirm('Ada perubahan yang belum disimpan. Keluar sekarang?')) return;
    storeRemove(PASS_KEY);
    storeRemove(SAVED_KEY);
    storeRemove(COMMIT_KEY);
    state.password = '';
    state.content = null;
    state.baseline = '';
    state.rendered = false;
    state.savedAt = 0;
    state.lastCommit = null;
    state.saving = false;
    els.formRoot.textContent = '';
    setStatus('', '');
    showGate('');
    syncBar();
  }

  /* ---------- navigation ---------- */

  function updateNavAvailability() {
    var links = els.nav.querySelectorAll('a[data-target]');
    Array.prototype.forEach.call(links, function (a) {
      var target = document.getElementById(a.getAttribute('data-target'));
      a.parentElement.hidden = !target;
    });
    Array.prototype.forEach.call(els.nav.querySelectorAll('.nav-group'), function (group) {
      var items = group.querySelectorAll('li');
      var visible = Array.prototype.some.call(items, function (li) { return !li.hidden; });
      group.hidden = !visible;
    });
  }

  function setActiveNav(id) {
    activeNavId = id;
    var links = els.nav.querySelectorAll('a[data-target]');
    Array.prototype.forEach.call(links, function (a) {
      if (a.getAttribute('data-target') === id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    scrollNavTo(id, false);
    window.requestAnimationFrame(updateNavScrollHints);
  }

  function scrollNavTo(id, instant) {
    var nav = els.nav;
    if (!nav || nav.hidden) return;
    var link = nav.querySelector('a[data-target="' + id + '"]');
    if (!link) return;
    if (nav.scrollWidth <= nav.clientWidth + 4) {
      updateNavScrollHints();
      return;
    }
    // Scroll only the strip itself, so the page never jumps vertically.
    var navBox = nav.getBoundingClientRect();
    var linkBox = link.getBoundingClientRect();
    var target = nav.scrollLeft + (linkBox.left - navBox.left) - (nav.clientWidth - linkBox.width) / 2;
    target = Math.max(0, Math.min(target, nav.scrollWidth - nav.clientWidth));
    var behavior = (instant || prefersReduced()) ? 'auto' : 'smooth';
    if (typeof nav.scrollTo === 'function') nav.scrollTo({ left: target, behavior: behavior });
    else nav.scrollLeft = target;
    window.requestAnimationFrame(updateNavScrollHints);
  }

  function updateNavScrollHints() {
    var nav = els.nav;
    var wrap = els.navWrap;
    if (!nav || !wrap || nav.hidden) return;
    var max = nav.scrollWidth - nav.clientWidth;
    wrap.classList.toggle('is-scrollable', max > 1);
    wrap.classList.toggle('is-scrolled', nav.scrollLeft > 4);
    wrap.classList.toggle('is-at-end', max <= 1 || nav.scrollLeft >= max - 2);
  }

  function setupScrollspy() {
    var sync = throttleRAF(function () {
      if (!state.rendered || els.formRoot.hidden) return;
      var best = '';
      for (var i = 0; i < SECTIONS.length; i++) {
        var sec = document.getElementById('sec-' + SECTIONS[i].key);
        if (!sec) continue;
        if (sec.getBoundingClientRect().top <= 140) best = 'sec-' + SECTIONS[i].key;
      }
      if (!best && SECTIONS.length) best = 'sec-' + SECTIONS[0].key;
      if (best && best !== activeNavId) setActiveNav(best);
    });
    spySync = sync;
    window.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', function () {
      sync();
      updateNavScrollHints();
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(updateNavScrollHints);
    }
    sync();
  }

  function scrollToSection(id) {
    var sec = document.getElementById(id);
    if (!sec) return;
    sec.scrollIntoView({ behavior: prefersReduced() ? 'auto' : 'smooth', block: 'start' });
    var heading = sec.querySelector('h2');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', '#' + id);
    }
  }

  function focusHash() {
    var id = String(window.location.hash || '').replace('#', '');
    if (!id || id.indexOf('sec-') !== 0) return;
    var sec = document.getElementById(id);
    if (!sec) return;
    window.requestAnimationFrame(function () {
      sec.scrollIntoView({ block: 'start' });
    });
  }

  /* ---------- form events ---------- */

  function setupFormEvents() {
    els.formRoot.addEventListener('input', function (event) {
      var target = event.target;
      var path = target && target.getAttribute ? target.getAttribute('data-path') : null;
      if (!path) return;
      if (!setPath(state.content, path, target.value)) return;
      if (CAPTION_KEYS.indexOf(lastKey(path)) !== -1) refreshCaption(path);
      if (state.statusKind === 'ok') setStatus('', '');
      syncBar();
    });

    els.formRoot.addEventListener('change', function (event) {
      var target = event.target;
      if (!target || target.type !== 'file') return;
      var slot = target.getAttribute('data-slot');
      if (slot) pickImage(slot, target);
    });

    els.formRoot.addEventListener('click', function (event) {
      var node = event.target;
      if (!node || !node.closest) return;

      if (node.closest('[data-skill-add]')) {
        addSkill();
        return;
      }

      var remove = node.closest('[data-skill-remove]');
      if (remove) {
        removeSkill(Number(remove.getAttribute('data-skill-remove')));
      }
    });

    document.addEventListener('keydown', function (event) {
      if (!(event.key === 's' || event.key === 'S')) return;
      if (!(event.metaKey || event.ctrlKey)) return;
      if (els.app.hidden) return;
      event.preventDefault();
      if (!els.save.disabled) save();
    });

    window.addEventListener('beforeunload', function (event) {
      if (!isDirty()) return;
      event.preventDefault();
      event.returnValue = '';
    });
  }

  /* ---------- init ---------- */

  function init() {
    els = {
      gate: document.getElementById('gate'),
      gateForm: document.getElementById('gate-form'),
      gateError: document.getElementById('gate-error'),
      pass: document.getElementById('pass'),
      app: document.getElementById('app'),
      nav: document.getElementById('secnav'),
      navWrap: document.getElementById('secnav-wrap'),
      loading: document.getElementById('view-loading'),
      loadError: document.getElementById('view-error'),
      loadErrorText: document.getElementById('load-error-text'),
      retry: document.getElementById('retry'),
      formRoot: document.getElementById('form-root'),
      save: document.getElementById('save'),
      reload: document.getElementById('reload'),
      signout: document.getElementById('signout'),
      status: document.getElementById('status'),
      stateLine: document.getElementById('state-line'),
      stateText: document.getElementById('state-text'),
      saved: document.getElementById('saved'),
      savedDetail: document.getElementById('saved-detail')
    };

    els.gateForm.addEventListener('submit', enterEditor);
    els.pass.addEventListener('input', function () {
      els.gateError.textContent = '';
    });
    els.save.addEventListener('click', save);
    els.reload.addEventListener('click', function () {
      if (state.saving) return;
      if (isDirty() && !window.confirm('Perubahan yang belum disimpan akan hilang. Muat ulang konten dari content.json?')) return;
      setStatus('', '');
      loadContent();
    });
    els.retry.addEventListener('click', function () {
      loadContent();
    });
    els.signout.addEventListener('click', signOut);

    els.nav.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('a[data-target]') : null;
      if (!link) return;
      var id = link.getAttribute('data-target');
      if (!document.getElementById(id)) return;
      event.preventDefault();
      setActiveNav(id);
      scrollToSection(id);
    });

    els.nav.addEventListener('scroll', updateNavScrollHints, { passive: true });

    setupFormEvents();
    setupScrollspy();

    var saved = Number(storeGet(SAVED_KEY));
    if (saved > 0 && saved <= Date.now()) state.savedAt = saved;
    var storedCommit = storeGet(COMMIT_KEY);
    if (storedCommit) {
      try {
        var info = JSON.parse(storedCommit);
        if (info && typeof info.sha === 'string' && /^[0-9a-f]{7,40}$/i.test(info.sha)) {
          state.lastCommit = {
            sha: info.sha,
            url: typeof info.url === 'string' && /^https:\/\//.test(info.url) ? info.url : ''
          };
        }
      } catch (err) {
        storeRemove(COMMIT_KEY);
      }
    }

    var stored = storeGet(PASS_KEY);
    if (stored) {
      state.password = stored;
      showApp();
      loadContent();
    } else {
      showGate('');
    }
    syncBar();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
