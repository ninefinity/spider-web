/* Spider Web — animated How to Play modal */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const HTP_ROOT = "care";
  const HTP_WORD = "careful";
  const HTP_SENTENCE_TAIL = "! You shouldn't drive too fast.";

  /** Pause on each step so players can read before the next beat. */
  const STEP_MS = 3400;
  const START_MS = 500;
  const TYPE_MS = 200;

  const STEPS = [
    {
      caption:
        'The <strong>root word</strong> is in the center. Every answer comes from the same word family.',
    run() {
      $("htp-web")?.classList.add("sw-htp-web--visible");
      $("htp-sentence")?.classList.add("sw-htp-sentence--visible");
    },
  },
  {
    caption:
      'Read the sentence and type the missing word in the <strong>blank</strong>.',
    run() {
      typeIntoBlank(HTP_WORD, false, 400);
    },
  },
  {
    caption:
      'Stuck? Tap <strong>50/50</strong> for two options. Three wrong guesses and the spider runs away.',
    run() {
      $("htp-caught")?.classList.remove("hidden");
      $("htp-caught")?.classList.add("sw-htp-node-caught--pop");
    },
  },
];

  let htpTimers = [];
  let htpBuilt = false;
  let stepIndex = 0;

  function scheduleHtp(fn, ms) {
    const id = window.setTimeout(fn, ms);
    htpTimers.push(id);
    return id;
  }

  function stopHtpTutorial() {
    htpTimers.forEach((id) => window.clearTimeout(id));
    htpTimers = [];
  }

  function setHtpCaption(html, visible = true) {
    const caption = $("htp-caption");
    if (!caption) return;
    caption.innerHTML = html;
    caption.classList.toggle("htp-caption--visible", visible);
  }

  function ensureHtpDemo() {
    if (htpBuilt) return;
    const demo = $("htp-demo");
    if (!demo) return;

    demo.innerHTML = `
      <div class="sw-htp-layout">
        <div class="sw-htp-web" id="htp-web" aria-hidden="true">
          <svg class="sw-htp-web-lines" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            <defs>
              <radialGradient id="htp-web-thread" cx="50%" cy="50%" r="60%">
                <stop offset="0%" stop-color="rgba(245,2,22,0.55)" />
                <stop offset="100%" stop-color="rgba(245,2,22,0.15)" />
              </radialGradient>
              <radialGradient id="htp-web-dew" cx="35%" cy="32%" r="65%">
                <stop offset="0%" stop-color="rgba(255,255,255,0.95)" />
                <stop offset="55%" stop-color="rgba(214,224,255,0.55)" />
                <stop offset="100%" stop-color="rgba(152,1,9,0.18)" />
              </radialGradient>
            </defs>
            <g class="sw-htp-spokes">
              <line x1="50" y1="50" x2="50" y2="8" />
              <line x1="50" y1="50" x2="71" y2="14" />
              <line x1="50" y1="50" x2="86" y2="29" />
              <line x1="50" y1="50" x2="92" y2="50" />
              <line x1="50" y1="50" x2="86" y2="71" />
              <line x1="50" y1="50" x2="71" y2="86" />
              <line x1="50" y1="50" x2="50" y2="92" />
              <line x1="50" y1="50" x2="29" y2="86" />
              <line x1="50" y1="50" x2="14" y2="71" />
              <line x1="50" y1="50" x2="8" y2="50" />
              <line x1="50" y1="50" x2="14" y2="29" />
              <line x1="50" y1="50" x2="29" y2="14" />
            </g>
            <g class="sw-htp-spirals">
              <polyline points="50,38 56,39.5 61,44 62,50 61,56 56,61 50,62 44,61 39,56 38,50 39,44 44,39.5 50,38" />
              <polyline points="50,31 59,33 66,40 69,50 66,60 59,67 50,69 41,67 34,60 31,50 34,40 41,33 50,31" />
              <polyline points="50,23 63,26.5 73.5,36.5 77,50 73.5,63.5 63,73.5 50,77 37,73.5 26.5,63.5 23,50 26.5,36.5 37,26.5 50,23" />
              <polyline class="sw-htp-spiral--outer" points="50,15 66,19 81,34 85,50 81,66 66,81 50,85 34,81 19,66 15,50 19,34 34,19 50,15" />
            </g>
            <g class="sw-htp-dew">
              <circle cx="61" cy="44" r="0.7" />
              <circle cx="44" cy="39.5" r="0.55" />
              <circle cx="66" cy="60" r="0.8" />
              <circle cx="34" cy="40" r="0.5" />
              <circle cx="73.5" cy="36.5" r="0.65" />
              <circle cx="37" cy="73.5" r="0.7" />
              <circle cx="66" cy="81" r="0.5" />
              <circle cx="19" cy="34" r="0.6" />
            </g>
            <line class="sw-htp-branch" x1="50" y1="50" x2="72" y2="38" />
          </svg>
          <span class="sw-htp-root">${HTP_ROOT}</span>
          <span class="sw-htp-node-caught hidden" id="htp-caught">
            <span class="sw-htp-word sw-htp-word--adj">${HTP_WORD}</span>
          </span>
        </div>
        <p class="sw-htp-sentence" id="htp-sentence" aria-hidden="true">
          Be <span class="sw-htp-input" id="htp-blank"></span>${HTP_SENTENCE_TAIL}
        </p>
      </div>`;

    htpBuilt = true;
  }

  function resetHtpDemo() {
    $("htp-web")?.classList.remove("sw-htp-web--visible");
    $("htp-sentence")?.classList.remove("sw-htp-sentence--visible");
    $("htp-caught")?.classList.add("hidden");
    $("htp-caught")?.classList.remove("sw-htp-node-caught--pop");

    const blank = $("htp-blank");
    if (blank) {
      blank.textContent = "";
      blank.classList.remove("sw-htp-input--typing", "sw-htp-input--correct");
    }
  }

  function clearHtpDemoUi() {
    stopHtpTutorial();
    stepIndex = 0;
    resetHtpDemo();
    setHtpCaption("", false);
    $("htp-demo")?.setAttribute("aria-hidden", "true");
  }

  function typeIntoBlank(word, reducedMotion, at) {
    const blank = $("htp-blank");
    if (!blank) return;

    blank.classList.add("sw-htp-input--typing");
    blank.textContent = "";

    if (reducedMotion) {
      scheduleHtp(() => {
        blank.textContent = word;
        blank.classList.remove("sw-htp-input--typing");
        blank.classList.add("sw-htp-input--correct");
      }, at);
      return;
    }

    word.split("").forEach((ch, index) => {
      scheduleHtp(() => {
        blank.textContent += ch;
      }, at + index * TYPE_MS);
    });

    scheduleHtp(() => {
      blank.classList.remove("sw-htp-input--typing");
      blank.classList.add("sw-htp-input--correct");
    }, at + word.length * TYPE_MS + 280);
  }

  function runStepLoop() {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      showHtpStatic();
      return;
    }

    const tick = () => {
      const step = STEPS[stepIndex];
      if (!step) return;

      setHtpCaption(step.caption);
      step.run();

      stepIndex += 1;
      if (stepIndex < STEPS.length) {
        const extra = stepIndex === 2 ? HTP_WORD.length * TYPE_MS + 600 : 0;
        scheduleHtp(tick, STEP_MS + extra);
      }
    };

    tick();
  }

  function showHtpStatic() {
    ensureHtpDemo();
    resetHtpDemo();
    $("htp-demo")?.setAttribute("aria-hidden", "false");
    $("htp-web")?.classList.add("sw-htp-web--visible");
    $("htp-sentence")?.classList.add("sw-htp-sentence--visible");
    const blank = $("htp-blank");
    if (blank) {
      blank.textContent = HTP_WORD;
      blank.classList.add("sw-htp-input--correct");
    }
    $("htp-caught")?.classList.remove("hidden");
    $("htp-caught")?.classList.add("sw-htp-node-caught--pop");
    setHtpCaption(STEPS.map((s) => s.caption).join(" "));
  }

  function playHtpTutorial() {
    const demo = $("htp-demo");
    if (!demo) return;

    stopHtpTutorial();
    clearHtpDemoUi();
    ensureHtpDemo();
    resetHtpDemo();
    demo.setAttribute("aria-hidden", "false");

    scheduleHtp(runStepLoop, START_MS);
  }

  function openHowToPlay() {
    $("how-to-play-modal")?.classList.remove("hidden");
    playHtpTutorial();
  }

  function closeHowToPlay() {
    $("how-to-play-modal")?.classList.add("hidden");
    clearHtpDemoUi();
  }

  function initHowToPlay() {
    $("how-to-play-btn")?.addEventListener("click", openHowToPlay);
    $("htp-close")?.addEventListener("click", closeHowToPlay);
    $("htp-start")?.addEventListener("click", closeHowToPlay);
    $("how-to-play-modal")?.addEventListener("click", (e) => {
      if (e.target === e.currentTarget) closeHowToPlay();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if ($("how-to-play-modal")?.classList.contains("hidden")) return;
      closeHowToPlay();
    });
  }

  initHowToPlay();
})();
