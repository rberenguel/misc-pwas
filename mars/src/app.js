/*
 * MARS Core War PWA Controller
 */
import { assemble, disassembleCell, OPCODE_MAP } from './assembler.js';
import { MarsEngine, WARRIOR_PALETTE } from './mars-engine.js';
import { CoreVisualizer } from './visualizer.js';
import {
  getAllWarriors, loadCustomWarriors, saveCustomWarriors,
  loadConfig, saveConfig, loadClearedChallenges, saveClearedChallenge,
  loadHillHistory, saveHillHistory, exportAllData, importAllData
} from './storage.js';
import { BUILTIN_WARRIORS } from './warriors.js';
import { toggleAudio, playBattlePulse, playBreakpointHit, playRoundEnd } from './audio.js';
import {
  OPCODE_DOCS, OPCODE_HINT_MAP, MODE_DOCS, MODIFIER_DOCS,
  SNIPPETS, TUTORIAL_LESSONS, EXTERNAL_REFERENCES, CHALLENGES
} from './learn-data.js';

const PSEUDO_SET = new Set(['ORG', 'END', 'EQU', 'FOR', 'ROF', 'PIN']);

class MarsApp {
  constructor() {
    this.config = loadConfig();
    this.warriors = getAllWarriors();
    this.engine = null;
    this.visualizer = null;

    this.running = false;
    this.rafId = null;
    this.lastFrameTs = 0;
    this.cycleAccumulator = 0;

    this.activeSlot = 0;       // Which warrior slot (0..3) is being edited
    this.activeStudioTab = 'code';
    this.activeMobileTab = 'arena';
    this.activeLearnSub = 'challenges';
    this.libraryFilter = 'all';
    this.challengeLastResult = {};
    this.selectedAddr = 0;
    this.draftCodes = {};      // Per-slot live source buffer
    this.assembledSlots = [];
    this.currentPlacements = [];
    this.currentSeed = (Date.now() & 0xFFFF) >>> 0;
    this.seedLocked = false;
    this.currentStartTurn = 0;
    this.maxReachedCycle = 0;
    this.breakpoints = new Set();
    this.undoStacks = {};
    this.lastTotalProcs = 0;

    this._cacheDom();
    this._bindEvents();
    this._init();
  }

  _cacheDom() {
    this.el = {
      statusDot: document.getElementById('status-dot'),
      cycleNum: document.getElementById('cycle-num'),
      cycleMax: document.getElementById('cycle-max'),
      btnAudio: document.getElementById('btn-audio'),
      iconAudio: document.getElementById('icon-audio'),
      btnQuickRematch: document.getElementById('btn-quick-rematch'),
      warriorStrip: document.getElementById('warrior-strip'),
      canvas: document.getElementById('core-canvas'),
      btnZoomReset: document.getElementById('btn-zoom-reset'),
      resultBanner: document.getElementById('result-banner'),
      resultBadge: document.getElementById('result-badge'),
      resultText: document.getElementById('result-text'),
      btnBannerRematch: document.getElementById('btn-banner-rematch'),
      btnStepBack: document.getElementById('btn-step-back'),
      timelineSlider: document.getElementById('timeline-slider'),
      btnSeedLock: document.getElementById('btn-seed-lock'),
      iconSeedLock: document.getElementById('icon-seed-lock'),
      seedLabel: document.getElementById('seed-label'),
      miniAddr: document.getElementById('mini-addr'),
      miniDisasm: document.getElementById('mini-disasm'),
      miniOwner: document.getElementById('mini-owner'),
      btnToggleBp: document.getElementById('btn-toggle-bp'),
      btnPlay: document.getElementById('btn-play'),
      iconPlay: document.getElementById('icon-play'),
      iconPause: document.getElementById('icon-pause'),
      labelPlay: document.getElementById('label-play'),
      btnStep1: document.getElementById('btn-step1'),
      btnStep100: document.getElementById('btn-step100'),
      btnReset: document.getElementById('btn-reset'),
      speedSlider: document.getElementById('speed-slider'),
      speedLabel: document.getElementById('speed-label'),
      studioShell: document.querySelector('.studio-shell'),
      arenaPane: document.querySelector('.pane-arena'),
      desktopTabs: document.querySelectorAll('.seg-tab'),
      studioPanes: document.querySelectorAll('.studio-pane'),
      mobileTabs: document.querySelectorAll('.m-tab'),
      editorSlotPills: document.getElementById('editor-slot-pills'),
      editorName: document.getElementById('editor-name'),
      editorStatus: document.getElementById('editor-status'),
      codeInput: document.getElementById('code-input'),
      codeHighlight: document.getElementById('code-highlight'),
      codeGutter: document.getElementById('code-gutter'),
      opcodeHint: document.getElementById('opcode-hint'),
      symbolBar: document.getElementById('symbol-bar'),
      btnUndo: document.getElementById('btn-undo'),
      btnRedo: document.getElementById('btn-redo'),
      btnShareWarrior: document.getElementById('btn-share-warrior'),
      btnSaveWarrior: document.getElementById('btn-save-warrior'),
      btnDeploy: document.getElementById('btn-deploy'),
      libraryFilters: document.getElementById('library-filters'),
      warriorList: document.getElementById('warrior-list'),
      btnNewWarrior: document.getElementById('btn-new-warrior'),
      btnExportJson: document.getElementById('btn-export-json'),
      btnImportFile: document.getElementById('btn-import-file'),
      fileImportInput: document.getElementById('file-import-input'),
      inspectAddrInput: document.getElementById('inspect-addr-input'),
      pcJumpPills: document.getElementById('pc-jump-pills'),
      coreDump: document.getElementById('core-dump'),
      btnRunHill: document.getElementById('btn-run-hill'),
      hillTiming: document.getElementById('hill-timing'),
      hillResults: document.getElementById('hill-results'),
      matchTiming: document.getElementById('match-timing'),
      matchResults: document.getElementById('match-results'),
      settingWarriors: document.getElementById('setting-warriors'),
      settingCoresize: document.getElementById('setting-coresize'),
      settingMaxcycles: document.getElementById('setting-maxcycles'),
      learnSubtabs: document.getElementById('learn-subtabs'),
      learnChallenges: document.getElementById('learn-challenges'),
      learnGuide: document.getElementById('learn-guide'),
      learnRef: document.getElementById('learn-ref'),
      refSearch: document.getElementById('ref-search'),
      refContent: document.getElementById('ref-content')
    };
  }

