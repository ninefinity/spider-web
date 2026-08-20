/**
 * Animated menu ↔ game screen swaps with busy guard.
 */
(function () {
  "use strict";

  const LEAVE_MS = 260;

  function reducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function leaveMs() {
    return reducedMotion() ? 0 : LEAVE_MS;
  }

  function bindScreenSwap({ menu, game }) {
    if (!menu || !game) {
      return {
        showMenu: () => false,
        showGame: () => false,
        isBusy: () => false,
        isOnGame: () => false,
      };
    }

    let busy = false;
    let timer = null;

    function clearTimer() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }

    function isOnGame() {
      return !game.classList.contains("hidden");
    }

    function setTransitioning(on) {
      menu.classList.toggle("is-transitioning", on);
      game.classList.toggle("is-transitioning", on);
    }

    function finishSwap(outEl, inEl, toGame, onReady) {
      clearTimer();
      outEl.classList.add("hidden");
      outEl.classList.remove("screen--leaving");
      inEl.classList.remove("hidden");
      const ms = leaveMs();
      if (ms > 0) {
        inEl.classList.add("screen--entering");
        inEl.addEventListener(
          "animationend",
          () => inEl.classList.remove("screen--entering"),
          { once: true }
        );
      }
      setTransitioning(false);
      busy = false;
      onReady?.();
    }

    function swap(toGame, onReady) {
      if (busy) return false;
      const outEl = toGame ? menu : game;
      const inEl = toGame ? game : menu;
      if (outEl.classList.contains("hidden")) {
        onReady?.();
        return true;
      }

      busy = true;
      setTransitioning(true);
      const ms = leaveMs();
      if (ms <= 0) {
        finishSwap(outEl, inEl, toGame, onReady);
        return true;
      }

      outEl.classList.add("screen--leaving");
      timer = setTimeout(() => finishSwap(outEl, inEl, toGame, onReady), ms);
      return true;
    }

    return {
      showMenu: (onReady) => swap(false, onReady),
      showGame: (onReady) => swap(true, onReady),
      isBusy: () => busy,
      isOnGame,
    };
  }

  window.ScreenTransitions = {
    bindScreenSwap,
    leaveMs,
  };
})();
