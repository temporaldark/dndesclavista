(function () {
  'use strict';

  const STORAGE_KEY = 'vtt_external_fichas_v1';
  const DEFAULT_AVATAR_SVG = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='32' fill='%231e2433'/%3E%3Ccircle cx='32' cy='24' r='12' fill='%23c9a84c'/%3E%3Cpath d='M14 54c0-10 8-16 18-16s18 6 18 16' fill='%23c9a84c'/%3E%3C/svg%3E";

  const SAVES = [
    { key: 'fue', label: 'Fuerza (FUE)' },
    { key: 'des', label: 'Destreza (DES)' },
    { key: 'con', label: 'Constitución (CON)' },
    { key: 'int', label: 'Inteligencia (INT)' },
    { key: 'sab', label: 'Sabiduría (SAB)' },
    { key: 'car', label: 'Carisma (CAR)' }
  ];

  const SKILLS = [
    { key: 'acrobacias', label: 'Acrobacias', stat: 'des' },
    { key: 'atletismo', label: 'Atletismo', stat: 'fue' },
    { key: 'conocimiento_arcano', label: 'C. Arcano', stat: 'int' },
    { key: 'engano', label: 'Engaño', stat: 'car' },
    { key: 'historia', label: 'Historia', stat: 'int' },
    { key: 'interpretacion', label: 'Interpretación', stat: 'car' },
    { key: 'intimidacion', label: 'Intimidación', stat: 'car' },
    { key: 'investigacion', label: 'Investigación', stat: 'int' },
    { key: 'juego_manos', label: 'Juego de Manos', stat: 'des' },
    { key: 'medicina', label: 'Medicina', stat: 'sab' },
    { key: 'naturaleza', label: 'Naturaleza', stat: 'int' },
    { key: 'percepcion', label: 'Percepción', stat: 'sab' },
    { key: 'perspicacia', label: 'Perspicacia', stat: 'sab' },
    { key: 'persuasion', label: 'Persuasión', stat: 'car' },
    { key: 'religion', label: 'Religión', stat: 'int' },
    { key: 'sigilo', label: 'Sigilo', stat: 'des' },
    { key: 'supervivencia', label: 'Supervivencia', stat: 'sab' },
    { key: 'trato_animales', label: 'Trato con Animales', stat: 'sab' }
  ];

  let sheets = [];
  let activeId = null;
  let iniTouched = false;

  const $ = (id) => document.getElementById(id);

  function loadSheets() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      sheets = Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      sheets = [];
    }
  }

  function persistSheets() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sheets));
    } catch (e) {
      showToast('No se pudo guardar (almacenamiento lleno). Prueba una imagen más ligera.');
    }
  }

  function calcMod(score) {
    const val = parseInt(score, 10);
    return Math.floor(((isNaN(val) ? 10 : val) - 10) / 2);
  }

  function formatMod(mod) {
    return mod >= 0 ? `+${mod}` : `${mod}`;
  }

  function calcProfBonus(level) {
    const lvl = Math.max(1, Math.min(20, parseInt(level, 10) || 1));
    return Math.ceil(lvl / 4) + 1;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('r20-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function compressImage(file, maxW = 400, maxH = 400, quality = 0.85) {
    if (file && file.type === 'image/gif') {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(ev.target.result);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });
    }
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxW || h > maxH) {
            const ratio = Math.min(maxW / w, maxH / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => resolve(null);
        img.src = ev.target.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  function buildChecksUI() {
    const savesList = $('saves-list');
    if (savesList) {
      savesList.innerHTML = SAVES.map(s => `
        <div class="r20-check-row">
          <label>
            <input type="checkbox" class="save-prof-check" data-save="${s.key}">
            <span>${s.label}</span>
          </label>
          <span class="r20-check-bonus" id="save-bonus-${s.key}">+0</span>
        </div>
      `).join('');
    }

    const skillsList = $('skills-list');
    if (skillsList) {
      skillsList.innerHTML = SKILLS.map(sk => `
        <div class="r20-check-row">
          <label>
            <input type="checkbox" class="skill-prof-check" data-skill="${sk.key}" data-stat="${sk.stat}">
            <span>${sk.label} <small style="color:var(--text-muted)">(${sk.stat.toUpperCase()})</small></span>
          </label>
          <span class="r20-check-bonus" id="skill-bonus-${sk.key}">+0</span>
        </div>
      `).join('');
    }

    document.querySelectorAll('.save-prof-check, .skill-prof-check').forEach(cb => {
      cb.addEventListener('change', updateDerivedValues);
    });
  }

  function updateDerivedValues() {
    const prof = calcProfBonus($('sheet-nivel')?.value);
    const profEl = $('prof-bonus-display');
    if (profEl) profEl.textContent = `+${prof}`;

    const mods = {};
    SAVES.forEach(s => {
      const score = $('sheet-' + s.key)?.value;
      const mod = calcMod(score);
      mods[s.key] = mod;
      const modEl = $('mod-' + s.key);
      if (modEl) modEl.textContent = formatMod(mod);

      const cb = document.querySelector(`.save-prof-check[data-save="${s.key}"]`);
      const total = mod + (cb && cb.checked ? prof : 0);
      const saveEl = $('save-bonus-' + s.key);
      if (saveEl) saveEl.textContent = formatMod(total);
    });

    SKILLS.forEach(sk => {
      const cb = document.querySelector(`.skill-prof-check[data-skill="${sk.key}"]`);
      const total = (mods[sk.stat] || 0) + (cb && cb.checked ? prof : 0);
      const skEl = $('skill-bonus-' + sk.key);
      if (skEl) skEl.textContent = formatMod(total);
    });
  }

  function buildCompiledNotes(data) {
    const parts = [];
    const headerBits = [];
    if (data.clase) headerBits.push(`Clase: ${data.clase}`);
    if (data.raza) headerBits.push(`Raza: ${data.raza}`);
    if (data.trasfondo) headerBits.push(`Trasfondo: ${data.trasfondo}`);
    if (headerBits.length) parts.push(headerBits.join(' | '));

    const prof = calcProfBonus(data.nivel);
    parts.push(`Bono de Competencia: +${prof}`);

    if (data.salvaciones?.length) {
      const saveNames = data.salvaciones.map(k => {
        const s = SAVES.find(x => x.key === k);
        const val = calcMod(data[k === 'fue' ? 'fuerza' : k === 'des' ? 'destreza' : k === 'con' ? 'constitucion' : k === 'int' ? 'inteligencia' : k === 'sab' ? 'sabiduria' : 'carisma']) + prof;
        return `${s ? s.key.toUpperCase() : k.toUpperCase()} ${formatMod(val)}`;
      });
      parts.push(`Salvaciones competentes: ${saveNames.join(', ')}`);
    }

    if (data.habilidades?.length) {
      const statMap = { fue: 'fuerza', des: 'destreza', con: 'constitucion', int: 'inteligencia', sab: 'sabiduria', car: 'carisma' };
      const skillNames = data.habilidades.map(k => {
        const sk = SKILLS.find(x => x.key === k);
        if (!sk) return k;
        const val = calcMod(data[statMap[sk.stat]]) + prof;
        return `${sk.label} ${formatMod(val)}`;
      });
      parts.push(`Habilidades: ${skillNames.join(', ')}`);
    }

    if (data.ataques?.trim()) parts.push(`--- ATAQUES ---\n${data.ataques.trim()}`);
    if (data.conjuros?.trim()) parts.push(`--- CONJUROS ---\n${data.conjuros.trim()}`);
    if (data.rasgos?.trim()) parts.push(`--- RASGOS Y TALENTOS ---\n${data.rasgos.trim()}`);
    if (data.equipo?.trim()) parts.push(`--- EQUIPO Y NOTAS ---\n${data.equipo.trim()}`);

    return parts.join('\n\n');
  }

  function readFormIntoSheet(existingId) {
    const nivel = Math.max(1, parseInt($('sheet-nivel').value, 10) || 1);
    const salvaciones = Array.from(document.querySelectorAll('.save-prof-check:checked')).map(c => c.dataset.save);
    const habilidades = Array.from(document.querySelectorAll('.skill-prof-check:checked')).map(c => c.dataset.skill);

    const previewSrc = $('sheet-avatar-preview').src || DEFAULT_AVATAR_SVG;
    const sheet = {
      id: existingId || ('ext_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6)),
      nombre: ($('sheet-nombre').value || '').trim() || 'Personaje sin nombre',
      tipo: $('sheet-tipo').value || 'jugador',
      clase: ($('sheet-clase').value || '').trim(),
      raza: ($('sheet-raza').value || '').trim(),
      trasfondo: ($('sheet-trasfondo').value || '').trim(),
      nivel,
      altura: parseFloat($('sheet-altura').value) || 1.75,
      tamanio_base: $('sheet-tamanio').value || 'mediano',
      color_aro: $('sheet-color-aro').value || '#c9a84c',
      imagen: previewSrc,
      fuerza: parseInt($('sheet-fue').value, 10) || 10,
      destreza: parseInt($('sheet-des').value, 10) || 10,
      constitucion: parseInt($('sheet-con').value, 10) || 10,
      inteligencia: parseInt($('sheet-int').value, 10) || 10,
      sabiduria: parseInt($('sheet-sab').value, 10) || 10,
      carisma: parseInt($('sheet-car').value, 10) || 10,
      ac: parseInt($('sheet-ac').value, 10) || 10,
      iniciativa: parseInt($('sheet-ini').value, 10) || 0,
      velocidad: parseInt($('sheet-vel').value, 10) || 30,
      hp_actual: parseInt($('sheet-hp-act').value, 10) || 10,
      hp_maximo: Math.max(1, parseInt($('sheet-hp-max').value, 10) || 10),
      salvaciones,
      habilidades,
      ataques: $('sheet-ataques').value || '',
      conjuros: $('sheet-conjuros').value || '',
      rasgos: $('sheet-rasgos').value || '',
      equipo: $('sheet-equipo').value || '',
      updatedAt: Date.now()
    };

    sheet.notas = buildCompiledNotes(sheet);
    return sheet;
  }

  function loadSheetIntoForm(sheet) {
    activeId = sheet ? sheet.id : null;
    iniTouched = Boolean(sheet);

    $('sheet-id').value = sheet ? sheet.id : '';
    $('sheet-nombre').value = sheet ? (sheet.nombre || '') : '';
    $('sheet-clase').value = sheet ? (sheet.clase || '') : '';
    $('sheet-nivel').value = sheet ? (sheet.nivel ?? 1) : 1;
    $('sheet-raza').value = sheet ? (sheet.raza || '') : '';
    $('sheet-trasfondo').value = sheet ? (sheet.trasfondo || '') : '';
    $('sheet-tipo').value = sheet ? (sheet.tipo || 'jugador') : 'jugador';
    $('sheet-tamanio').value = sheet ? (sheet.tamanio_base || 'mediano') : 'mediano';
    $('sheet-altura').value = sheet ? (sheet.altura ?? 1.75) : 1.75;
    $('sheet-color-aro').value = sheet ? (sheet.color_aro || '#c9a84c') : '#c9a84c';

    const img = (sheet && sheet.imagen) ? sheet.imagen : DEFAULT_AVATAR_SVG;
    $('sheet-avatar-preview').src = img;
    $('sheet-avatar-file').value = '';
    $('sheet-avatar-url').value = (img && !img.startsWith('data:')) ? img : '';

    $('sheet-fue').value = sheet ? (sheet.fuerza ?? 10) : 10;
    $('sheet-des').value = sheet ? (sheet.destreza ?? 10) : 10;
    $('sheet-con').value = sheet ? (sheet.constitucion ?? 10) : 10;
    $('sheet-int').value = sheet ? (sheet.inteligencia ?? 10) : 10;
    $('sheet-sab').value = sheet ? (sheet.sabiduria ?? 10) : 10;
    $('sheet-car').value = sheet ? (sheet.carisma ?? 10) : 10;

    $('sheet-ac').value = sheet ? (sheet.ac ?? 12) : 12;
    $('sheet-ini').value = sheet ? (sheet.iniciativa ?? 0) : 0;
    $('sheet-vel').value = sheet ? (sheet.velocidad ?? 30) : 30;
    $('sheet-hp-act').value = sheet ? (sheet.hp_actual ?? 10) : 10;
    $('sheet-hp-max').value = sheet ? (sheet.hp_maximo ?? 10) : 10;

    const savesSet = new Set(sheet?.salvaciones || []);
    document.querySelectorAll('.save-prof-check').forEach(cb => {
      cb.checked = savesSet.has(cb.dataset.save);
    });

    const skillsSet = new Set(sheet?.habilidades || []);
    document.querySelectorAll('.skill-prof-check').forEach(cb => {
      cb.checked = skillsSet.has(cb.dataset.skill);
    });

    $('sheet-ataques').value = sheet ? (sheet.ataques || '') : '';
    $('sheet-conjuros').value = sheet ? (sheet.conjuros || '') : '';
    $('sheet-rasgos').value = sheet ? (sheet.rasgos || '') : '';
    $('sheet-equipo').value = sheet ? (sheet.equipo || '') : '';

    $('btn-duplicate-sheet').classList.toggle('hidden', !sheet);
    $('save-feedback').textContent = sheet ? `Editando: ${sheet.nombre}` : 'Creando nueva ficha';

    updateDerivedValues();
    renderSavedList();
  }

  function renderSavedList() {
    const listEl = $('saved-sheets-list');
    const countEl = $('sheets-count');
    const mobCountEl = $('mob-sheets-count');
    if (countEl) countEl.textContent = sheets.length;
    if (mobCountEl) mobCountEl.textContent = sheets.length;
    if (!listEl) return;

    const q = ($('search-sheets')?.value || '').toLowerCase().trim();
    const filtered = sheets.filter(s => {
      if (!q) return true;
      return (s.nombre || '').toLowerCase().includes(q) ||
        (s.clase || '').toLowerCase().includes(q) ||
        (s.raza || '').toLowerCase().includes(q);
    });

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="r20-empty">${sheets.length === 0 ? 'Aún no tienes fichas guardadas.<br>Crea tu primera ficha en el editor.' : 'No se encontraron coincidencias.'}</div>`;
      return;
    }

    listEl.innerHTML = '';
    filtered.forEach(s => {
      const card = document.createElement('div');
      card.className = `r20-saved-card ${s.id === activeId ? 'active' : ''}`;
      const subParts = [];
      if (s.clase) subParts.push(s.clase);
      subParts.push(`Nv ${s.nivel || 1}`);
      subParts.push(`HP ${s.hp_actual}/${s.hp_maximo}`);
      subParts.push(`CA ${s.ac}`);

      card.innerHTML = `
        <img src="${s.imagen || DEFAULT_AVATAR_SVG}" alt="${s.nombre}" referrerpolicy="no-referrer">
        <div class="r20-saved-info">
          <div class="r20-saved-name"></div>
          <div class="r20-saved-sub"></div>
        </div>
        <div class="r20-saved-actions">
          <button type="button" class="r20-btn r20-btn-xs r20-btn-danger btn-del-saved" title="Eliminar ficha">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
      `;
      card.querySelector('.r20-saved-name').textContent = s.nombre;
      card.querySelector('.r20-saved-sub').textContent = subParts.join(' • ');
      const imgEl = card.querySelector('img');
      imgEl.addEventListener('error', () => { imgEl.src = DEFAULT_AVATAR_SVG; }, { once: true });

      card.addEventListener('click', (e) => {
        if (e.target.closest('.btn-del-saved')) return;
        loadSheetIntoForm(s);
        switchMobileView('editor');
      });

      card.querySelector('.btn-del-saved').addEventListener('click', (e) => {
        e.stopPropagation();
        if (!confirm(`¿Eliminar "${s.nombre}" de tus fichas guardadas?`)) return;
        sheets = sheets.filter(item => item.id !== s.id);
        persistSheets();
        if (activeId === s.id) loadSheetIntoForm(null);
        else renderSavedList();
        showToast('Ficha eliminada');
      });

      listEl.appendChild(card);
    });
  }

  function switchMobileView(view) {
    const sidebar = $('r20-sidebar');
    const editor = $('r20-editor-pane');
    const tabEditor = $('mob-tab-editor');
    const tabList = $('mob-tab-list');
    if (!sidebar || !editor) return;

    const showList = view === 'list';
    sidebar.classList.toggle('active-mobile', showList);
    editor.classList.toggle('active-mobile', !showList);
    tabList?.classList.toggle('active', showList);
    tabEditor?.classList.toggle('active', !showList);
  }

  function init() {
    buildChecksUI();
    loadSheets();

    // Tabs internas del editor Roll20
    document.querySelectorAll('.r20-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.r20-tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.r20-section').forEach(s => s.classList.remove('active'));
        btn.classList.add('active');
        $(btn.dataset.section)?.classList.add('active');
      });
    });

    // Switcher móvil (Editor vs Mis Fichas)
    $('mob-tab-editor')?.addEventListener('click', () => switchMobileView('editor'));
    $('mob-tab-list')?.addEventListener('click', () => switchMobileView('list'));

    // Atributos y Nivel en tiempo real
    SAVES.forEach(s => {
      $('sheet-' + s.key)?.addEventListener('input', () => {
        if (s.key === 'des' && !iniTouched) {
          $('sheet-ini').value = calcMod($('sheet-des').value);
        }
        updateDerivedValues();
      });
    });
    $('sheet-nivel')?.addEventListener('input', updateDerivedValues);
    $('sheet-ini')?.addEventListener('input', () => { iniTouched = true; });

    // Tirar 4d6 descartando menor
    $('btn-roll-stats')?.addEventListener('click', () => {
      SAVES.forEach(s => {
        const rolls = [1, 2, 3, 4].map(() => Math.floor(Math.random() * 6) + 1).sort((a, b) => a - b);
        const total = rolls[1] + rolls[2] + rolls[3];
        $('sheet-' + s.key).value = total;
      });
      if (!iniTouched) {
        $('sheet-ini').value = calcMod($('sheet-des').value);
      }
      updateDerivedValues();
      showToast('🎲 Atributos generados (4d6 descarta menor)');
    });

    // Llenar HP Actual = HP Máximo
    $('btn-sync-hp')?.addEventListener('click', () => {
      $('sheet-hp-act').value = $('sheet-hp-max').value || 10;
    });

    // Avatar
    $('sheet-avatar-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const compressed = await compressImage(file);
      if (compressed) {
        $('sheet-avatar-preview').src = compressed;
        $('sheet-avatar-url').value = '';
      }
    });
    $('sheet-avatar-url')?.addEventListener('input', (e) => {
      const val = (e.target.value || '').trim();
      $('sheet-avatar-preview').src = val || DEFAULT_AVATAR_SVG;
    });
    $('sheet-avatar-preview').addEventListener('error', () => {
      $('sheet-avatar-preview').src = DEFAULT_AVATAR_SVG;
    });

    // Guardar ficha
    $('r20-sheet-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const existingId = $('sheet-id').value || null;
      const saved = readFormIntoSheet(existingId);
      const idx = sheets.findIndex(s => s.id === saved.id);
      if (idx !== -1) {
        sheets[idx] = saved;
      } else {
        sheets.unshift(saved);
      }
      persistSheets();
      loadSheetIntoForm(saved);
      showToast(`✅ "${saved.nombre}" guardada en Mis Fichas`);
    });

    // Nueva ficha
    $('btn-new-sheet')?.addEventListener('click', () => {
      loadSheetIntoForm(null);
      switchMobileView('editor');
    });

    // Duplicar ficha
    $('btn-duplicate-sheet')?.addEventListener('click', () => {
      const copy = readFormIntoSheet(null);
      copy.nombre = `${copy.nombre} (Copia)`;
      sheets.unshift(copy);
      persistSheets();
      loadSheetIntoForm(copy);
      showToast(`📋 Copia "${copy.nombre}" creada`);
    });

    // Buscar
    $('search-sheets')?.addEventListener('input', renderSavedList);

    // Exportar / Importar JSON
    $('btn-export-all')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(sheets, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mis_fichas_roll20_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    $('btn-import-all')?.addEventListener('click', () => $('input-import-file')?.click());
    $('input-import-file')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          const arr = Array.isArray(parsed) ? parsed : [parsed];
          let added = 0;
          arr.forEach(item => {
            if (item && item.nombre) {
              const id = item.id || ('ext_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6));
              if (!sheets.some(s => s.id === id)) {
                sheets.unshift({ ...item, id });
                added++;
              }
            }
          });
          persistSheets();
          renderSavedList();
          showToast(`📥 ${added} ficha(s) importada(s)`);
        } catch (_) {
          showToast('Archivo JSON inválido');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Cargar la primera ficha o iniciar en blanco
    loadSheetIntoForm(sheets[0] || null);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
