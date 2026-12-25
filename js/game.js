/* ==========================================================================
   FRUIT CUTTER — Core 2.5D Slicing Engine, Game Modes & Dojo Armory
   ========================================================================== */

(function () {
  'use strict';

  const { FRUITS, BLADES, DOJOS, getWholeSprite, getHalfSprite, buildDojoBackground, pickWeightedFruitId } = window.FruitAssets;
  const Audio = window.FruitAudio;
  const SDK = window.FruitSDK;

  // Prevent browser scroll, right-click menu & accidental zoom (Poki QA requirement)
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('wheel', (e) => {
    if (!e.target.closest('.shop-grid') && !e.target.closest('.wood-panel')) {
      e.preventDefault();
    }
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
  });

  // Geometry helper: closest distance squared from point P to segment AB
  function distToSegmentSq(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq === 0) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
    let t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + t * abx;
    const cy = ay + t * aby;
    return (px - cx) * (px - cx) + (py - cy) * (py - cy);
  }

  class FruitCutterGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.ctx = this.canvas.getContext('2d');

      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.unitScale = 1;

      this.save = {
        stars: 0,
        bestClassic: 0,
        bestArcade: 0,
        bestZen: 0,
        equippedBlade: 'steel',
        unlockedBlades: ['steel'],
        equippedDojo: 'cedar',
        unlockedDojos: ['cedar'],
        muted: false
      };

      this.bgCanvas = null;

      // Game states: 'MENU' | 'MENU_TRANSITION' | 'PLAYING' | 'PAUSED' | 'BOMB_CINEMATIC' | 'GAMEOVER'
      this.state = 'MENU';
      this.mode = 'classic'; // 'classic' | 'arcade' | 'zen'
      this.shopReturnState = 'MENU';
      this.activeShopTab = 'blades';

      // Active entities
      this.fruits = [];
      this.halves = [];
      this.splatters = [];
      this.particles = [];
      this.popups = [];
      this.droppedIndicators = [];

      // Multi-pointer blade tracking (pointerId -> { points: [], isDown: bool, comboCount, comboTimer, comboX, comboY })
      this.pointers = new Map();
      this.trailFadePoints = [];

      // Session stats
      this.score = 0;
      this.roundStars = 0;
      this.maxCombo = 0;
      this.misses = 0;
      this.maxMisses = 3;
      this.timeLeft = 60;
      this.reviveUsed = false;
      this.waveNumber = 0;
      this.waveTimer = 0.6;
      this.arcadeClimaxSpawned = false;

      // Power-ups & juice FX
      this.freezeTimer = 0;
      this.frenzyTimer = 0;
      this.frenzySpawnAccum = 0;
      this.doubleTimer = 0;
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
      this.flashAlpha = 0;
      this.flashColor = '#ffffff';

      // Bomb cinematic rays (Classic mode)
      this.bombCinematic = null;

      // Home menu spinning rings
      this.menuTime = 0;
      this.menuRings = [];
      this.menuTransition = null;
      this.ambientTimer = 0;

      this.cacheDOM();
      this.bindUI();
      this.bindInput();
    }

    cacheDOM() {
      this.dom = {
        hud: document.getElementById('hud'),
        hudScore: document.getElementById('hud-score'),
        hudBest: document.getElementById('hud-best'),
        hudTimerWrap: document.getElementById('hud-timer-wrap'),
        hudTimer: document.getElementById('hud-timer'),
        hudStars: document.getElementById('hud-stars'),
        hudLives: document.getElementById('hud-lives'),
        lifeXs: Array.from(document.querySelectorAll('.life-x')),
        powerupBanners: document.getElementById('powerup-banners'),

        menuTopbar: document.getElementById('menu-topbar'),
        menuFooter: document.getElementById('menu-footer'),
        menuStarsCount: document.getElementById('menu-stars-count'),

        btnMuteHud: document.getElementById('btn-mute-hud'),
        btnMuteMenu: document.getElementById('btn-mute-menu'),
        btnFullscreen: document.getElementById('btn-fullscreen'),
        btnPause: document.getElementById('btn-pause'),
        btnOpenShopTop: document.getElementById('btn-open-shop-top'),

        modalPause: document.getElementById('modal-pause'),
        pauseModeLabel: document.getElementById('pause-mode-label'),
        btnResume: document.getElementById('btn-resume'),
        btnRestartPause: document.getElementById('btn-restart-pause'),
        btnShopPause: document.getElementById('btn-shop-pause'),
        btnQuit: document.getElementById('btn-quit'),

        modalGameover: document.getElementById('modal-gameover'),
        newBestBadge: document.getElementById('new-best-badge'),
        gameoverTitle: document.getElementById('gameover-title'),
        gameoverSubtitle: document.getElementById('gameover-subtitle'),
        goScore: document.getElementById('go-score'),
        goBest: document.getElementById('go-best'),
        goCombo: document.getElementById('go-combo'),
        goStars: document.getElementById('go-stars'),
        reviveOffer: document.getElementById('revive-offer'),
        reviveDesc: document.getElementById('revive-desc'),
        btnRevive: document.getElementById('btn-revive'),
        btnRetry: document.getElementById('btn-retry'),
        btnGoShop: document.getElementById('btn-go-shop'),
        btnGoMenu: document.getElementById('btn-go-menu'),

        modalShop: document.getElementById('modal-shop'),
        shopStarsCount: document.getElementById('shop-stars-count'),
        btnRewardStars: document.getElementById('btn-reward-stars'),
        btnCloseShop: document.getElementById('btn-close-shop'),
        tabBlades: document.getElementById('tab-blades'),
        tabDojos: document.getElementById('tab-dojos'),
        shopGrid: document.getElementById('shop-grid'),

        toast: document.getElementById('toast')
      };
    }

    async boot() {
      await SDK.init((platformMuted) => {
        this.save.muted = platformMuted;
        Audio.setMuted(platformMuted);
        this.updateMuteIcons();
      });

      this.save = SDK.loadSave();
      Audio.setMuted(this.save.muted);
      this.updateMuteIcons();

      this.handleResize();
      window.addEventListener('resize', () => this.handleResize());

      // Pre-warm photorealistic 3D PBR sprites during loading phase for silky 144fps gameplay
      Object.keys(FRUITS).forEach((id) => {
        getWholeSprite(id);
        getHalfSprite(id);
      });
      getWholeSprite('bomb');

      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.state === 'PLAYING') {
          this.pauseGame();
        }
      });

      this.enterMenu();
      SDK.loadingStop();

      this.lastFrameTime = performance.now();
      const loop = (now) => {
        const rawDt = (now - this.lastFrameTime) / 1000;
        this.lastFrameTime = now;
        const dt = Math.min(0.05, Math.max(0.001, rawDt));
        this.update(dt);
        this.render();
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }

    handleResize() {
      this.width = Math.max(320, window.innerWidth);
      this.height = Math.max(240, window.innerHeight);
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.canvas.style.width = this.width + 'px';
      this.canvas.style.height = this.height + 'px';

      const minDim = Math.min(this.width, this.height);
      this.unitScale = Math.max(0.62, Math.min(1.18, minDim / 680));

      this.rebuildBackground();
      this.layoutMenuRings();
    }

    rebuildBackground() {
      this.bgCanvas = buildDojoBackground(this.width, this.height, this.save.equippedDojo);
    }

    getActiveBlade() {
      return BLADES.find((b) => b.id === this.save.equippedBlade) || BLADES[0];
    }

    bindUI() {
      const toggleMute = () => {
        Audio.ensureContext();
        this.save.muted = !this.save.muted;
        Audio.setMuted(this.save.muted);
        this.updateMuteIcons();
        SDK.saveData(this.save);
      };

      this.dom.btnMuteHud.addEventListener('click', toggleMute);
      this.dom.btnMuteMenu.addEventListener('click', toggleMute);

      if (this.dom.btnFullscreen) {
        this.dom.btnFullscreen.addEventListener('click', () => {
          if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen?.().catch(() => {});
          } else {
            document.exitFullscreen?.().catch(() => {});
          }
        });
      }

      // Quick mode buttons at bottom of home screen
      document.querySelectorAll('.quick-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          Audio.ensureContext();
          const m = btn.dataset.mode;
          if (m === 'shop') {
            this.openShop('MENU');
          } else {
            Audio.playGong();
            this.startGame(m);
          }
        });
      });

      this.dom.btnOpenShopTop.addEventListener('click', () => {
        Audio.playUIClick();
        this.openShop('MENU');
      });

      this.dom.btnPause.addEventListener('click', () => {
        Audio.playUIClick();
        if (this.state === 'PLAYING') this.pauseGame();
      });

      this.dom.btnResume.addEventListener('click', () => {
        Audio.playUIClick();
        this.resumeGame();
      });
      this.dom.btnRestartPause.addEventListener('click', () => {
        Audio.playGong();
        this.dom.modalPause.classList.add('hidden');
        this.runMidgameAdThen(() => this.startGame(this.mode));
      });
      this.dom.btnShopPause.addEventListener('click', () => {
        Audio.playUIClick();
        this.dom.modalPause.classList.add('hidden');
        this.openShop('PAUSED');
      });
      this.dom.btnQuit.addEventListener('click', () => {
        Audio.playUIClick();
        this.dom.modalPause.classList.add('hidden');
        this.runMidgameAdThen(() => this.enterMenu());
      });

      // Game Over buttons
      this.dom.btnRetry.addEventListener('click', () => {
        Audio.playGong();
        this.dom.modalGameover.classList.add('hidden');
        this.runMidgameAdThen(() => this.startGame(this.mode));
      });
      this.dom.btnGoShop.addEventListener('click', () => {
        Audio.playUIClick();
        this.dom.modalGameover.classList.add('hidden');
        this.openShop('GAMEOVER');
      });
      this.dom.btnGoMenu.addEventListener('click', () => {
        Audio.playUIClick();
        this.dom.modalGameover.classList.add('hidden');
        this.runMidgameAdThen(() => this.enterMenu());
      });

      // Second Chance Rewarded Ad revive
      this.dom.btnRevive.addEventListener('click', () => {
        if (this.reviveUsed) return;
        SDK.requestRewardedAd({
          onBeforeAd: () => Audio.setAdMuted(true),
          onSimulatedToast: (msg) => this.showToast(msg),
          onRewarded: () => {
            Audio.setAdMuted(false);
            this.revivePlayer();
          },
          onError: () => {
            Audio.setAdMuted(false);
            this.showToast('Ad unavailable right now — try again!');
          }
        });
      });

      // Shop controls
      this.dom.btnCloseShop.addEventListener('click', () => {
        Audio.playUIClick();
        this.closeShop();
      });
      this.dom.tabBlades.addEventListener('click', () => {
        Audio.playUIClick();
        this.activeShopTab = 'blades';
        this.dom.tabBlades.classList.add('active');
        this.dom.tabDojos.classList.remove('active');
        this.renderShopItems();
      });
      this.dom.tabDojos.addEventListener('click', () => {
        Audio.playUIClick();
        this.activeShopTab = 'dojos';
        this.dom.tabDojos.classList.add('active');
        this.dom.tabBlades.classList.remove('active');
        this.renderShopItems();
      });

      this.dom.btnRewardStars.addEventListener('click', () => {
        SDK.requestRewardedAd({
          onBeforeAd: () => Audio.setAdMuted(true),
          onSimulatedToast: (msg) => this.showToast(msg),
          onRewarded: () => {
            Audio.setAdMuted(false);
            this.save.stars += 150;
            SDK.saveData(this.save);
            Audio.playPowerup('double');
            this.syncStarCounters();
            this.renderShopItems();
            this.showToast('⭐ +150 Juice Stars Added!');
          },
          onError: () => {
            Audio.setAdMuted(false);
            this.showToast('Ad not available right now.');
          }
        });
      });

      window.addEventListener('keydown', (e) => {
        if (SDK.adInProgress) return;
        if (e.code === 'Escape' || e.code === 'KeyP') {
          if (this.state === 'PLAYING') this.pauseGame();
          else if (this.state === 'PAUSED') this.resumeGame();
          else if (!this.dom.modalShop.classList.contains('hidden')) this.closeShop();
        } else if (e.code === 'KeyM') {
          toggleMute();
        }
      });
    }

    runMidgameAdThen(nextFn) {
      SDK.requestMidgameAd({
        onBeforeAd: () => Audio.setAdMuted(true),
        onAfterAd: () => {
          Audio.setAdMuted(false);
          nextFn();
        }
      });
    }

    updateMuteIcons() {
      const icon = this.save.muted ? '🔇' : '🔊';
      this.dom.btnMuteHud.textContent = icon;
      this.dom.btnMuteMenu.textContent = icon;
    }

    syncStarCounters() {
      this.dom.hudStars.textContent = this.save.stars;
      this.dom.menuStarsCount.textContent = this.save.stars;
      this.dom.shopStarsCount.textContent = this.save.stars;
    }

    showToast(text) {
      this.dom.toast.textContent = text;
      this.dom.toast.classList.remove('hidden');
      clearTimeout(this._toastTimeout);
      this._toastTimeout = setTimeout(() => {
        this.dom.toast.classList.add('hidden');
      }, 2300);
    }

    /* ========================================================================
       POINTER / MULTI-TOUCH BLADE INPUT
       ======================================================================== */

    bindInput() {
      const getPos = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        return {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top
        };
      };

      this.canvas.addEventListener('pointerdown', (e) => {
        if (SDK.adInProgress) return;
        Audio.ensureContext();
        this.canvas.setPointerCapture?.(e.pointerId);
        const pos = getPos(e);

        this.pointers.set(e.pointerId, {
          isDown: true,
          lastX: pos.x,
          lastY: pos.y,
          points: [{ x: pos.x, y: pos.y, age: 0 }],
          comboCount: 0,
          comboTimer: 0,
          comboX: pos.x,
          comboY: pos.y
        });

        // Allow direct tap on Home Menu rings for accessibility on quick taps
        if (this.state === 'MENU') {
          for (const ring of this.menuRings) {
            if (!ring.sliced) {
              const dx = pos.x - ring.x;
              const dy = pos.y - ring.y;
              if (dx * dx + dy * dy <= (ring.radius * 0.62) ** 2) {
                // Record tap candidate; if they release without swiping, trigger ring
                ring._tapCandidate = e.pointerId;
              }
            }
          }
        }
      });

      this.canvas.addEventListener('pointermove', (e) => {
        const ptr = this.pointers.get(e.pointerId);
        if (!ptr || !ptr.isDown) return;

        const pos = getPos(e);
        const dx = pos.x - ptr.lastX;
        const dy = pos.y - ptr.lastY;
        const dist = Math.hypot(dx, dy);

        if (dist < 2.5) return;

        const prevX = ptr.lastX;
        const prevY = ptr.lastY;
        ptr.lastX = pos.x;
        ptr.lastY = pos.y;
        ptr.points.push({ x: pos.x, y: pos.y, age: 0 });
        if (ptr.points.length > 20) ptr.points.shift();

        const blade = this.getActiveBlade();

        // Emit blade trail particles & katana whoosh on fast swipes
        if (dist > 14 && (this.state === 'PLAYING' || this.state === 'MENU' || this.state === 'MENU_TRANSITION')) {
          Audio.playSwipe(Math.min(1, dist / 60), blade.pitch);
          if (Math.random() < 0.65) {
            this.spawnBladeParticle(pos.x, pos.y, dx, dy, blade);
          }
        }

        if (dist >= 4) {
          const angle = Math.atan2(dy, dx);
          if (this.state === 'PLAYING') {
            this.checkSegmentSlices(prevX, prevY, pos.x, pos.y, angle, dist, ptr);
          } else if (this.state === 'MENU') {
            this.checkMenuRingSlices(prevX, prevY, pos.x, pos.y, angle);
          }
        }
      });

      const endPointer = (e) => {
        const ptr = this.pointers.get(e.pointerId);
        if (ptr) {
          if (this.state === 'MENU') {
            const pos = getPos(e);
            for (const ring of this.menuRings) {
              if (ring._tapCandidate === e.pointerId && !ring.sliced) {
                const dx = pos.x - ring.x;
                const dy = pos.y - ring.y;
                if (dx * dx + dy * dy <= (ring.radius * 0.85) ** 2) {
                  this.triggerMenuRingSlice(ring, -0.35);
                }
              }
              ring._tapCandidate = null;
            }
          }

          if (ptr.comboCount >= 3) {
            this.awardCombo(ptr.comboCount, ptr.comboX, ptr.comboY);
          }
          ptr.comboCount = 0;
          ptr.isDown = false;
          if (ptr.points.length > 1) {
            this.trailFadePoints.push(ptr.points.slice());
          }
          this.pointers.delete(e.pointerId);
        }
      };

      this.canvas.addEventListener('pointerup', endPointer);
      this.canvas.addEventListener('pointercancel', endPointer);
    }

    /* ========================================================================
       HOME MENU — INTERACTIVE SLICEABLE DOJO RINGS
       ======================================================================== */

    layoutMenuRings() {
      const isCompact = this.width < 680;
      const ringR = Math.max(46, Math.min(78, Math.min(this.width, this.height) * (isCompact ? 0.13 : 0.115)));

      const defs = [
        { mode: 'classic', label: 'CLASSIC', sub: '3 Lives', fruitId: 'watermelon', ringColor: '#e5b84b', glowColor: 'rgba(64, 192, 87, 0.25)' },
        { mode: 'arcade',  label: 'ARCADE',  sub: '60s Blitz', fruitId: 'pineapple', ringColor: '#f59f00', glowColor: 'rgba(255, 146, 43, 0.25)' },
        { mode: 'zen',     label: 'ZEN',     sub: '90s Chill', fruitId: 'apple', ringColor: '#f783ac', glowColor: 'rgba(255, 77, 109, 0.25)' },
        { mode: 'shop',    label: 'ARMORY',  sub: 'Blades', fruitId: 'pomegranate', ringColor: '#d0bfff', glowColor: 'rgba(177, 151, 252, 0.28)' }
      ];

      this.menuRings = defs.map((d, idx) => {
        let x, y;
        if (isCompact) {
          const col = idx % 2;
          const row = Math.floor(idx / 2);
          x = this.width * (col === 0 ? 0.29 : 0.71);
          y = this.height * (row === 0 ? 0.47 : 0.73);
        } else {
          const span = Math.min(this.width * 0.78, 860);
          const startX = (this.width - span) / 2;
          x = startX + (span / 3) * idx;
          y = this.height * (idx === 1 || idx === 2 ? 0.57 : 0.63);
        }
        return {
          ...d,
          x,
          y,
          radius: ringR,
          rot: idx * 0.8,
          fruitRot: idx * 1.2,
          sliced: false
        };
      });
    }

    enterMenu() {
      SDK.gameplayStop();
      this.state = 'MENU';
      this.fruits = [];
      this.halves = [];
      this.splatters = [];
      this.particles = [];
      this.popups = [];
      this.droppedIndicators = [];
      this.bombCinematic = null;
      this.freezeTimer = 0;
      this.frenzyTimer = 0;
      this.doubleTimer = 0;

      this.dom.hud.classList.add('hidden');
      this.dom.modalPause.classList.add('hidden');
      this.dom.modalGameover.classList.add('hidden');
      this.dom.modalShop.classList.add('hidden');
      this.dom.menuTopbar.classList.remove('hidden');
      this.dom.menuFooter.classList.remove('hidden');

      this.syncStarCounters();
      this.layoutMenuRings();
    }

    checkMenuRingSlices(ax, ay, bx, by, angle) {
      for (const ring of this.menuRings) {
        if (ring.sliced) continue;
        const hitR = ring.radius * 0.68;
        if (distToSegmentSq(ring.x, ring.y, ax, ay, bx, by) <= hitR * hitR) {
          this.triggerMenuRingSlice(ring, angle);
          break;
        }
      }
    }

    triggerMenuRingSlice(ring, angle) {
      ring.sliced = true;
      const def = FRUITS[ring.fruitId];
      Audio.playSlice(2, this.getActiveBlade().pitch);
      Audio.playGong();

      this.spawnSplatter(ring.x, ring.y, def.juiceColor, ring.radius * 1.15);
      this.spawnJuiceExplosion(ring.x, ring.y, def.juiceColor, 20);
      this.spawnSlicedHalves(ring.fruitId, ring.x, ring.y, 0, -130, angle, (ring.radius * 0.72) / def.radius);

      this.state = 'MENU_TRANSITION';
      this.menuTransition = {
        target: ring.mode,
        timer: 0.42
      };
    }

    /* ========================================================================
       GAME MODES & WAVE SPAWNER
       ======================================================================== */

    getBestForMode(mode) {
      if (mode === 'arcade') return this.save.bestArcade || 0;
      if (mode === 'zen') return this.save.bestZen || 0;
      return this.save.bestClassic || 0;
    }

    setBestForMode(mode, val) {
      if (mode === 'arcade') this.save.bestArcade = val;
      else if (mode === 'zen') this.save.bestZen = val;
      else this.save.bestClassic = val;
    }

    startGame(mode) {
      this.mode = mode;
      this.state = 'PLAYING';
      this.score = 0;
      this.roundStars = 0;
      this.maxCombo = 0;
      this.misses = 0;
      this.reviveUsed = false;
      this.waveNumber = 0;
      this.waveTimer = 0.45;
      this.arcadeClimaxSpawned = false;

      this.freezeTimer = 0;
      this.frenzyTimer = 0;
      this.frenzySpawnAccum = 0;
      this.doubleTimer = 0;
      this.shakeTimer = 0;
      this.flashAlpha = 0;
      this.bombCinematic = null;

      this.fruits = [];
      this.halves = [];
      this.splatters = [];
      this.particles = [];
      this.popups = [];
      this.droppedIndicators = [];

      this.timeLeft = mode === 'arcade' ? 60 : mode === 'zen' ? 90 : 0;

      // Update HUD visibility
      this.dom.menuTopbar.classList.add('hidden');
      this.dom.menuFooter.classList.add('hidden');
      this.dom.modalPause.classList.add('hidden');
      this.dom.modalGameover.classList.add('hidden');
      this.dom.hud.classList.remove('hidden');

      if (mode === 'classic') {
        this.dom.hudLives.classList.remove('hidden');
        this.dom.hudTimerWrap.classList.add('hidden');
      } else {
        this.dom.hudLives.classList.add('hidden');
        this.dom.hudTimerWrap.classList.remove('hidden');
        this.dom.hudTimerWrap.classList.remove('urgent');
      }

      this.updateHUD();
      SDK.gameplayStart();
    }

    pauseGame() {
      if (this.state !== 'PLAYING') return;
      this.state = 'PAUSED';
      SDK.gameplayStop();
      const titles = { classic: 'Classic Mode', arcade: 'Arcade Blitz (60s)', zen: 'Zen Mode (90s)' };
      this.dom.pauseModeLabel.textContent = titles[this.mode] || 'Classic Mode';
      this.dom.modalPause.classList.remove('hidden');
    }

    resumeGame() {
      if (this.state !== 'PAUSED') return;
      this.dom.modalPause.classList.add('hidden');
      this.state = 'PLAYING';
      SDK.gameplayStart();
    }

    updateHUD() {
      this.dom.hudScore.textContent = this.score;
      const best = Math.max(this.score, this.getBestForMode(this.mode));
      this.dom.hudBest.textContent = 'BEST: ' + best;
      this.syncStarCounters();

      if (this.mode === 'classic') {
        this.dom.lifeXs.forEach((el, idx) => {
          el.classList.toggle('lost', idx < this.misses);
        });
      } else {
        const secs = Math.max(0, Math.ceil(this.timeLeft));
        const m = Math.floor(secs / 60);
        const s = secs % 60;
        this.dom.hudTimer.textContent = `${m}:${s < 10 ? '0' + s : s}`;
        this.dom.hudTimerWrap.classList.toggle('urgent', secs <= 10);
      }

      // Power-up active tags
      const tags = [];
      if (this.freezeTimer > 0) {
        tags.push(`<span class="powerup-tag powerup-freeze">❄️ FREEZE ${Math.ceil(this.freezeTimer)}s</span>`);
      }
      if (this.frenzyTimer > 0) {
        tags.push(`<span class="powerup-tag powerup-frenzy">🔥 FRENZY ${Math.ceil(this.frenzyTimer)}s</span>`);
      }
      if (this.doubleTimer > 0) {
        tags.push(`<span class="powerup-tag powerup-double">⚡ 2X SCORE ${Math.ceil(this.doubleTimer)}s</span>`);
      }
      const html = tags.join('');
      if (this.dom.powerupBanners._lastHtml !== html) {
        this.dom.powerupBanners.innerHTML = html;
        this.dom.powerupBanners._lastHtml = html;
      }
    }

    getGravity() {
      // Responsive gravity so trajectories always peak cleanly inside any screen height
      return Math.max(680, this.height * 1.18);
    }

    spawnEntity(typeId, opts = {}) {
      const isBomb = typeId === 'bomb';
      const baseRadius = isBomb ? 40 : FRUITS[typeId].radius;
      const radius = baseRadius * this.unitScale;
      const gravity = this.getGravity();

      const margin = Math.max(70, this.width * 0.12);
      const x = opts.x !== undefined
        ? opts.x
        : margin + Math.random() * Math.max(40, this.width - margin * 2);
      const y = opts.y !== undefined ? opts.y : this.height + radius + 24;

      // Peak height between 66% and 88% up from bottom
      const desiredPeakHeight = this.height * (0.64 + Math.random() * 0.23);
      const vy = opts.vy !== undefined
        ? opts.vy
        : -Math.sqrt(2 * gravity * desiredPeakHeight);

      // Horizontal velocity gently aimed toward center third of screen
      const targetX = this.width * (0.25 + Math.random() * 0.5);
      const flightTime = (2 * Math.abs(vy)) / gravity;
      const vx = opts.vx !== undefined
        ? opts.vx
        : ((targetX - x) / Math.max(0.9, flightTime)) * (0.75 + Math.random() * 0.4);

      this.fruits.push({
        id: typeId,
        isBomb,
        x,
        y,
        vx,
        vy,
        radius,
        scale: this.unitScale,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() * 3.6 + 1.2) * (Math.random() < 0.5 ? -1 : 1),
        spawnDelay: opts.delay || 0,
        enteredScreen: false,
        sliced: false,
        // Golden pomegranate multi-slice state
        multiHits: 0,
        multiTimer: 0,
        hitCooldown: 0
      });
    }

    spawnWave() {
      this.waveNumber++;
      const w = this.waveNumber;

      // Climax Golden Pomegranate check
      if (this.mode === 'classic' && w % 6 === 0) {
        this.spawnEntity('pomegranate');
        this.waveTimer = 3.0;
        return;
      }

      const maxCount = this.mode === 'zen'
        ? 3 + Math.min(4, Math.floor(w / 3))
        : 2 + Math.min(5, Math.floor(w / 2));
      const minCount = Math.max(1, maxCount - 2);
      const count = minCount + Math.floor(Math.random() * (maxCount - minCount + 1));

      // Simultaneous launch vs staggered cascade launch
      const isSimultaneous = Math.random() < 0.42;

      for (let i = 0; i < count; i++) {
        const delay = isSimultaneous ? i * 0.05 : i * 0.22;

        // Arcade special power-up banana chance
        if (this.mode === 'arcade' && Math.random() < 0.13) {
          const specials = ['freeze_banana', 'frenzy_banana', 'double_banana'];
          const pick = specials[Math.floor(Math.random() * specials.length)];
          this.spawnEntity(pick, { delay });
          continue;
        }

        this.spawnEntity(pickWeightedFruitId(), { delay });
      }

      // Bomb spawns (Classic & Arcade only — never in Zen!)
      if (this.mode !== 'zen' && w >= 2) {
        const bombChance = this.mode === 'classic'
          ? Math.min(0.68, 0.25 + w * 0.035)
          : 0.42;
        if (Math.random() < bombChance) {
          const bombCount = (w >= 7 && Math.random() < 0.35) ? 2 : 1;
          for (let b = 0; b < bombCount; b++) {
            this.spawnEntity('bomb', { delay: 0.15 + b * 0.28 });
          }
        }
      }

      this.waveTimer = Math.max(1.35, 2.55 - w * 0.055);
    }

    spawnSideBarragePair() {
      const gravity = this.getGravity();
      const fromLeft = Math.random() < 0.5;
      const x = fromLeft ? -30 : this.width + 30;
      const y = this.height * (0.45 + Math.random() * 0.3);
      const vx = (fromLeft ? 1 : -1) * (this.width * (0.42 + Math.random() * 0.24));
      const vy = -Math.sqrt(2 * gravity * (this.height * (0.18 + Math.random() * 0.18)));
      this.spawnEntity(pickWeightedFruitId(), { x, y, vx, vy, delay: 0 });
    }

    /* ========================================================================
       SLICING COLLISION, COMBOS, POWER-UPS & EXPLOSIONS
       ======================================================================== */

    checkSegmentSlices(ax, ay, bx, by, angle, swipeDist, ptr) {
      const blade = this.getActiveBlade();

      for (let i = 0; i < this.fruits.length; i++) {
        const f = this.fruits[i];
        if (f.sliced || f.spawnDelay > 0) continue;

        const hitRadius = f.radius * 1.06;
        const dSq = distToSegmentSq(f.x, f.y, ax, ay, bx, by);
        if (dSq > hitRadius * hitRadius) continue;

        // 1. BOMB HIT
        if (f.isBomb) {
          f.sliced = true;
          ptr.comboCount = 0;
          this.handleBombSliced(f);
          return;
        }

        const def = FRUITS[f.id];

        // 2. GOLDEN POMEGRANATE MULTI-SLICE BOSS FRUIT
        if (def.special === 'pomegranate') {
          if (f.hitCooldown > 0) continue;
          f.hitCooldown = 0.065;
          f.multiHits++;
          if (f.multiHits === 1) {
            f.multiTimer = 2.1; // 2.1 seconds of rapid slow-mo multi-slicing!
          }
          const mult = this.doubleTimer > 0 ? 2 : 1;
          const pts = 3 * mult;
          this.score += pts;
          this.roundStars += 1;
          this.save.stars += 1;

          Audio.playPomegranateHit(f.multiHits);
          this.spawnJuiceExplosion(f.x, f.y, def.juiceColor, 10);
          this.addPopup(`${f.multiHits} HITS! +${pts}`, f.x, f.y - 36, '#ffd166', 1.15);
          this.triggerShake(5, 0.1);
          this.updateHUD();
          continue;
        }

        // 3. STANDARD OR POWER-UP FRUIT SLICE
        f.sliced = true;

        // Combo tracking per swipe gesture
        ptr.comboCount++;
        ptr.comboTimer = 0.23;
        ptr.comboX = f.x;
        ptr.comboY = f.y;

        const mult = this.doubleTimer > 0 ? 2 : 1;
        let gained = def.points * mult;

        // Critical center-cut bonus (~8% chance on fast center cuts)
        const isCritical = !def.special && swipeDist > 22 && dSq < (f.radius * 0.3) ** 2 && Math.random() < 0.16;
        if (isCritical) {
          gained += 10 * mult;
          Audio.playCritical();
          this.addPopup(`CRITICAL! +${10 * mult}`, f.x, f.y - 44, '#48cae4', 1.32);
          this.spawnJuiceExplosion(f.x, f.y, '#ffd166', 18);
          this.triggerShake(7, 0.14);
        } else {
          Audio.playSlice(Math.max(0, ptr.comboCount - 1), blade.pitch);
        }

        this.score += gained;
        this.roundStars += 1;
        this.save.stars += 1;

        // Activate special Arcade power-up bananas
        if (def.special === 'freeze') {
          this.freezeTimer = 6.0;
          Audio.playPowerup('freeze');
          this.addPopup('❄️ FREEZE!', f.x, f.y - 28, '#90e0ef', 1.35);
          this.flashScreen('#48cae4', 0.22);
        } else if (def.special === 'frenzy') {
          this.frenzyTimer = 6.0;
          Audio.playPowerup('frenzy');
          this.addPopup('🔥 FRUIT FRENZY!', f.x, f.y - 28, '#ff9e00', 1.35);
          this.flashScreen('#ff7b00', 0.22);
        } else if (def.special === 'double') {
          this.doubleTimer = 7.0;
          Audio.playPowerup('double');
          this.addPopup('⚡ 2X POINTS!', f.x, f.y - 28, '#e0aaff', 1.35);
          this.flashScreen('#c77dff', 0.22);
        } else if (!isCritical) {
          this.addPopup(`+${gained}`, f.x, f.y - 18, mult > 1 ? '#e0aaff' : '#fff3bf', 0.95);
        }

        // Spawn wall juice stain, flying juice droplets & two rotating 2.5D fruit halves!
        this.spawnSplatter(f.x, f.y, def.juiceColor, f.radius * 1.18);
        this.spawnJuiceExplosion(f.x, f.y, def.juiceColor, 16);
        this.spawnSlicedHalves(f.id, f.x, f.y, f.vx, f.vy, angle, f.scale);

        this.updateHUD();
      }
    }

    burstPomegranate(f) {
      f.sliced = true;
      const def = FRUITS.pomegranate;
      const mult = this.doubleTimer > 0 ? 2 : 1;
      const bonus = (15 + f.multiHits * 2) * mult;
      this.score += bonus;
      this.roundStars += 5;
      this.save.stars += 5;

      Audio.playCritical();
      this.flashScreen('#ffccd5', 0.42);
      this.triggerShake(14, 0.35);
      this.spawnSplatter(f.x, f.y, def.juiceColor, f.radius * 2.1);
      this.spawnJuiceExplosion(f.x, f.y, def.juiceColor, 42);
      this.spawnJuiceExplosion(f.x, f.y, '#ffd166', 24);
      this.spawnSlicedHalves('pomegranate', f.x, f.y, f.vx, f.vy, -0.4, f.scale);
      this.addPopup(`MEGA BURST! +${bonus}`, f.x, f.y - 25, '#ffd166', 1.5);

      // Shockwave slices every active non-bomb fruit on screen!
      for (const other of this.fruits) {
        if (!other.sliced && !other.isBomb && other.spawnDelay <= 0) {
          other.sliced = true;
          const oDef = FRUITS[other.id];
          this.score += oDef.points * mult;
          this.spawnSplatter(other.x, other.y, oDef.juiceColor, other.radius);
          this.spawnJuiceExplosion(other.x, other.y, oDef.juiceColor, 10);
          this.spawnSlicedHalves(other.id, other.x, other.y, other.vx, other.vy, Math.atan2(other.y - f.y, other.x - f.x), other.scale);
        }
      }

      if (f.multiHits >= 8) {
        SDK.happytime();
      }
      this.updateHUD();
    }

    awardCombo(count, x, y) {
      if (count < 3) return;
      if (count > this.maxCombo) this.maxCombo = count;

      const mult = this.doubleTimer > 0 ? 2 : 1;
      const bonus = count * mult;
      this.score += bonus;
      const bonusStars = Math.max(1, count - 1);
      this.roundStars += bonusStars;
      this.save.stars += bonusStars;

      Audio.playCombo(count);
      const clampedX = Math.max(110, Math.min(this.width - 110, x));
      const clampedY = Math.max(100, Math.min(this.height - 90, y));
      this.addPopup(`${count}x COMBO! +${bonus}`, clampedX, clampedY, '#ffd23f', 1.38);

      if (count >= 6) {
        SDK.happytime();
      }
      this.updateHUD();
    }

    handleBombSliced(bomb) {
      Audio.playBombExplode();
      this.triggerShake(18, 0.5);

      if (this.mode === 'arcade') {
        // Authentic Arcade rule: -10 pts, blast fruits away, timer continues!
        this.score = Math.max(0, this.score - 10);
        this.freezeTimer = 0;
        this.frenzyTimer = 0;
        this.doubleTimer = 0;
        this.flashScreen('#ff2a4b', 0.45);
        this.spawnJuiceExplosion(bomb.x, bomb.y, '#ff7b00', 34);
        this.spawnJuiceExplosion(bomb.x, bomb.y, '#adb5bd', 20);
        this.addPopup('💥 BOMB! -10', bomb.x, bomb.y - 20, '#ff4d6d', 1.45);

        // Knock nearby unsliced fruits away
        for (const other of this.fruits) {
          if (!other.sliced && other !== bomb) {
            const dx = other.x - bomb.x;
            const dy = other.y - bomb.y;
            const d = Math.max(30, Math.hypot(dx, dy));
            other.vx += (dx / d) * 780;
            other.vy += (dy / d) * 780 - 200;
          }
        }
        this.updateHUD();
      } else {
        // Classic Mode: Iconic piercing light-ray bomb explosion -> Game Over
        SDK.gameplayStop();
        this.state = 'BOMB_CINEMATIC';
        this.bombCinematic = {
          x: bomb.x,
          y: bomb.y,
          timer: 0,
          duration: 1.15,
          rays: Array.from({ length: 10 }, (_, idx) => ({
            angle: (Math.PI * 2 * idx) / 10 + Math.random() * 0.25,
            width: 0.06 + Math.random() * 0.08
          }))
        };
        this.spawnJuiceExplosion(bomb.x, bomb.y, '#ff9e00', 38);
      }
    }

    endRound(reasonText) {
      SDK.gameplayStop();
      this.state = 'GAMEOVER';

      const prevBest = this.getBestForMode(this.mode);
      const isNewBest = this.score > prevBest && this.score > 0;
      if (isNewBest) {
        this.setBestForMode(this.mode, this.score);
        SDK.happytime();
      }
      SDK.saveData(this.save);

      this.dom.newBestBadge.classList.toggle('hidden', !isNewBest);
      this.dom.gameoverTitle.textContent = reasonText || 'ROUND COMPLETE';
      const modeNames = { classic: 'Classic Dojo', arcade: 'Arcade Blitz', zen: 'Zen Garden' };
      this.dom.gameoverSubtitle.textContent = modeNames[this.mode] || 'Classic Dojo';

      this.dom.goScore.textContent = this.score;
      this.dom.goBest.textContent = this.getBestForMode(this.mode);
      this.dom.goCombo.textContent = `${this.maxCombo}x`;
      this.dom.goStars.textContent = `+${this.roundStars} ⭐`;

      // Show Second Chance Rewarded Ad button once per round
      if (!this.reviveUsed) {
        this.dom.reviveOffer.classList.remove('hidden');
        this.dom.reviveDesc.textContent = this.mode === 'classic'
          ? '+1 Life & Clear Bombs'
          : '+15 Extra Seconds!';
      } else {
        this.dom.reviveOffer.classList.add('hidden');
      }

      this.dom.modalGameover.classList.remove('hidden');
    }

    revivePlayer() {
      this.reviveUsed = true;
      this.dom.modalGameover.classList.add('hidden');
      this.bombCinematic = null;

      // Clear active bombs so player has a safe resume
      this.fruits = this.fruits.filter((f) => !f.isBomb);

      if (this.mode === 'classic') {
        this.misses = Math.max(0, this.maxMisses - 1);
      } else {
        this.timeLeft = 15;
      }

      this.flashScreen('#ffd166', 0.35);
      Audio.playPowerup('double');
      this.addPopup('✨ SECOND CHANCE!', this.width / 2, this.height * 0.42, '#ffd166', 1.45);

      this.state = 'PLAYING';
      this.waveTimer = 0.6;
      this.updateHUD();
      SDK.gameplayStart();
    }

    /* ========================================================================
       DOJO ARMORY / SHOP
       ======================================================================== */

    openShop(returnState) {
      this.shopReturnState = returnState || 'MENU';
      if (this.state === 'PLAYING') {
        SDK.gameplayStop();
      }
      this.syncStarCounters();
      this.renderShopItems();
      this.dom.modalShop.classList.remove('hidden');
    }

    closeShop() {
      this.dom.modalShop.classList.add('hidden');
      if (this.shopReturnState === 'PAUSED') {
        this.dom.modalPause.classList.remove('hidden');
      } else if (this.shopReturnState === 'GAMEOVER') {
        this.dom.modalGameover.classList.remove('hidden');
      } else {
        this.syncStarCounters();
      }
    }

    renderShopItems() {
      this.syncStarCounters();
      const grid = this.dom.shopGrid;
      grid.innerHTML = '';

      const isBlades = this.activeShopTab === 'blades';
      const items = isBlades ? BLADES : DOJOS;
      const unlockedList = isBlades ? this.save.unlockedBlades : this.save.unlockedDojos;
      const equippedId = isBlades ? this.save.equippedBlade : this.save.equippedDojo;

      items.forEach((item) => {
        const isUnlocked = unlockedList.includes(item.id);
        const isEquipped = equippedId === item.id;

        const card = document.createElement('div');
        card.className = 'shop-card' + (isEquipped ? ' equipped' : '');

        const swatchStyle = isBlades
          ? `background: linear-gradient(135deg, #160c06 10%, ${item.outerColor} 55%, ${item.midColor} 82%, ${item.coreColor} 100%);`
          : `background: linear-gradient(180deg, ${item.woodA}, ${item.woodB}); border-color: ${item.accent};`;

        const swatchIcon = isBlades ? '⚔️' : '🏯';

        let btnHtml = '';
        if (isEquipped) {
          btnHtml = `<button class="shop-action-btn btn-equipped" disabled>✓ Equipped</button>`;
        } else if (isUnlocked) {
          btnHtml = `<button class="shop-action-btn btn-equip" data-action="equip">Equip</button>`;
        } else if (item.adUnlock && this.save.stars < item.cost) {
          btnHtml = `<button class="shop-action-btn btn-ad" data-action="ad">🎬 Watch Ad or ${item.cost} ⭐</button>`;
        } else {
          btnHtml = `<button class="shop-action-btn btn-buy" data-action="buy">Unlock • ${item.cost} ⭐</button>`;
        }

        card.innerHTML = `
          <div>
            <div class="shop-swatch" style="${swatchStyle}">
              <span style="font-size:24px; filter: drop-shadow(0 2px 5px rgba(0,0,0,0.7));">${swatchIcon}</span>
            </div>
            <div class="shop-item-name" style="margin-top:8px;">${item.name}</div>
            <div class="shop-item-desc">${item.desc}</div>
          </div>
          ${btnHtml}
        `;

        const btn = card.querySelector('button[data-action]');
        if (btn) {
          btn.addEventListener('click', () => this.handleShopAction(item, isBlades, btn.dataset.action));
        }

        grid.appendChild(card);
      });
    }

    handleShopAction(item, isBlades, action) {
      const unlockedList = isBlades ? this.save.unlockedBlades : this.save.unlockedDojos;

      const equipItem = () => {
        if (isBlades) {
          this.save.equippedBlade = item.id;
        } else {
          this.save.equippedDojo = item.id;
          this.rebuildBackground();
        }
        SDK.saveData(this.save);
        Audio.playSlice(3, 1.1);
        this.renderShopItems();
      };

      if (action === 'equip') {
        equipItem();
      } else if (action === 'buy') {
        if (this.save.stars < item.cost) {
          this.showToast(`Need ${item.cost - this.save.stars} more ⭐ Stars!`);
          return;
        }
        this.save.stars -= item.cost;
        unlockedList.push(item.id);
        Audio.playPowerup('double');
        this.showToast(`🎉 Unlocked ${item.name}!`);
        equipItem();
      } else if (action === 'ad') {
        SDK.requestRewardedAd({
          onBeforeAd: () => Audio.setAdMuted(true),
          onSimulatedToast: (msg) => this.showToast(msg),
          onRewarded: () => {
            Audio.setAdMuted(false);
            if (!unlockedList.includes(item.id)) unlockedList.push(item.id);
            Audio.playPowerup('double');
            this.showToast(`🎉 Unlocked ${item.name}!`);
            equipItem();
          },
          onError: () => {
            Audio.setAdMuted(false);
            this.showToast('Ad unavailable — collect ⭐ Stars to unlock!');
          }
        });
      }
    }

    /* ========================================================================
       VISUAL FX HELPERS (HALVES, SPLATTERS, PARTICLES, POPUPS)
       ======================================================================== */

    spawnSlicedHalves(fruitId, x, y, vx, vy, cutAngle, scale) {
      // Spawn two halves separating perpendicular to the exact katana cut angle!
      for (const side of [-1, 1]) {
        const normalAngle = cutAngle + (side * Math.PI) / 2;
        const kick = 125 + Math.random() * 55;
        this.halves.push({
          id: fruitId,
          x: x + Math.cos(normalAngle) * 6,
          y: y + Math.sin(normalAngle) * 6,
          vx: vx * 0.72 + Math.cos(normalAngle) * kick,
          vy: Math.min(vy * 0.65, -80) + Math.sin(normalAngle) * kick - 55,
          rot: side === 1 ? cutAngle : cutAngle + Math.PI,
          vRot: side * (3.2 + Math.random() * 2.6),
          tumble: 0,
          vTumble: 3.5 + Math.random() * 2.5,
          scale,
          alpha: 1
        });
      }
    }

    spawnSplatter(x, y, color, baseRadius) {
      if (this.splatters.length > 26) {
        this.splatters.shift();
      }
      const blobs = [];
      const count = 7 + Math.floor(Math.random() * 5);
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
        const dist = baseRadius * (0.35 + Math.random() * 0.9);
        blobs.push({
          dx: Math.cos(a) * dist,
          dy: Math.sin(a) * dist,
          r: baseRadius * (0.12 + Math.random() * 0.24)
        });
      }
      this.splatters.push({
        x,
        y,
        color,
        r: baseRadius * (0.48 + Math.random() * 0.16),
        blobs,
        alpha: 0.58,
        age: 0,
        maxAge: 6.5
      });
    }

    spawnJuiceExplosion(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 90 + Math.random() * 440;
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 90,
          r: 2.5 + Math.random() * 5.5,
          color,
          gravity: 880,
          life: 0,
          maxLife: 0.38 + Math.random() * 0.38,
          shape: 'drop'
        });
      }
    }

    spawnBladeParticle(x, y, dx, dy, blade) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        vx: -dx * 1.1 + (Math.random() - 0.5) * 70,
        vy: -dy * 1.1 + (Math.random() - 0.5) * 70 - (blade.particleType === 'ember' ? 65 : 0),
        r: 2.5 + Math.random() * 3.8,
        color: blade.particleColor,
        gravity: blade.particleType === 'petal' ? 95 : 0,
        life: 0,
        maxLife: 0.26 + Math.random() * 0.22,
        shape: blade.particleType
      });
    }

    addPopup(text, x, y, color = '#ffd23f', scale = 1) {
      this.popups.push({
        text,
        x: Math.max(85, Math.min(this.width - 85, x)),
        y: Math.max(70, y),
        color,
        scale,
        age: 0,
        maxAge: 0.92
      });
    }

    triggerShake(intensity, duration) {
      this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
      this.shakeTimer = Math.max(this.shakeTimer, duration);
    }

    flashScreen(color, alpha) {
      this.flashColor = color;
      this.flashAlpha = Math.max(this.flashAlpha, alpha);
    }

    /* ========================================================================
       UPDATE LOOP (FRAME-RATE INDEPENDENT DELTA-TIME)
       ======================================================================== */

    update(dt) {
      if (SDK.adInProgress) return;
      // Update active pointer trails & combo windows
      for (const ptr of this.pointers.values()) {
        for (let i = ptr.points.length - 1; i >= 0; i--) {
          ptr.points[i].age += dt;
          if (ptr.points[i].age > 0.14) ptr.points.splice(i, 1);
        }
        if (ptr.comboCount > 0) {
          ptr.comboTimer -= dt;
          if (ptr.comboTimer <= 0) {
            if (ptr.comboCount >= 3) {
              this.awardCombo(ptr.comboCount, ptr.comboX, ptr.comboY);
            }
            ptr.comboCount = 0;
          }
        }
      }

      // Released trail fade-outs
      for (let t = this.trailFadePoints.length - 1; t >= 0; t--) {
        const pts = this.trailFadePoints[t];
        for (let i = pts.length - 1; i >= 0; i--) {
          pts[i].age += dt;
          if (pts[i].age > 0.14) pts.splice(i, 1);
        }
        if (pts.length < 2) this.trailFadePoints.splice(t, 1);
      }

      // Screen shake & flash decay
      if (this.shakeTimer > 0) {
        this.shakeTimer -= dt;
        if (this.shakeTimer <= 0) this.shakeIntensity = 0;
      }
      if (this.flashAlpha > 0) {
        this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.4);
      }

      // Subtle dark-dojo floating dust motes (keeps dark background clean & high-contrast)
      this.ambientTimer -= dt;
      if (this.ambientTimer <= 0 && this.particles.length < 110) {
        this.ambientTimer = 0.42;
        this.particles.push({
          x: Math.random() * this.width,
          y: this.height + 10,
          vx: (Math.random() - 0.5) * 18,
          vy: -15 - Math.random() * 22,
          r: 1.4 + Math.random() * 1.8,
          color: 'rgba(255, 215, 160, 0.18)',
          gravity: 0,
          life: 0,
          maxLife: 4.0,
          shape: 'drop'
        });
      }

      if (this.state === 'MENU' || this.state === 'MENU_TRANSITION') {
        this.menuTime += dt;
        for (const r of this.menuRings) {
          r.rot += dt * 0.55;
          r.fruitRot += dt * 1.15;
        }
        if (this.state === 'MENU_TRANSITION' && this.menuTransition) {
          this.menuTransition.timer -= dt;
          if (this.menuTransition.timer <= 0) {
            const target = this.menuTransition.target;
            this.menuTransition = null;
            if (target === 'shop') {
              this.enterMenu();
              this.openShop('MENU');
            } else {
              this.startGame(target);
            }
            return;
          }
        }
      }

      if (this.state === 'BOMB_CINEMATIC' && this.bombCinematic) {
        this.bombCinematic.timer += dt;
        if (this.bombCinematic.timer >= this.bombCinematic.duration) {
          this.endRound('💥 KABOOM!');
          return;
        }
      }

      // Update splatters, halves, particles & popups even during menu transition / gameover background
      this.updateVisualEntities(dt);

      if (this.state !== 'PLAYING') return;

      // Active gameplay power-up timers
      if (this.freezeTimer > 0) this.freezeTimer = Math.max(0, this.freezeTimer - dt);
      if (this.doubleTimer > 0) this.doubleTimer = Math.max(0, this.doubleTimer - dt);
      if (this.frenzyTimer > 0) {
        this.frenzyTimer = Math.max(0, this.frenzyTimer - dt);
        this.frenzySpawnAccum += dt;
        if (this.frenzySpawnAccum >= 0.24) {
          this.frenzySpawnAccum = 0;
          this.spawnSideBarragePair();
        }
      }

      // Check if a Golden Pomegranate is actively in multi-slice slow-mo!
      let activePom = null;
      for (const f of this.fruits) {
        if (!f.sliced && f.id === 'pomegranate' && f.multiHits > 0) {
          activePom = f;
          break;
        }
      }

      // Physics time-scale (slow-mo during Freeze Banana or Pomegranate blitz!)
      const physScale = activePom ? 0.18 : this.freezeTimer > 0 ? 0.44 : 1.0;
      const physDt = dt * physScale;

      // Round clock for Arcade & Zen (Frozen while Freeze Banana is active!)
      if (this.mode === 'arcade' || this.mode === 'zen') {
        if (this.freezeTimer <= 0 && !activePom) {
          this.timeLeft -= dt;
        }

        // Spawn Climax Golden Pomegranate at 10s left!
        if (!this.arcadeClimaxSpawned && this.timeLeft <= 10 && this.timeLeft > 2) {
          this.arcadeClimaxSpawned = true;
          this.spawnEntity('pomegranate');
          this.addPopup('👑 GOLDEN POMEGRANATE!', this.width / 2, this.height * 0.26, '#ffd166', 1.3);
        }

        if (this.timeLeft <= 0) {
          this.timeLeft = 0;
          this.updateHUD();
          Audio.playGong();
          this.endRound("⏱ TIME'S UP!");
          return;
        }
      }

      // Wave spawner
      if (!activePom) {
        this.waveTimer -= physDt;
        const activeCount = this.fruits.filter((f) => !f.sliced).length;
        if (this.waveTimer <= 0 && activeCount <= 2) {
          this.spawnWave();
        }
      }

      // Update active flying fruits & bombs
      const gravity = this.getGravity();
      let hasLiveBomb = false;

      for (let i = this.fruits.length - 1; i >= 0; i--) {
        const f = this.fruits[i];
        if (f.sliced) {
          this.fruits.splice(i, 1);
          continue;
        }

        if (f.spawnDelay > 0) {
          f.spawnDelay -= physDt;
          continue;
        }

        if (f.hitCooldown > 0) f.hitCooldown -= dt;

        // Pomegranate multi-slice countdown
        if (f.id === 'pomegranate' && f.multiHits > 0) {
          f.multiTimer -= dt;
          if (f.multiTimer <= 0) {
            this.burstPomegranate(f);
            this.fruits.splice(i, 1);
            continue;
          }
        }

        f.x += f.vx * physDt;
        f.y += f.vy * physDt;
        f.vy += gravity * physDt;
        f.rot += f.vRot * physDt;

        // Soft horizontal wall bounce so fruits never fly unreachable off the sides!
        if (f.x < f.radius && f.vx < 0) {
          f.x = f.radius;
          f.vx = Math.abs(f.vx) * 0.65;
        } else if (f.x > this.width - f.radius && f.vx > 0) {
          f.x = this.width - f.radius;
          f.vx = -Math.abs(f.vx) * 0.65;
        }

        if (f.y < this.height - 10) {
          f.enteredScreen = true;
        }

        if (f.isBomb) {
          hasLiveBomb = true;
          // Emit sizzling fuse sparks
          if (Math.random() < 0.55) {
            const sparkDist = f.radius * 1.38;
            const sparkAng = f.rot + 0.45 - Math.PI / 2 + 0.32;
            this.particles.push({
              x: f.x + Math.cos(sparkAng) * sparkDist,
              y: f.y + Math.sin(sparkAng) * sparkDist,
              vx: (Math.random() - 0.5) * 140,
              vy: -60 - Math.random() * 120,
              r: 2 + Math.random() * 2.5,
              color: Math.random() < 0.5 ? '#ffd166' : '#ff5400',
              gravity: 320,
              life: 0,
              maxLife: 0.22,
              shape: 'spark'
            });
          }
        }

        // Dropped below bottom of screen
        if (f.y > this.height + f.radius + 50 && (f.enteredScreen || f.vy > 0)) {
          this.fruits.splice(i, 1);

          // Classic mode: dropping an unsliced regular fruit costs 1 life!
          if (this.mode === 'classic' && !f.isBomb && f.id !== 'pomegranate') {
            this.misses++;
            Audio.playMiss();
            this.triggerShake(9, 0.22);
            this.droppedIndicators.push({
              x: Math.max(45, Math.min(this.width - 45, f.x)),
              y: this.height - 38,
              age: 0,
              maxAge: 1.05
            });
            this.updateHUD();

            if (this.misses >= this.maxMisses) {
              this.endRound('OUT OF LIVES!');
              return;
            }
          }
        }
      }

      if (hasLiveBomb) {
        Audio.playFuseSizzle();
      }

      this.updateHUD();
    }

    updateVisualEntities(dt) {
      const gravity = this.getGravity();

      for (let i = this.splatters.length - 1; i >= 0; i--) {
        const s = this.splatters[i];
        s.age += dt;
        if (s.age >= s.maxAge) this.splatters.splice(i, 1);
      }

      for (let i = this.halves.length - 1; i >= 0; i--) {
        const h = this.halves[i];
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        h.vy += gravity * dt;
        h.rot += h.vRot * dt;
        h.tumble += h.vTumble * dt;
        if (h.y > this.height + 120) {
          this.halves.splice(i, 1);
        }
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
      }

      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.age += dt;
        pop.y -= 42 * dt;
        if (pop.age >= pop.maxAge) this.popups.splice(i, 1);
      }

      for (let i = this.droppedIndicators.length - 1; i >= 0; i--) {
        const ind = this.droppedIndicators[i];
        ind.age += dt;
        if (ind.age >= ind.maxAge) this.droppedIndicators.splice(i, 1);
      }
    }

    /* ========================================================================
       RENDER PIPELINE (2.5D DOJO CANVAS)
       ======================================================================== */

    render() {
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // Full opaque frame clear before camera shake offset to prevent any edge/trail ghosting
      ctx.fillStyle = '#0d0704';
      ctx.fillRect(0, 0, this.width, this.height);

      // Screen shake camera offset
      if (this.shakeTimer > 0 && this.shakeIntensity > 0) {
        const sx = (Math.random() - 0.5) * this.shakeIntensity * 2;
        const sy = (Math.random() - 0.5) * this.shakeIntensity * 2;
        ctx.translate(sx, sy);
      }

      // 1. Pre-rendered Wooden Dojo Wall
      if (this.bgCanvas) {
        ctx.drawImage(this.bgCanvas, 0, 0, this.width, this.height);
      } else {
        ctx.fillStyle = '#3b1d0a';
        ctx.fillRect(0, 0, this.width, this.height);
      }

      // 2. Wet Glossy Juice Splatters on the Luxury Dojo Wall
      for (const s of this.splatters) {
        const fade = 1 - Math.max(0, (s.age - (s.maxAge - 2.0)) / 2.0);
        ctx.save();
        ctx.globalAlpha = s.alpha * fade;
        ctx.fillStyle = s.color;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        for (const b of s.blobs) {
          ctx.moveTo(s.x + b.dx + b.r, s.y + b.dy);
          ctx.arc(s.x + b.dx, s.y + b.dy, b.r, 0, Math.PI * 2);
        }
        ctx.fill();

        // Wet specular liquid glint on droplets
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.beginPath();
        ctx.arc(s.x - s.r * 0.28, s.y - s.r * 0.28, s.r * 0.22, 0, Math.PI * 2);
        for (let i = 0; i < s.blobs.length; i += 2) {
          const b = s.blobs[i];
          ctx.moveTo(s.x + b.dx, s.y + b.dy);
          ctx.arc(s.x + b.dx - b.r * 0.25, s.y + b.dy - b.r * 0.25, b.r * 0.28, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.restore();
      }

      // 3. Freeze Power-up Icy Frost Border Vignette
      if (this.freezeTimer > 0) {
        ctx.save();
        const frostAlpha = Math.min(0.36, this.freezeTimer * 0.12);
        const fg = ctx.createRadialGradient(
          this.width / 2, this.height / 2, Math.min(this.width, this.height) * 0.3,
          this.width / 2, this.height / 2, Math.max(this.width, this.height) * 0.72
        );
        fg.addColorStop(0, 'rgba(72, 202, 228, 0)');
        fg.addColorStop(1, `rgba(144, 224, 239, ${frostAlpha})`);
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.restore();
      }

      // 4. Home Menu Title & Interactive Dojo Rings
      if (this.state === 'MENU' || this.state === 'MENU_TRANSITION') {
        this.renderHomeMenu(ctx);
      }

      // 5. Sliced 2.5D Tumbling Fruit Halves
      for (const h of this.halves) {
        const sprite = getHalfSprite(h.id);
        const drawSize = sprite.size * h.scale;
        const perspectiveY = 0.68 + 0.32 * Math.abs(Math.cos(h.tumble));
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.rotate(h.rot);
        ctx.scale(1, perspectiveY);
        ctx.drawImage(sprite.canvas, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
        ctx.restore();
      }

      // 6. Whole Flying Fruits & Bombs
      for (const f of this.fruits) {
        if (f.sliced || f.spawnDelay > 0) continue;
        const sprite = getWholeSprite(f.id);
        let pulse = 1;
        if (f.id === 'pomegranate') {
          pulse = 1 + Math.sin(performance.now() * 0.018) * 0.06 + Math.min(0.22, f.multiHits * 0.015);
        }
        const drawSize = sprite.size * f.scale * pulse;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.drawImage(sprite.canvas, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
        ctx.restore();
      }

      // 7. Particles (Wet glistening juice droplets, golden bokeh, embers, frost, sakura petals)
      for (const p of this.particles) {
        const t = p.life / p.maxLife;
        ctx.save();
        const fadeCurve = p.shape === 'bokeh' ? Math.sin(t * Math.PI) : Math.max(0, 1 - t);
        ctx.globalAlpha = fadeCurve;
        ctx.translate(p.x, p.y);
        if (p.shape === 'bokeh') {
          const bg = ctx.createRadialGradient(0, 0, 0, 0, 0, p.r);
          bg.addColorStop(0, p.color);
          bg.addColorStop(0.7, p.color);
          bg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'crystal' || p.shape === 'star') {
          ctx.fillStyle = p.color;
          ctx.rotate(p.life * 8);
          ctx.fillRect(-p.r, -p.r, p.r * 2, p.r * 2);
        } else if (p.shape === 'petal') {
          ctx.fillStyle = p.color;
          ctx.rotate(p.life * 3.5);
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 1.45, p.r * 0.75, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const dr = p.r * (1 - t * 0.32);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, dr, 0, Math.PI * 2);
          ctx.fill();
          // Tiny wet white specular pinpoint on juice drops
          if (dr > 2.2) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
            ctx.beginPath();
            ctx.arc(-dr * 0.3, -dr * 0.3, dr * 0.28, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 8. Dropped Fruit Red X Indicator at Bottom Edge (Classic Mode)
      for (const ind of this.droppedIndicators) {
        const alpha = 1 - ind.age / ind.maxAge;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '900 34px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ff2a4b';
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 8;
        ctx.fillText('✖', ind.x, ind.y - ind.age * 16);
        ctx.restore();
      }

      // 9. Katana Blade Trails
      const blade = this.getActiveBlade();
      for (const ptr of this.pointers.values()) {
        if (ptr.points.length > 1) {
          this.drawBladeTrail(ctx, ptr.points, blade);
        }
      }
      for (const pts of this.trailFadePoints) {
        if (pts.length > 1) {
          this.drawBladeTrail(ctx, pts, blade);
        }
      }

      // 10. Floating Combo & Score Popups
      for (const pop of this.popups) {
        const progress = pop.age / pop.maxAge;
        const popScale = pop.scale * (progress < 0.18 ? 0.7 + (progress / 0.18) * 0.42 : 1.12 - progress * 0.15);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - Math.pow(progress, 1.8));
        ctx.translate(pop.x, pop.y);
        ctx.scale(popScale, popScale);
        ctx.font = `900 ${Math.round(24 * this.unitScale + 6)}px "Trebuchet MS", "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(25, 8, 0, 0.9)';
        ctx.strokeText(pop.text, 0, 0);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, 0, 0);
        ctx.restore();
      }

      // 11. Classic Bomb Piercing Light-Rays Cinematic
      if (this.state === 'BOMB_CINEMATIC' && this.bombCinematic) {
        this.renderBombCinematic(ctx, this.bombCinematic);
      }

      // 12. Full-screen Impact Flash
      if (this.flashAlpha > 0) {
        ctx.save();
        ctx.globalAlpha = this.flashAlpha;
        ctx.fillStyle = this.flashColor;
        ctx.fillRect(0, 0, this.width, this.height);
        ctx.restore();
      }

      ctx.restore();
    }

    renderHomeMenu(ctx) {
      // Royal Luxury Brushed-24k-Gold Title Crest
      const titleY = Math.max(78, this.height * 0.185);
      const titleSize = Math.max(34, Math.min(74, this.width * 0.068));

      ctx.save();
      ctx.translate(this.width / 2, titleY);

      // Soft ambient golden halo behind title
      const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, titleSize * 3.8);
      glow.addColorStop(0, 'rgba(235, 192, 98, 0.24)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-titleSize * 4, -titleSize * 1.1, titleSize * 8, titleSize * 2.4);

      // Upper Imperial Subtitle
      const overSize = Math.max(10, Math.round(titleSize * 0.19));
      ctx.font = `700 ${overSize}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(250, 229, 165, 0.82)';
      ctx.fillText('✦   I M P E R I A L   D O J O   E D I T I O N   ✦', 0, -titleSize * 0.68);

      // Main Luxury Serif Title "FRUIT CUTTER"
      ctx.font = `800 ${Math.round(titleSize)}px Georgia, "Times New Roman", serif`;

      // Deep shadow & dark bronze bevel
      ctx.fillStyle = 'rgba(8, 3, 1, 0.85)';
      ctx.fillText('FRUIT CUTTER', 0, 6);

      ctx.lineWidth = Math.max(5, titleSize * 0.1);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#2b1605';
      ctx.strokeText('FRUIT CUTTER', 0, 0);

      // Metallic 24k Champagne-to-Antique-Gold Gradient
      const tg = ctx.createLinearGradient(0, -titleSize * 0.52, 0, titleSize * 0.52);
      tg.addColorStop(0, '#fffdf2');
      tg.addColorStop(0.28, '#fae5a5');
      tg.addColorStop(0.55, '#d99b26');
      tg.addColorStop(0.78, '#fae5a5');
      tg.addColorStop(1, '#8c580c');
      ctx.fillStyle = tg;
      ctx.fillText('FRUIT CUTTER', 0, 0);

      // Ornate Golden Katana Horizon Line & Center Diamond below title
      const lineW = titleSize * 2.9;
      const lineY = titleSize * 0.62;
      const lg = ctx.createLinearGradient(-lineW, lineY, lineW, lineY);
      lg.addColorStop(0, 'rgba(229, 184, 75, 0)');
      lg.addColorStop(0.5, 'rgba(250, 229, 165, 0.9)');
      lg.addColorStop(1, 'rgba(229, 184, 75, 0)');
      ctx.strokeStyle = lg;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-lineW, lineY);
      ctx.lineTo(lineW, lineY);
      ctx.stroke();

      // Center gold diamond jewel
      ctx.fillStyle = '#fae5a5';
      ctx.beginPath();
      ctx.moveTo(0, lineY - 5);
      ctx.lineTo(6, lineY);
      ctx.lineTo(0, lineY + 5);
      ctx.lineTo(-6, lineY);
      ctx.closePath();
      ctx.fill();

      const subSize = Math.max(11, Math.round(titleSize * 0.21));
      ctx.font = `700 ${subSize}px "Segoe UI", sans-serif`;
      ctx.fillStyle = '#e6d3b3';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 8;
      ctx.fillText('SLICE ANY GOLDEN SEAL TO BEGIN', 0, titleSize * 0.94);
      ctx.restore();

      // Render 4 Royal Golden Seal Medallions + Photorealistic 3D Spinning Fruits
      for (const ring of this.menuRings) {
        const bob = Math.sin(this.menuTime * 2.1 + ring.x * 0.01) * 5;
        const ry = ring.y + bob;

        ctx.save();
        ctx.translate(ring.x, ry);

        // Soft colored aura behind medallion
        const aura = ctx.createRadialGradient(0, 0, ring.radius * 0.3, 0, 0, ring.radius * 1.32);
        aura.addColorStop(0, ring.glowColor || 'rgba(229, 184, 75, 0.22)');
        aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, ring.radius * 1.32, 0, Math.PI * 2);
        ctx.fill();

        // Dark frosted obsidian medallion disc
        const discGrad = ctx.createRadialGradient(0, -ring.radius * 0.3, 4, 0, 0, ring.radius * 0.92);
        discGrad.addColorStop(0, 'rgba(38, 22, 12, 0.72)');
        discGrad.addColorStop(1, 'rgba(10, 5, 3, 0.84)');
        ctx.fillStyle = discGrad;
        ctx.beginPath();
        ctx.arc(0, 0, ring.radius * 0.9, 0, Math.PI * 2);
        ctx.fill();

        // Thin solid 24k gold inner rim
        ctx.strokeStyle = 'rgba(250, 229, 165, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, ring.radius * 0.86, 0, Math.PI * 2);
        ctx.stroke();

        // Outer rotating golden filigree seal ring
        ctx.save();
        ctx.rotate(ring.rot);
        ctx.strokeStyle = ring.ringColor;
        ctx.lineWidth = Math.max(3.5, ring.radius * 0.075);
        ctx.setLineDash([ring.radius * 0.38, ring.radius * 0.14]);
        ctx.shadowColor = ring.ringColor;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 0, ring.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Photorealistic 3D Fruit spinning inside the Royal Medallion
        if (!ring.sliced) {
          const sprite = getWholeSprite(ring.fruitId);
          const def = FRUITS[ring.fruitId];
          const fScale = (ring.radius * 0.66) / def.radius;
          const drawSize = sprite.size * fScale;
          ctx.save();
          ctx.rotate(ring.fruitRot);
          ctx.drawImage(sprite.canvas, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
          ctx.restore();
        }

        // Elegant Luxury Serif Mode Name & High Score Badge under medallion
        const labelFont = Math.max(14, Math.round(ring.radius * 0.26));
        ctx.font = `800 ${labelFont}px Georgia, "Times New Roman", serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(10, 4, 1, 0.92)';
        ctx.strokeText(ring.label, 0, ring.radius + labelFont * 1.02);
        ctx.fillStyle = '#fdf8ee';
        ctx.fillText(ring.label, 0, ring.radius + labelFont * 1.02);

        const subText = ring.mode === 'shop'
          ? `${this.save.unlockedBlades.length}/${BLADES.length} Blades`
          : `BEST: ${this.getBestForMode(ring.mode)}`;
        ctx.font = `700 ${Math.max(10.5, Math.round(labelFont * 0.64))}px "Segoe UI", sans-serif`;
        ctx.fillStyle = '#fae5a5';
        ctx.fillText(subText, 0, ring.radius + labelFont * 1.88);

        ctx.restore();
      }
    }

    drawBladeTrail(ctx, points, blade) {
      if (points.length < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Outer colored aura glow + tapered katana core
      for (let i = 1; i < points.length; i++) {
        const p0 = points[i - 1];
        const p1 = points[i];
        const t = i / (points.length - 1);
        const lifeFade = Math.max(0, 1 - p1.age / 0.14);
        const width = Math.max(1.5, 16 * t * lifeFade * this.unitScale);

        ctx.strokeStyle = blade.outerColor;
        ctx.shadowColor = blade.midColor;
        ctx.shadowBlur = 12;
        ctx.lineWidth = width * 1.45;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = blade.coreColor;
        ctx.lineWidth = width * 0.58;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }

      ctx.restore();
    }

    renderBombCinematic(ctx, bc) {
      const progress = Math.min(1, bc.timer / bc.duration);
      ctx.save();
      ctx.translate(bc.x, bc.y);

      const maxLen = Math.max(this.width, this.height) * 1.5;
      for (const ray of bc.rays) {
        const a = ray.angle + progress * 0.35;
        const spread = ray.width * (0.6 + progress * 1.6);
        ctx.fillStyle = 'rgba(255, 248, 225, 0.92)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a - spread) * maxLen, Math.sin(a - spread) * maxLen);
        ctx.lineTo(Math.cos(a + spread) * maxLen, Math.sin(a + spread) * maxLen);
        ctx.closePath();
        ctx.fill();
      }

      // Expanding white core flash at climax
      if (progress > 0.45) {
        const whiteFade = (progress - 0.45) / 0.55;
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, whiteFade * 1.25)})`;
        ctx.fillRect(0, 0, this.width, this.height);
      }

      ctx.restore();
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    const game = new FruitCutterGame();
    game.boot();
    window.FruitCutter = game;
  });
})();