  async _init() {
    this.el.speedSlider.value = String(this.config.speedLevel);
    this._updateSpeedLabel();

    this.engine = await MarsEngine.load('./mars.wasm');
    this.visualizer = new CoreVisualizer(
      this.el.canvas,
      this.engine,
      (addr) => this._selectCell(addr),
      (zoom) => {
        this.el.btnZoomReset.classList.toggle('hidden', zoom <= 1.05);
        this.el.btnZoomReset.textContent = `${zoom.toFixed(1)}×`;
      }
    );
    this.visualizer.breakpoints = this.breakpoints;

    this._syncSlotDrafts();
    this._loadSharedFromHash();
    this._renderEditorSlots();
    this._loadSlotIntoEditor(0);
    this._renderLibrary();
    this._renderSettings();
    this._renderChallenges();
    this._renderGuide();
    this._renderRef('');

    this.resetBattle({ autoRun: false });
    this._startLoop();

    // Register Service Worker with standard misc-pwas update banner
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'activated' && navigator.serviceWorker.controller) {
              const banner = document.getElementById('update-banner');
              if (banner) banner.style.display = 'flex';
            }
          });
        });
      }).catch(() => {});

      const link = document.getElementById('update-link');
      if (link) link.addEventListener('click', (e) => { e.preventDefault(); window.location.reload(); });
      const close = document.getElementById('update-close');
      if (close) close.addEventListener('click', () => {
        const banner = document.getElementById('update-banner');
        if (banner) banner.style.display = 'none';
      });
    }
  }

  _getWarriorById(id) {
    return this.warriors.find((w) => w.id === id) || this.warriors[0];
  }

  _syncSlotDrafts() {
    for (let i = 0; i < 4; i++) {
      const w = this._getWarriorById(this.config.slots[i]);
      if (!this.draftCodes[i]) {
        this.draftCodes[i] = { id: w.id, name: w.name, code: w.code };
      }
    }
  }

  _speedCyclesPerSec() {
    // Exponential curve: 1 -> 4 cyc/s, 50 -> 1,200 cyc/s, 100 -> 60,000 cyc/s
    const v = Number(this.el.speedSlider.value);
    return Math.round(Math.pow(10, 0.6 + (v / 100) * 4.2));
  }

  _updateSpeedLabel() {
    const cps = this._speedCyclesPerSec();
    this.el.speedLabel.textContent = cps >= 1000 ? `${(cps / 1000).toFixed(cps >= 10000 ? 0 : 1)}k/s` : `${cps}/s`;
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      if (this.visualizer) this.visualizer.resize();
    });

    // Keyboard shortcuts on iPad/Desktop
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        this.toggleRun();
      } else if (e.key === 'r' || e.key === 'R') {
        this.resetBattle({ autoRun: true });
      } else if (e.key === 's' || e.key === 'S') {
        this.stepCycles(1);
      }
    });

    // Audio toggle & Zoom reset
    this.el.btnAudio.addEventListener('click', () => {
      const on = toggleAudio();
      this.el.btnAudio.classList.toggle('active', on);
      this.el.iconAudio.className = on ? 'ph-light ph-speaker-high' : 'ph-light ph-speaker-slash';
    });
    this.el.btnZoomReset.addEventListener('click', () => {
      if (this.visualizer) this.visualizer.resetZoom();
    });

    // Time-Travel Timeline, Step Back, Seed Lock & Breakpoints
    this.el.btnStepBack.addEventListener('click', () => {
      if (!this.engine) return;
      const cur = this.engine.getState().cycle;
      if (cur > 0) this.seekToCycle(cur - 1);
    });
    this.el.timelineSlider.addEventListener('input', () => {
      this.seekToCycle(Number(this.el.timelineSlider.value));
    });
    this.el.btnSeedLock.addEventListener('click', () => {
      this.seedLocked = !this.seedLocked;
      this.el.btnSeedLock.classList.toggle('locked', this.seedLocked);
      this.el.iconSeedLock.className = this.seedLocked ? 'ph-light ph-lock' : 'ph-light ph-lock-open';
    });
    this.el.btnToggleBp.addEventListener('click', () => this._toggleBreakpoint(this.selectedAddr));

    // Transport
    this.el.btnPlay.addEventListener('click', () => this.toggleRun());
    this.el.btnStep1.addEventListener('click', () => this.stepCycles(1));
    this.el.btnStep100.addEventListener('click', () => this.stepCycles(100));
    this.el.btnReset.addEventListener('click', () => this.resetBattle({ autoRun: false, keepSeed: true }));
    this.el.btnQuickRematch.addEventListener('click', () => this.resetBattle({ autoRun: true }));
    this.el.btnBannerRematch.addEventListener('click', () => this.resetBattle({ autoRun: true }));

    this.el.speedSlider.addEventListener('input', () => {
      this.config.speedLevel = Number(this.el.speedSlider.value);
      saveConfig(this.config);
      this._updateSpeedLabel();
    });

    // Desktop Studio Tabs
    this.el.desktopTabs.forEach((btn) => {
      btn.addEventListener('click', () => this._switchStudioTab(btn.dataset.tab));
    });

    // Mobile Bottom Tabs
    this.el.mobileTabs.forEach((btn) => {
      btn.addEventListener('click', () => this._switchMobileTab(btn.dataset.mtab));
    });

    // Code Editor input & scroll sync
    this.el.codeInput.addEventListener('input', () => {
      this._pushUndo(this.activeSlot, this.el.codeInput.value);
      this.draftCodes[this.activeSlot].code = this.el.codeInput.value;
      this._updateHighlight();
      this._updateGutter();
      this._validateEditor();
      this._updateOpcodeHint();
    });
    this.el.codeInput.addEventListener('keyup', () => this._updateOpcodeHint());
    this.el.codeInput.addEventListener('click', () => this._updateOpcodeHint());
    this.el.codeInput.addEventListener('focus', () => this._updateOpcodeHint());
    this.el.codeInput.addEventListener('scroll', () => {
      this.el.codeHighlight.scrollTop = this.el.codeInput.scrollTop;
      this.el.codeHighlight.scrollLeft = this.el.codeInput.scrollLeft;
      this.el.codeGutter.scrollTop = this.el.codeInput.scrollTop;
    });
    this.el.btnUndo.addEventListener('click', () => this._applyUndoRedo(-1));
    this.el.btnRedo.addEventListener('click', () => this._applyUndoRedo(1));
    this.el.codeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        this._insertAtCursor('    ');
      }
    });
    this.el.editorName.addEventListener('input', () => {
      this.draftCodes[this.activeSlot].name = this.el.editorName.value || 'Untitled';
    });

    // iOS Symbol Accessory Bar
    this.el.symbolBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-ins]');
      if (!btn) return;
      this._insertAtCursor(btn.dataset.ins);
    });

    this.el.btnShareWarrior.addEventListener('click', () => this._shareCurrentWarrior());
    this.el.btnSaveWarrior.addEventListener('click', () => this._saveCurrentWarrior());
    this.el.btnDeploy.addEventListener('click', () => {
      const ok = this._validateEditor();
      if (!ok) return;
      this.resetBattle({ autoRun: true });
      if (window.innerWidth < 860) this._switchMobileTab('arena');
    });

    // Learn sub-tabs & Reference search
    this.el.learnSubtabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lsub]');
      if (!btn) return;
      this._switchLearnSub(btn.dataset.lsub);
    });
    this.el.refSearch.addEventListener('input', () => {
      this._renderRef(this.el.refSearch.value);
    });

    // Library
    this.el.libraryFilters.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-pill');
      if (!btn) return;
      this.libraryFilter = btn.dataset.filter;
      this.el.libraryFilters.querySelectorAll('.filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
      this._renderLibrary();
    });

    this.el.btnNewWarrior.addEventListener('click', () => {
      this.draftCodes[this.activeSlot] = {
        id: 'custom-' + Date.now(),
        name: 'My Warrior',
        code: `;redcode-94\n;name My Warrior\n;strategy Custom Redcode\n\n        ORG     start\nstart   MOV.I   $0,     $1\n        END\n`
      };
      this._loadSlotIntoEditor(this.activeSlot);
      this._switchStudioTab('code');
      if (window.innerWidth < 860) this._switchMobileTab('code');
    });

    // Inspector address jump
    this.el.inspectAddrInput.addEventListener('change', () => {
      const val = parseInt(this.el.inspectAddrInput.value, 10);
      if (!Number.isNaN(val)) {
        this._selectCell(((val % this.config.coresize) + this.config.coresize) % this.config.coresize);
      }
    });

    // Export JSON & Import JSON / .red
    this.el.btnExportJson.addEventListener('click', () => this._exportJsonBackup());
    this.el.btnImportFile.addEventListener('click', () => this.el.fileImportInput.click());
    this.el.fileImportInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) this._importFile(file);
      e.target.value = '';
    });

    // Local King of the Hill
    this.el.btnRunHill.addEventListener('click', () => this._runHill());

    // Series Match Runner
    document.querySelectorAll('[data-rounds]').forEach((btn) => {
      btn.addEventListener('click', () => this._runSeries(Number(btn.dataset.rounds)));
    });

    // Settings
    this._bindSegmentedSetting(this.el.settingWarriors, 'warriorCount', () => {
      this._renderEditorSlots();
      this.resetBattle({ autoRun: false });
    });
    this._bindSegmentedSetting(this.el.settingCoresize, 'coresize', () => {
      this.el.inspectAddrInput.max = String(this.config.coresize - 1);
      this._validateEditor();
      this.resetBattle({ autoRun: false });
      this.visualizer.resize();
    });
    this._bindSegmentedSetting(this.el.settingMaxcycles, 'maxCycles', () => {
      this.resetBattle({ autoRun: false });
    });
  }

  _bindSegmentedSetting(container, key, onChange) {
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-val]');
      if (!btn) return;
      this.config[key] = Number(btn.dataset.val);
      saveConfig(this.config);
      this._renderSettings();
      onChange();
    });
  }

  _renderSettings() {
    const sync = (el, val) => {
      el.querySelectorAll('button').forEach((b) => b.classList.toggle('active', Number(b.dataset.val) === val));
    };
    sync(this.el.settingWarriors, this.config.warriorCount);
    sync(this.el.settingCoresize, this.config.coresize);
    sync(this.el.settingMaxcycles, this.config.maxCycles);
  }

  _switchStudioTab(tab) {
    this.activeStudioTab = tab;
    this.el.desktopTabs.forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    this.el.studioPanes.forEach((p) => p.classList.toggle('active', p.dataset.pane === tab));
    if (tab === 'inspect') this._renderInspectorDump();
    if (tab === 'learn') this._renderChallenges();
  }

  _switchMobileTab(tab) {
    this.activeMobileTab = tab;
    this.el.mobileTabs.forEach((b) => b.classList.toggle('active', b.dataset.mtab === tab));
    if (tab === 'arena') {
      this.el.arenaPane.classList.add('active');
      this.el.studioShell.classList.remove('mobile-open');
      requestAnimationFrame(() => this.visualizer && this.visualizer.resize());
    } else {
      this.el.arenaPane.classList.remove('active');
      this.el.studioShell.classList.add('mobile-open');
      this._switchStudioTab(tab);
    }
  }

  /* Syntax Highlighter for Redcode */
  _highlightRedcode(src) {
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return src.split('\n').map((line) => {
      const cIdx = line.indexOf(';');
      const code = cIdx !== -1 ? line.slice(0, cIdx) : line;
      const comment = cIdx !== -1 ? `<span class="tok-comment">${esc(line.slice(cIdx))}</span>` : '';

      const highlighted = esc(code).replace(
        /(\b[A-Za-z_][A-Za-z0-9_]*\b(?:\.[A-Za-z]+)?)|([#$*@{}]|&lt;|&gt;)|(\b\d+\b)/g,
        (match, word, mode, num) => {
          if (word) {
            const [base, mod] = word.split('.');
            const up = base.toUpperCase();
            if (OPCODE_MAP[up] !== undefined) {
              return `<span class="tok-op">${base}</span>${mod ? `<span class="tok-mod">.${mod}</span>` : ''}`;
            }
            if (PSEUDO_SET.has(up)) {
              return `<span class="tok-pseudo">${word}</span>`;
            }
            return `<span class="tok-label">${word}</span>`;
          }
          if (mode) return `<span class="tok-mode">${mode}</span>`;
          if (num) return `<span class="tok-num">${num}</span>`;
          return match;
        }
      );
      return highlighted + comment;
    }).join('\n') + '\n';
  }

  _updateHighlight() {
    this.el.codeHighlight.innerHTML = this._highlightRedcode(this.el.codeInput.value);
  }

  _insertAtCursor(text, { beforeEnd = false } = {}) {
    const ta = this.el.codeInput;
    let start = ta.selectionStart;
    let end = ta.selectionEnd;

    if (beforeEnd) {
      const mEnd = ta.value.match(/^\s*END\b/im);
      if (mEnd && start >= mEnd.index) {
        start = end = mEnd.index;
      }
    }

    ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
    ta.selectionStart = ta.selectionEnd = start + text.length;
    ta.focus();
    this._pushUndo(this.activeSlot, ta.value);
    this.draftCodes[this.activeSlot].code = ta.value;
    this._updateHighlight();
    this._updateGutter();
    this._validateEditor();
  }

  _pushUndo(slot, code) {
    if (!this.undoStacks[slot]) {
      this.undoStacks[slot] = { stack: [code], idx: 0 };
      return;
    }
    const u = this.undoStacks[slot];
    if (u.stack[u.idx] === code) return;
    u.stack = u.stack.slice(0, u.idx + 1);
    u.stack.push(code);
    if (u.stack.length > 60) u.stack.shift();
    u.idx = u.stack.length - 1;
  }

  _applyUndoRedo(delta) {
    const u = this.undoStacks[this.activeSlot];
    if (!u) return;
    const nextIdx = u.idx + delta;
    if (nextIdx < 0 || nextIdx >= u.stack.length) return;
    u.idx = nextIdx;
    const code = u.stack[u.idx];
    this.el.codeInput.value = code;
    this.draftCodes[this.activeSlot].code = code;
    this._updateHighlight();
    this._updateGutter();
    this._validateEditor();
    this._updateOpcodeHint();
  }

  _updateGutter() {
    const lines = this.el.codeInput.value.split('\n').length;
    let activeLineNo = -1;
    if (this.engine && this.assembledSlots[this.activeSlot] && this.currentPlacements[this.activeSlot]) {
      const st = this.engine.getState();
      const w = st.warriors[this.activeSlot];
      const p = this.currentPlacements[this.activeSlot];
      const asm = this.assembledSlots[this.activeSlot];
      if (w && w.alive && w.pc !== 0xFFFFFFFF) {
        const rel = (w.pc - p.startAddr + this.config.coresize) % this.config.coresize;
        if (rel >= 0 && rel < asm.instructions.length) {
          activeLineNo = asm.instructions[rel].lineNo;
        }
      }
    }
    let html = '';
    for (let i = 1; i <= lines; i++) {
      html += `<span class="g-line${i === activeLineNo ? ' pc-active' : ''}">${i}</span>`;
    }
    this.el.codeGutter.innerHTML = html;
  }

  _renderEditorSlots() {
    const n = this.config.warriorCount;
    if (this.activeSlot >= n) this.activeSlot = 0;
    this.el.editorSlotPills.innerHTML = '';
    for (let i = 0; i < n; i++) {
      const pal = WARRIOR_PALETTE[i];
      const btn = document.createElement('button');
      btn.className = `slot-pill ${i === this.activeSlot ? 'active' : ''}`;
      btn.innerHTML = `<span class="w-swatch" style="background:${pal.hex}"></span>P${i + 1}`;
      btn.addEventListener('click', () => this._loadSlotIntoEditor(i));
      this.el.editorSlotPills.appendChild(btn);
    }
  }

  _loadSlotIntoEditor(slotIdx) {
    this.activeSlot = slotIdx;
    const d = this.draftCodes[slotIdx];
    this.el.editorName.value = d.name;
    this.el.codeInput.value = d.code;
    this._pushUndo(slotIdx, d.code);
    this._updateHighlight();
    this._updateGutter();
    this._validateEditor();
    this._updateOpcodeHint();
    this._renderEditorSlots();
  }

  _updateOpcodeHint() {
    const ta = this.el.codeInput;
    const pos = ta.selectionStart || 0;
    const src = ta.value;
    const lineStart = src.lastIndexOf('\n', pos - 1) + 1;
    let lineEnd = src.indexOf('\n', pos);
    if (lineEnd === -1) lineEnd = src.length;
    const line = src.slice(lineStart, lineEnd).split(';')[0].trim();

    if (line) {
      const words = line.split(/\s+/);
      for (const w of words) {
        const base = w.replace(/:$/, '').split('.')[0].toUpperCase();
        if (OPCODE_HINT_MAP[base]) {
          this.el.opcodeHint.textContent = OPCODE_HINT_MAP[base];
          this.el.opcodeHint.classList.add('active');
          return;
        }
      }
    }
    this.el.opcodeHint.textContent = 'Tip: Place cursor on any instruction for a live ICWS \'94 hint.';
    this.el.opcodeHint.classList.remove('active');
  }

  _loadSharedFromHash() {
    try {
      const hash = window.location.hash || '';
      if (!hash.startsWith('#w=')) return;
      const b64 = hash.slice(3).replace(/-/g, '+').replace(/_/g, '/');
      const json = decodeURIComponent(escape(atob(b64)));
      const data = JSON.parse(json);
      if (data && typeof data.code === 'string') {
        this.draftCodes[0] = {
          id: 'shared-' + Date.now(),
          name: (data.name || 'Shared Warrior').slice(0, 40),
          code: data.code
        };
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch {
      // ignore malformed hash
    }
  }

  async _shareCurrentWarrior() {
    const d = this.draftCodes[this.activeSlot];
    const payload = JSON.stringify({ name: d.name || 'Untitled', code: d.code });
    const b64 = btoa(unescape(encodeURIComponent(payload)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const url = `${window.location.origin}${window.location.pathname}#w=${b64}`;

    if (navigator.share) {
      try {
        await navigator.share({ title: `MARS Warrior: ${d.name}`, text: `Battle my Redcode warrior "${d.name}" in MARS!`, url });
        return;
      } catch {
        // fallback to clipboard if cancelled/unsupported
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      const prev = this.el.btnShareWarrior.innerHTML;
      this.el.btnShareWarrior.innerHTML = '<i class="ph-light ph-check"></i>';
      this.el.btnShareWarrior.classList.add('flash-ok');
      setTimeout(() => {
        this.el.btnShareWarrior.innerHTML = prev;
        this.el.btnShareWarrior.classList.remove('flash-ok');
      }, 1200);
    } catch {
      window.prompt('Copy shareable warrior link:', url);
    }
  }

  _switchLearnSub(sub) {
    this.activeLearnSub = sub;
    this.el.learnSubtabs.querySelectorAll('[data-lsub]').forEach((b) => {
      b.classList.toggle('active', b.dataset.lsub === sub);
    });
    this.el.learnChallenges.classList.toggle('hidden', sub !== 'challenges');
    this.el.learnGuide.classList.toggle('hidden', sub !== 'guide');
    this.el.learnRef.classList.toggle('hidden', sub !== 'ref');
  }

  _renderChallenges() {
    const cleared = loadClearedChallenges();
    const clearedCount = CHALLENGES.filter((c) => cleared[c.id]).length;
    const p1Name = this.draftCodes[0]?.name || 'P1';

    let html = `
      <div class="challenge-progress">
        <span>Gauntlet · Testing <strong style="color:${WARRIOR_PALETTE[0].hex}">${p1Name}</strong> (P1)</span>
        <span class="mono">${clearedCount} / ${CHALLENGES.length}</span>
      </div>`;

    for (const ch of CHALLENGES) {
      const done = cleared[ch.id];
      const last = this.challengeLastResult[ch.id];
      let statusHtml = '';
      if (last) {
        statusHtml = `<div class="challenge-status ${last.passed ? 'pass' : 'fail'}">
          ${last.passed ? '✓ CLEARED' : '✗ TRY AGAIN'} · ${last.wins}W / ${last.losses}L / ${last.ties}D (${last.pct.toFixed(0)}% in ${last.ms}ms)
        </div>`;
      } else if (done) {
        statusHtml = `<div class="challenge-status pass">✓ Cleared (${done.pct.toFixed(0)}% win rate)</div>`;
      }

      html += `
        <div class="challenge-card ${done ? 'cleared' : ''}">
          <div class="wc-head">
            <span class="wc-title">${ch.title}</span>
            <span class="wc-tag">${ch.rank} · ≥${ch.targetWinPct}%</span>
          </div>
          <p class="wc-desc">${ch.hint}</p>
          ${statusHtml}
          <div class="wc-actions">
            <button class="pill-btn accent" data-test-ch="${ch.id}">Test P1 (${ch.rounds}r)</button>
            <button class="pill-btn" data-spar-ch="${ch.id}">Spar Live</button>
          </div>
        </div>`;
    }

    this.el.learnChallenges.innerHTML = html;

    this.el.learnChallenges.querySelectorAll('[data-test-ch]').forEach((btn) => {
      btn.addEventListener('click', () => this._runChallenge(btn.dataset.testCh));
    });
    this.el.learnChallenges.querySelectorAll('[data-spar-ch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ch = CHALLENGES.find((c) => c.id === btn.dataset.sparCh);
        if (!ch) return;
        const opp = this._getWarriorById(ch.opponentId);
        this.config.warriorCount = 2;
        this.config.slots[1] = opp.id;
        saveConfig(this.config);
        this.draftCodes[1] = { id: opp.id, name: opp.name, code: opp.code };
        this._renderSettings();
        this._renderEditorSlots();
        this.resetBattle({ autoRun: true });
        if (window.innerWidth < 860) this._switchMobileTab('arena');
      });
    });
  }

  _runChallenge(chId) {
    const ch = CHALLENGES.find((c) => c.id === chId);
    if (!ch) return;

    const p1Res = assemble(this.draftCodes[0].code, {
      coresize: this.config.coresize,
      maxCycles: this.config.maxCycles,
      maxProcesses: this.config.maxProcesses,
      warriors: 2
    });
    if (!p1Res.ok) {
      this._loadSlotIntoEditor(0);
      this._switchStudioTab('code');
      if (window.innerWidth < 860) this._switchMobileTab('code');
      return;
    }

    const opp = this._getWarriorById(ch.opponentId);
    const oppRes = assemble(opp.code, {
      coresize: this.config.coresize,
      maxCycles: this.config.maxCycles,
      maxProcesses: this.config.maxProcesses,
      warriors: 2
    });

    this.setRunning(false);
    let wins = 0, losses = 0, ties = 0;
    const t0 = performance.now();

    this.engine.resetPSpace();
    for (let r = 0; r < ch.rounds; r++) {
      this.engine.init({
        coresize: this.config.coresize,
        maxCycles: this.config.maxCycles,
        maxProcesses: this.config.maxProcesses,
        pspaceSize: Math.max(1, Math.floor(this.config.coresize / 16)),
        startTurn: r % 2
      });
      this.engine.loadWarriors([p1Res, oppRes], { minDistance: 100 });
      this.engine.step(this.config.maxCycles);
      const st = this.engine.getState();
      if (st.winner === 0) wins++;
      else if (st.winner === 1) losses++;
      else ties++;
    }

    const ms = (performance.now() - t0).toFixed(1);
    const pct = (wins / ch.rounds) * 100;
    const passed = pct >= ch.targetWinPct;
    this.challengeLastResult[ch.id] = { wins, losses, ties, pct, passed, ms };
    if (passed) saveClearedChallenge(ch.id, { pct, wins, rounds: ch.rounds });

    this._renderChallenges();
    this.visualizer.render();
  }

  _renderGuide() {
    let html = '';
    for (const lesson of TUTORIAL_LESSONS) {
      const bodyHtml = lesson.points
        ? `<ul class="guide-points">${lesson.points.map((p) => `<li>${p}</li>`).join('')}</ul>`
        : `<p class="wc-desc">${lesson.body}</p>`;
      const codeBlock = lesson.code
        ? `<pre class="lesson-code mono">${this._highlightRedcode(lesson.code)}</pre>
           <div class="wc-actions">
             <button class="pill-btn" data-guide-load="${lesson.id}">Load in Editor</button>
             <button class="pill-btn accent" data-guide-try="${lesson.id}">Try Live</button>
           </div>`
        : '';
      html += `
        <div class="warrior-card">
          <div class="wc-head">
            <span class="wc-title">${lesson.title}</span>
            <span class="wc-tag">Step ${lesson.step}</span>
          </div>
          ${bodyHtml}
          ${codeBlock}
        </div>`;
    }

    html += `
      <div class="warrior-card">
        <div class="wc-head">
          <span class="wc-title">Classic Reading &amp; Archives</span>
          <span class="wc-tag">Links</span>
        </div>
        <div class="ext-links">
          ${EXTERNAL_REFERENCES.map((r) => `
            <a class="ext-link" href="${r.url}" target="_blank" rel="noopener noreferrer">
              <span class="ext-link-title">${r.title}</span>
              <span class="ext-link-desc">${r.desc}</span>
            </a>`).join('')}
        </div>
      </div>`;

    this.el.learnGuide.innerHTML = html;

    const loadLesson = (id, runLive) => {
      const l = TUTORIAL_LESSONS.find((x) => x.id === id);
      if (!l || !l.code) return;
      this.draftCodes[this.activeSlot] = {
        id: 'lesson-' + l.id,
        name: l.title.split(': ').pop(),
        code: l.code
      };
      this._loadSlotIntoEditor(this.activeSlot);
      if (runLive) {
        this.resetBattle({ autoRun: true });
        if (window.innerWidth < 860) this._switchMobileTab('arena');
      } else {
        this._switchStudioTab('code');
        if (window.innerWidth < 860) this._switchMobileTab('code');
      }
    };

    this.el.learnGuide.querySelectorAll('[data-guide-load]').forEach((b) => {
      b.addEventListener('click', () => loadLesson(b.dataset.guideLoad, false));
    });
    this.el.learnGuide.querySelectorAll('[data-guide-try]').forEach((b) => {
      b.addEventListener('click', () => loadLesson(b.dataset.guideTry, true));
    });
  }

  _renderRef(query) {
    const q = (query || '').trim().toLowerCase();
    const match = (...fields) => !q || fields.some((f) => f.toLowerCase().includes(q));

    let html = '';

    const snips = SNIPPETS.filter((s) => match(s.name, s.desc, s.code));
    if (snips.length) {
      html += `<div class="ref-group-title">Tap-to-Insert Snippets</div>`;
      for (let i = 0; i < snips.length; i++) {
        const s = snips[i];
        html += `
          <div class="ref-item">
            <div class="ref-item-head">
              <span class="ref-sig">${s.name}</span>
              <button class="wc-btn" data-ins-snip="${SNIPPETS.indexOf(s)}">+ Insert</button>
            </div>
            <p class="ref-desc">${s.desc}</p>
            <pre class="lesson-code mono">${this._highlightRedcode(s.code)}</pre>
          </div>`;
      }
    }

    const ops = OPCODE_DOCS.filter((o) => match(o.op, o.sig, o.short, o.example));
    if (ops.length) {
      html += `<div class="ref-group-title">Opcodes (ICWS '94)</div>`;
      for (const o of ops) {
        html += `
          <div class="ref-item">
            <div class="ref-item-head">
              <span class="ref-sig mono"><span class="tok-op">${o.op}</span> <span class="muted">${o.sig.slice(o.op.length)}</span></span>
              <button class="wc-btn" data-ins-op="${o.op}">+ Insert</button>
            </div>
            <p class="ref-desc">${o.short}</p>
          </div>`;
      }
    }

    const modes = MODE_DOCS.filter((m) => match(m.sym, m.name, m.desc));
    if (modes.length) {
      html += `<div class="ref-group-title">Addressing Modes</div>`;
      for (const m of modes) {
        html += `
          <div class="ref-item">
            <div class="ref-item-head">
              <span class="ref-sig mono"><span class="tok-mode">${m.sym === '<' ? '&lt;' : m.sym === '>' ? '&gt;' : m.sym}</span> ${m.name}</span>
            </div>
            <p class="ref-desc">${m.desc}</p>
          </div>`;
      }
    }

    const mods = MODIFIER_DOCS.filter((m) => match(m.sym, m.desc));
    if (mods.length) {
      html += `<div class="ref-group-title">Modifiers</div>`;
      for (const m of mods) {
        html += `
          <div class="ref-item">
            <div class="ref-item-head">
              <span class="ref-sig mono"><span class="tok-mod">${m.sym}</span></span>
            </div>
            <p class="ref-desc">${m.desc}</p>
          </div>`;
      }
    }

    if (!html) {
      html = `<p class="muted" style="text-align:center;padding:24px 0">No matching opcodes or snippets.</p>`;
    }

    this.el.refContent.innerHTML = html;

    const insertSnippet = (text) => {
      this._switchStudioTab('code');
      if (window.innerWidth < 860) this._switchMobileTab('code');
      requestAnimationFrame(() => this._insertAtCursor(text + '\n', { beforeEnd: true }));
    };

    this.el.refContent.querySelectorAll('[data-ins-snip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = SNIPPETS[Number(btn.dataset.insSnip)];
        if (s) insertSnippet(s.code);
      });
    });
    this.el.refContent.querySelectorAll('[data-ins-op]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const o = OPCODE_DOCS.find((x) => x.op === btn.dataset.insOp);
        if (o) insertSnippet('        ' + o.snippet);
      });
    });
  }

  _validateEditor() {
    const res = assemble(this.el.codeInput.value, {
      coresize: this.config.coresize,
      maxCycles: this.config.maxCycles,
      maxProcesses: this.config.maxProcesses,
      warriors: this.config.warriorCount
    });
    if (res.ok) {
      this.el.editorStatus.className = 'status-pill ok mono';
      this.el.editorStatus.textContent = `✓ ${res.instructions.length} ins · ORG ${res.org}`;
      return true;
    } else {
      this.el.editorStatus.className = 'status-pill err mono';
      this.el.editorStatus.textContent = res.error;
      this.el.editorStatus.title = res.error;
      return false;
    }
  }

  _saveCurrentWarrior() {
    const d = this.draftCodes[this.activeSlot];
    const name = (this.el.editorName.value || 'Untitled').trim();
    const code = this.el.codeInput.value;
    const custom = loadCustomWarriors();
    const existingIdx = custom.findIndex((w) => w.id === d.id);
    const id = existingIdx >= 0 ? d.id : 'custom-' + Date.now();
    const entry = {
      id,
      name,
      author: 'You',
      archetype: 'Custom',
      description: 'Custom Redcode warrior saved locally.',
      code
    };
    if (existingIdx >= 0) custom[existingIdx] = entry;
    else custom.unshift(entry);

    saveCustomWarriors(custom);
    d.id = id;
    d.name = name;
    this.config.slots[this.activeSlot] = id;
    saveConfig(this.config);
    this.warriors = getAllWarriors();
    this._renderLibrary();

    const prev = this.el.btnSaveWarrior.innerHTML;
    this.el.btnSaveWarrior.innerHTML = '<i class="ph-light ph-check"></i>';
    this.el.btnSaveWarrior.classList.add('flash-ok');
    setTimeout(() => {
      this.el.btnSaveWarrior.innerHTML = prev;
      this.el.btnSaveWarrior.classList.remove('flash-ok');
    }, 1000);
  }

  _renderLibrary() {
    const list = this.warriors.filter((w) => {
      if (this.libraryFilter === 'all') return true;
      if (this.libraryFilter === 'custom') return w.custom;
      return w.archetype === this.libraryFilter;
    });

    this.el.warriorList.innerHTML = '';
    if (list.length === 0) {
      this.el.warriorList.innerHTML = `<p class="muted" style="text-align:center;padding:24px 0">No warriors in this category yet.</p>`;
      return;
    }

    for (const w of list) {
      const card = document.createElement('div');
      card.className = 'warrior-card';

      let loadButtons = '';
      for (let s = 0; s < this.config.warriorCount; s++) {
        const pal = WARRIOR_PALETTE[s];
        loadButtons += `<button class="wc-btn" data-load="${s}"><span class="w-swatch" style="background:${pal.hex}"></span>P${s + 1}</button>`;
      }
      if (w.custom) {
        loadButtons += `<button class="wc-btn danger" data-del="1">Delete</button>`;
      }

      card.innerHTML = `
        <div class="wc-head">
          <span class="wc-title">${w.name}</span>
          <span class="wc-tag">${w.archetype}</span>
        </div>
        <p class="wc-desc">${w.description}</p>
        <div class="wc-actions">${loadButtons}</div>
      `;

      card.querySelectorAll('[data-load]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const slot = Number(btn.dataset.load);
          this.config.slots[slot] = w.id;
          saveConfig(this.config);
          this.draftCodes[slot] = { id: w.id, name: w.name, code: w.code };
          this._loadSlotIntoEditor(slot);
          this.resetBattle({ autoRun: true });
          if (window.innerWidth < 860) this._switchMobileTab('arena');
        });
      });

      const delBtn = card.querySelector('[data-del]');
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          const custom = loadCustomWarriors().filter((c) => c.id !== w.id);
          saveCustomWarriors(custom);
          this.warriors = getAllWarriors();
          this._renderLibrary();
        });
      }

      this.el.warriorList.appendChild(card);
    }
  }

  /* Battle Lifecycle */
  _assembleActiveSlots() {
    const results = [];
    for (let i = 0; i < this.config.warriorCount; i++) {
      const d = this.draftCodes[i];
      const res = assemble(d.code, {
        coresize: this.config.coresize,
        maxCycles: this.config.maxCycles,
        maxProcesses: this.config.maxProcesses,
        warriors: this.config.warriorCount
      });
      if (!res.ok) {
        this._loadSlotIntoEditor(i);
        this._switchStudioTab('code');
        if (window.innerWidth < 860) this._switchMobileTab('code');
        return null;
      }
      results.push({ ...res, displayName: d.name || res.meta.name });
    }
    return results;
  }

  resetBattle({ autoRun = false, keepSeed = false } = {}) {
    const assembled = this._assembleActiveSlots();
    if (!assembled) return;
    this.assembledSlots = assembled;

    if (!keepSeed && !this.seedLocked) {
      this.currentSeed = ((Date.now() ^ Math.floor(Math.random() * 0xFFFFFFFF)) >>> 0) & 0xFFFF;
      this.currentStartTurn = Math.floor(Math.random() * assembled.length);
    }
    this.el.seedLabel.textContent = this.currentSeed.toString(16).toUpperCase().padStart(4, '0');
    this.maxReachedCycle = 0;
    this.lastTotalProcs = assembled.length;

    this.engine.resetPSpace();
    this.engine.init({
      coresize: this.config.coresize,
      maxCycles: this.config.maxCycles,
      maxProcesses: this.config.maxProcesses,
      pspaceSize: Math.max(1, Math.floor(this.config.coresize / 16)),
      startTurn: this.currentStartTurn
    });
    const placements = this.engine.loadWarriors(assembled, { minDistance: 100, seed: this.currentSeed });
    this.currentPlacements = placements;
    this.selectedAddr = placements[0] ? placements[0].startPc : 0;
    this.visualizer.selectedAddr = this.selectedAddr;

    this.el.resultBanner.classList.add('hidden');
    this.cycleAccumulator = 0;
    this.setRunning(autoRun);
    this._syncTimeline(0);
    this._updateTelemetry();
    this._updateGutter();
    this._selectCell(this.selectedAddr);
    this.visualizer.render();
  }

  _syncTimeline(cycle) {
    if (cycle > this.maxReachedCycle) this.maxReachedCycle = cycle;
    this.el.timelineSlider.max = String(Math.max(1, this.maxReachedCycle));
    this.el.timelineSlider.value = String(cycle);
  }

  seekToCycle(targetCycle) {
    if (!this.engine || !this.assembledSlots.length) return;
    this.setRunning(false);
    const clamped = Math.max(0, Math.min(targetCycle, this.config.maxCycles));
    this.engine.resetPSpace();
    this.engine.init({
      coresize: this.config.coresize,
      maxCycles: this.config.maxCycles,
      maxProcesses: this.config.maxProcesses,
      pspaceSize: Math.max(1, Math.floor(this.config.coresize / 16)),
      startTurn: this.currentStartTurn
    });
    this.currentPlacements = this.engine.loadWarriors(this.assembledSlots, {
      minDistance: 100,
      seed: this.currentSeed
    });
    if (clamped > 0) this.engine.step(clamped);
    this.el.resultBanner.classList.add('hidden');
    this._syncTimeline(this.engine.getState().cycle);
    this._updateTelemetry();
    this._updateMiniInspector();
    this._updateGutter();
    if (this.activeStudioTab === 'inspect') this._renderInspectorDump();
    this.visualizer.render();
  }

  _toggleBreakpoint(addr) {
    if (this.breakpoints.has(addr)) this.breakpoints.delete(addr);
    else this.breakpoints.add(addr);
    this._updateMiniInspector();
    this.visualizer.render();
  }

  _checkBreakpoints() {
    if (this.breakpoints.size === 0) return -1;
    const st = this.engine.getState();
    for (const w of st.warriors) {
      if (w.alive && this.breakpoints.has(w.pc)) return w.pc;
    }
    return -1;
  }

  _exportJsonBackup() {
    const data = exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mars-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async _importFile(file) {
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text);
        const { importedWarriors } = importAllData(parsed);
        this.config = loadConfig();
        this.warriors = getAllWarriors();
        this._renderLibrary();
        this._renderSettings();
        this._renderChallenges();
        const prev = this.el.btnImportFile.innerHTML;
        this.el.btnImportFile.textContent = `Imported (${importedWarriors}) ✓`;
        setTimeout(() => { this.el.btnImportFile.innerHTML = prev; }, 1600);
      } else {
        // Import .red / .txt Redcode warrior directly into P1
        const nameMatch = text.match(/;\s*name\s+(.+)/i);
        const name = (nameMatch ? nameMatch[1].trim() : file.name.replace(/\.[^.]+$/, '')).slice(0, 40);
        const custom = loadCustomWarriors();
        const id = 'custom-' + Date.now();
        custom.unshift({
          id,
          name,
          author: 'Imported',
          archetype: 'Custom',
          description: `Imported from ${file.name}`,
          code: text
        });
        saveCustomWarriors(custom);
        this.warriors = getAllWarriors();
        this.draftCodes[0] = { id, name, code: text };
        this._loadSlotIntoEditor(0);
        this._renderLibrary();
        this._switchStudioTab('code');
        if (window.innerWidth < 860) this._switchMobileTab('code');
      }
    } catch (err) {
      window.alert(`Import failed: ${err.message}`);
    }
  }

  _runHill() {
    const p1Res = assemble(this.draftCodes[0].code, {
      coresize: this.config.coresize,
      maxCycles: this.config.maxCycles,
      maxProcesses: this.config.maxProcesses,
      warriors: 2
    });
    if (!p1Res.ok) {
      this._loadSlotIntoEditor(0);
      this._switchStudioTab('code');
      if (window.innerWidth < 860) this._switchMobileTab('code');
      return;
    }

    this.setRunning(false);
    const roundsPerOpp = 20;
    const t0 = performance.now();

    const pool = [
      { id: '__p1__', name: this.draftCodes[0].name || 'P1', isP1: true, asm: p1Res },
      ...BUILTIN_WARRIORS.map((w) => ({
        id: w.id,
        name: w.name,
        isP1: false,
        asm: assemble(w.code, {
          coresize: this.config.coresize,
          maxCycles: this.config.maxCycles,
          maxProcesses: this.config.maxProcesses,
          warriors: 2
        })
      })).filter((x) => x.asm.ok)
    ];

    const stats = pool.map((p) => ({ ...p, wins: 0, ties: 0, losses: 0, games: 0 }));

    // Full round-robin across the Hill (Core War 3*W + T scoring)
    for (let i = 0; i < stats.length; i++) {
      for (let j = i + 1; j < stats.length; j++) {
        this.engine.resetPSpace();
        for (let r = 0; r < roundsPerOpp; r++) {
          this.engine.init({
            coresize: this.config.coresize,
            maxCycles: this.config.maxCycles,
            maxProcesses: this.config.maxProcesses,
            pspaceSize: Math.max(1, Math.floor(this.config.coresize / 16)),
            startTurn: r % 2
          });
          this.engine.loadWarriors([stats[i].asm, stats[j].asm], { minDistance: 100 });
          this.engine.step(this.config.maxCycles);
          const st = this.engine.getState();
          stats[i].games++;
          stats[j].games++;
          if (st.winner === 0) { stats[i].wins++; stats[j].losses++; }
          else if (st.winner === 1) { stats[j].wins++; stats[i].losses++; }
          else { stats[i].ties++; stats[j].ties++; }
        }
      }
    }

    for (const s of stats) {
      s.score = s.games > 0 ? ((3 * s.wins + s.ties) / s.games) * 100 : 0;
    }
    stats.sort((a, b) => b.score - a.score);

    const dt = (performance.now() - t0).toFixed(1);
    const totalMatches = (stats.length * (stats.length - 1) / 2) * roundsPerOpp;
    this.el.hillTiming.textContent = `${totalMatches}r in ${dt}ms`;

    const p1Rank = stats.findIndex((s) => s.isP1) + 1;
    const p1Stat = stats.find((s) => s.isP1);
    const hist = loadHillHistory();
    hist.unshift({ name: p1Stat.name, rank: p1Rank, score: Number(p1Stat.score.toFixed(1)), at: Date.now() });
    saveHillHistory(hist);

    this.el.hillResults.innerHTML = stats.map((s, idx) => `
      <div class="hill-row ${s.isP1 ? 'is-p1' : ''}">
        <span style="display:flex;align-items:center;gap:6px">
          <span class="hill-rank mono">#${idx + 1}</span>
          <strong>${s.name}</strong>
        </span>
        <span class="mono">${s.score.toFixed(1)} <span class="muted">(${s.wins}W/${s.ties}D)</span></span>
      </div>`).join('');
    this.el.hillResults.classList.remove('hidden');
  }

  setRunning(val) {
    this.running = val;
    this.el.iconPlay.classList.toggle('hidden', val);
    this.el.iconPause.classList.toggle('hidden', !val);
    this.el.labelPlay.textContent = val ? 'Pause' : 'Run';
    this.el.statusDot.classList.toggle('running', val);
  }

  toggleRun() {
    const st = this.engine.getState();
    if (st.finished) {
      this.resetBattle({ autoRun: true });
      return;
    }
    this.setRunning(!this.running);
  }

  stepCycles(n) {
    this.setRunning(false);
    const done = this.engine.step(n);
    this.engine.decayHeat(6);
    this.visualizer.render();
    this._syncTimeline(this.engine.getState().cycle);
    this._updateTelemetry();
    this._updateMiniInspector();
    this._updateGutter();
    if (this.activeStudioTab === 'inspect') this._renderInspectorDump();
    if (done) this._showResult();
  }

  _showResult() {
    this.setRunning(false);
    const st = this.engine.getState();
    playRoundEnd(st.winner >= 0);
    if (st.winner >= 0) {
      const pal = WARRIOR_PALETTE[st.winner];
      const name = this.assembledSlots[st.winner]?.displayName || `P${st.winner + 1}`;
      this.el.resultBadge.style.background = pal.hex;
      this.el.resultText.textContent = `${name} wins · ${st.cycle.toLocaleString()} cycles`;
    } else {
      this.el.resultBadge.style.background = '#7C8496';
      this.el.resultText.textContent = `Draw · ${st.cycle.toLocaleString()} cycles`;
    }
    this.el.resultBanner.classList.remove('hidden');
  }

  _updateTelemetry() {
    const st = this.engine.getState();
    this.el.cycleNum.textContent = st.cycle.toLocaleString();
    this.el.cycleMax.textContent = st.maxCycles.toLocaleString();

    if (this.el.warriorStrip.children.length !== st.warriors.length) {
      this.el.warriorStrip.innerHTML = '';
      for (let i = 0; i < st.warriors.length; i++) {
        const pal = WARRIOR_PALETTE[i];
        const pill = document.createElement('div');
        pill.className = 'w-pill';
        pill.innerHTML = `
          <div class="w-pill-left">
            <span class="w-swatch" style="background:${pal.hex}"></span>
            <span class="w-name"></span>
          </div>
          <span class="w-procs" title="Active processes in this warrior's FIFO queue (max 8000 per warrior)"></span>
        `;
        pill.addEventListener('click', () => {
          this._loadSlotIntoEditor(i);
          this._switchStudioTab('code');
          if (window.innerWidth < 860) this._switchMobileTab('code');
        });
        this.el.warriorStrip.appendChild(pill);
      }
    }

    for (let i = 0; i < st.warriors.length; i++) {
      const w = st.warriors[i];
      const pill = this.el.warriorStrip.children[i];
      pill.classList.toggle('dead', !w.alive);
      pill.querySelector('.w-name').textContent = this.assembledSlots[i]?.displayName || `P${i + 1}`;
      pill.querySelector('.w-procs').textContent = w.alive ? `${w.procs}p` : 'DEAD';
    }
  }

  _selectCell(addr) {
    this.selectedAddr = addr;
    this.visualizer.selectedAddr = addr;
    this.el.inspectAddrInput.value = String(addr);
    this._updateMiniInspector();
    if (this.activeStudioTab === 'inspect') this._renderInspectorDump();
    this.visualizer.render();
  }

  _updateMiniInspector() {
    if (!this.engine) return;
    const cell = this.engine.getCell(this.selectedAddr);
    this.el.miniAddr.textContent = `#${String(cell.addr).padStart(4, '0')}`;
    this.el.miniDisasm.textContent = disassembleCell(cell, this.config.coresize);
    if (cell.owner > 0) {
      const pal = WARRIOR_PALETTE[(cell.owner - 1) & 3];
      const name = this.assembledSlots[cell.owner - 1]?.displayName || `P${cell.owner}`;
      this.el.miniOwner.textContent = name;
      this.el.miniOwner.style.color = pal.hex;
      this.el.miniOwner.classList.remove('hidden');
    } else {
      this.el.miniOwner.classList.add('hidden');
    }
    this.el.btnToggleBp.classList.toggle('active', this.breakpoints.has(cell.addr));
  }

  _renderInspectorDump() {
    if (!this.engine) return;
    const st = this.engine.getState();

    // Render PC jump pills
    this.el.pcJumpPills.innerHTML = '';
    for (let i = 0; i < st.warriors.length; i++) {
      const w = st.warriors[i];
      if (!w.alive || w.pc === 0xFFFFFFFF) continue;
      const pal = WARRIOR_PALETTE[i];
      const btn = document.createElement('button');
      btn.className = 'wc-btn mono';
      btn.innerHTML = `<span class="w-swatch" style="background:${pal.hex}"></span>PC ${w.pc}`;
      btn.addEventListener('click', () => this._selectCell(w.pc));
      this.el.pcJumpPills.appendChild(btn);
    }

    const m = this.config.coresize;
    const start = (this.selectedAddr - 10 + m) % m;
    let html = '';
    for (let offset = 0; offset < 25; offset++) {
      const addr = (start + offset) % m;
      const cell = this.engine.getCell(addr);
      const dis = disassembleCell(cell, m);
      const color = cell.owner > 0 ? WARRIOR_PALETTE[(cell.owner - 1) & 3].hex : 'rgba(255,255,255,0.12)';
      const sel = addr === this.selectedAddr ? 'selected' : '';
      const pcMark = cell.pcMask ? '▶' : ' ';
      html += `
        <div class="dump-row ${sel}" data-addr="${addr}">
          <span class="dump-addr">${String(addr).padStart(4, '0')}</span>
          <span class="dump-dot" style="background:${color}"></span>
          <span class="dump-code">${pcMark} ${dis}</span>
        </div>`;
    }
    this.el.coreDump.innerHTML = html;
    this.el.coreDump.querySelectorAll('.dump-row').forEach((row) => {
      row.addEventListener('click', () => this._selectCell(Number(row.dataset.addr)));
    });
  }

  /* High-speed Multi-Round Hill Match Runner */
  _runSeries(rounds) {
    const assembled = this._assembleActiveSlots();
    if (!assembled) return;
    this.setRunning(false);

    const nw = assembled.length;
    const wins = new Array(nw).fill(0);
    let ties = 0;
    const t0 = performance.now();

    this.engine.resetPSpace();
    for (let r = 0; r < rounds; r++) {
      this.engine.init({
        coresize: this.config.coresize,
        maxCycles: this.config.maxCycles,
        maxProcesses: this.config.maxProcesses,
        pspaceSize: Math.max(1, Math.floor(this.config.coresize / 16)),
        startTurn: r % nw
      });
      this.engine.loadWarriors(assembled, { minDistance: 100 });
      this.engine.step(this.config.maxCycles);
      const st = this.engine.getState();
      if (st.winner >= 0) {
        wins[st.winner]++;
        for (let w = 0; w < nw; w++) {
          this.engine.setPSpaceResult(w, w === st.winner ? 1 : 0);
        }
      } else {
        ties++;
        for (let w = 0; w < nw; w++) {
          this.engine.setPSpaceResult(w, st.warriors[w].alive ? nw : 0);
        }
      }
    }

    const dt = (performance.now() - t0).toFixed(1);
    this.el.matchTiming.textContent = `${rounds} rounds in ${dt}ms`;

    let barSegs = '';
    let rowsHtml = '';
    for (let i = 0; i < nw; i++) {
      const pal = WARRIOR_PALETTE[i];
      const pct = ((wins[i] / rounds) * 100).toFixed(1);
      barSegs += `<div style="width:${pct}%;background:${pal.hex}"></div>`;
      rowsHtml += `
        <div class="match-row">
          <span style="display:flex;align-items:center;gap:8px">
            <span class="w-swatch" style="background:${pal.hex}"></span>
            ${assembled[i].displayName}
          </span>
          <span class="mono">${wins[i]}W <span class="muted">(${pct}%)</span></span>
        </div>`;
    }
    const tiePct = ((ties / rounds) * 100).toFixed(1);
    barSegs += `<div style="width:${tiePct}%;background:rgba(255,255,255,0.18)"></div>`;
    rowsHtml += `
      <div class="match-row muted">
        <span>Draws</span>
        <span class="mono">${ties} (${tiePct}%)</span>
      </div>`;

    this.el.matchResults.innerHTML = `<div class="match-bar">${barSegs}</div>${rowsHtml}`;
    this.el.matchResults.classList.remove('hidden');

    // Render final state of last round
    this.assembledSlots = assembled;
    this._updateTelemetry();
    this.visualizer.render();
  }

  /* 60fps Animation Loop */
  _startLoop() {
    const tick = (ts) => {
      if (!this.lastFrameTs) this.lastFrameTs = ts;
      const dtSec = Math.min((ts - this.lastFrameTs) / 1000, 0.05);
      this.lastFrameTs = ts;

      if (this.running && this.engine) {
        const cps = this._speedCyclesPerSec();
        this.cycleAccumulator += cps * dtSec;
        const toRun = Math.floor(this.cycleAccumulator);
        if (toRun > 0) {
          this.cycleAccumulator -= toRun;
          const capped = Math.min(toRun, 2500);
          let done = false;
          let hitBp = -1;

          if (this.breakpoints.size > 0) {
            for (let k = 0; k < capped; k++) {
              done = this.engine.step(1);
              hitBp = this._checkBreakpoints();
              if (done || hitBp >= 0) break;
            }
          } else {
            done = this.engine.step(capped);
          }

          this.engine.decayHeat(12);
          const st = this.engine.getState();
          this._syncTimeline(st.cycle);
          this._updateTelemetry();
          this._updateMiniInspector();

          const totalProcs = st.warriors.reduce((s, w) => s + w.procs, 0);
          const deltaProcs = totalProcs - this.lastTotalProcs;
          this.lastTotalProcs = totalProcs;
          const leadPc = st.warriors[0]?.pc ?? 0;
          playBattlePulse({ pc: leadPc, coresize: this.config.coresize, deltaProcs, writes: capped });

          if (hitBp >= 0) {
            this.setRunning(false);
            playBreakpointHit();
            this._selectCell(hitBp);
            this._updateGutter();
          } else if (done) {
            this._showResult();
          }
        } else {
          this.engine.decayHeat(4);
        }
        this.visualizer.render();
      } else if (this.engine && this.visualizer) {
        // Gentle idle glow decay when paused
        this.engine.decayHeat(3);
        this.visualizer.render();
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}

new MarsApp();
