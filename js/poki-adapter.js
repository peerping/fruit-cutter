/* ==========================================================================
   FRUIT CUTTER — Official Poki HTML5 SDK v2 Wrapper (Adblock-Safe & QA Ready)
   Implements PokiSDK.init(), gameLoadingFinished(), gameplayStart(),
   gameplayStop(), commercialBreak(), rewardedBreak() & incognito-safe saves.
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'fruit_cutter_poki_save_v1';

  const DEFAULT_SAVE = {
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

  let memoryFallbackSave = null;

  const PokiWrapper = {
    sdk: null,
    ready: false,
    loadingFinishedSent: false,
    isGameplayActive: false,
    adInProgress: false,

    async init() {
      try {
        if (typeof window.PokiSDK !== 'undefined') {
          this.sdk = window.PokiSDK;
          await this.sdk.init();
          this.ready = true;
        }
      } catch (err) {
        // Mandatory Poki Adblock resilience: always continue loading the game if init rejects
        console.info('[Fruit Cutter] PokiSDK running in adblock / local fallback mode.');
        this.sdk = typeof window.PokiSDK !== 'undefined' ? window.PokiSDK : null;
        this.ready = !!this.sdk;
      }
    },

    loadingStart() {
      // Poki tracks loading automatically from PokiSDK.init() until gameLoadingFinished()
    },

    loadingStop() {
      if (this.loadingFinishedSent) return;
      this.loadingFinishedSent = true;
      if (!this.sdk || typeof this.sdk.gameLoadingFinished !== 'function') return;
      try {
        this.sdk.gameLoadingFinished();
      } catch (_) {}
    },

    gameplayStart() {
      if (this.isGameplayActive || this.adInProgress) return;
      this.isGameplayActive = true;
      if (!this.sdk || typeof this.sdk.gameplayStart !== 'function') return;
      try {
        this.sdk.gameplayStart();
      } catch (_) {}
    },

    gameplayStop() {
      if (!this.isGameplayActive) return;
      this.isGameplayActive = false;
      if (!this.sdk || typeof this.sdk.gameplayStop !== 'function') return;
      try {
        this.sdk.gameplayStop();
      } catch (_) {}
    },

    happytime() {
      // Poki SDK v2 deprecated happyTime; kept as a safe no-op for shared game engine calls
    },

    // Poki commercialBreak: called at every natural game break (Poki SDK manages ad cooldowns internally)
    requestMidgameAd({ onBeforeAd, onAfterAd } = {}) {
      if (this.adInProgress) return;

      if (this.isGameplayActive) {
        this.gameplayStop();
      }

      if (!this.sdk || typeof this.sdk.commercialBreak !== 'function') {
        if (onAfterAd) onAfterAd();
        return;
      }

      this.adInProgress = true;
      if (onBeforeAd) onBeforeAd();

      const finish = () => {
        this.adInProgress = false;
        if (onAfterAd) onAfterAd();
      };

      try {
        this.sdk.commercialBreak(() => {
          if (onBeforeAd) onBeforeAd();
        }).then(finish).catch(finish);
      } catch (_) {
        finish();
      }
    },

    // Poki rewardedBreak: checks boolean `withReward` before granting reward!
    requestRewardedAd({ onBeforeAd, onRewarded, onError, onSimulatedToast } = {}) {
      if (this.adInProgress) return;

      if (this.isGameplayActive) {
        this.gameplayStop();
      }

      // Local offline fallback when testing without Poki SDK loaded
      if (!this.sdk || typeof this.sdk.rewardedBreak !== 'function') {
        this.adInProgress = true;
        if (onBeforeAd) onBeforeAd();
        if (onSimulatedToast) onSimulatedToast('🎬 Local Preview: Reward Granted!');
        setTimeout(() => {
          this.adInProgress = false;
          if (onRewarded) onRewarded();
        }, 500);
        return;
      }

      this.adInProgress = true;
      if (onBeforeAd) onBeforeAd();

      try {
        this.sdk.rewardedBreak(() => {
          if (onBeforeAd) onBeforeAd();
        }).then((withReward) => {
          this.adInProgress = false;
          if (withReward) {
            if (onRewarded) onRewarded();
          } else {
            if (onError) onError(new Error('Ad skipped or unavailable'));
          }
        }).catch((err) => {
          this.adInProgress = false;
          if (onError) onError(err);
        });
      } catch (err) {
        this.adInProgress = false;
        if (onError) onError(err);
      }
    },

    loadSave() {
      let raw = null;
      try {
        raw = window.localStorage.getItem(STORAGE_KEY);
      } catch (_) {
        raw = memoryFallbackSave;
      }
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_SAVE));

      try {
        const parsed = JSON.parse(raw);
        return {
          ...JSON.parse(JSON.stringify(DEFAULT_SAVE)),
          ...parsed,
          unlockedBlades: Array.isArray(parsed.unlockedBlades) && parsed.unlockedBlades.length
            ? parsed.unlockedBlades
            : ['steel'],
          unlockedDojos: Array.isArray(parsed.unlockedDojos) && parsed.unlockedDojos.length
            ? parsed.unlockedDojos
            : ['cedar']
        };
      } catch (_) {
        return JSON.parse(JSON.stringify(DEFAULT_SAVE));
      }
    },

    saveData(data) {
      const serialized = JSON.stringify(data);
      memoryFallbackSave = serialized;
      try {
        window.localStorage.setItem(STORAGE_KEY, serialized);
      } catch (_) {}
    }
  };

  window.FruitSDK = PokiWrapper;
})();
