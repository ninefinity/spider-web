(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  const $screenMenu = document.getElementById("screen-menu");
  const $screenGame = document.getElementById("screen-game");
  const screenSwap = window.ScreenTransitions?.bindScreenSwap({
    menu: $screenMenu,
    game: $screenGame,
  });

  const { escapeHtml } = window.GameUtils;

  const $levelGrid = document.getElementById("level-grid");
  const $menuLoadError = document.getElementById("menu-load-error");
  const $menuPageNav = document.getElementById("menu-page-nav");
  const $menuPagePrev = document.getElementById("menu-page-prev");
  const $menuPageNext = document.getElementById("menu-page-next");
  const $menuPageLabel = document.getElementById("menu-page-label");
  const $backToMenu = document.getElementById("back-to-menu");
  const $levelPrevBtn = document.getElementById("level-prev-btn");
  const $levelNextBtn = document.getElementById("level-next-btn");
  const $levelNavLabel = document.getElementById("level-nav-label");
  const $rootWord = document.getElementById("root-word-label");
  const $webRoot = document.getElementById("web-root");
  const $webBranchLines = document.getElementById("web-branch-lines");
  const $webSpokes = document.getElementById("web-spokes");
  const $webSpirals = document.getElementById("web-spirals");
  const $webDew = document.getElementById("web-dew");
  const $scorePill = document.getElementById("score-pill");
  const $scoreText = document.getElementById("score-text");
  const $hintBtn = document.getElementById("hint-btn");
  const $feedback = document.getElementById("feedback");
  const $webNodes = document.getElementById("web-nodes");
  const $foundList = document.getElementById("found-list");
  const $webCard = document.querySelector(".web-card");
  const $patience = document.getElementById("patience");
  const $goalText = document.getElementById("goal-text");
  const $remainingCount = document.getElementById("remaining-count");
  const $streakPill = document.getElementById("streak-pill");
  const $streakText = document.getElementById("streak-text");
  const $roundSummary = document.getElementById("round-summary");
  const $roundSummaryText = document.getElementById("round-summary-text");
  const $nextLevelBtn = document.getElementById("next-level-btn");
  const $foundPanelNext = document.getElementById("found-panel-next");

  /** Hub dictionary optional; standalone uses definitions from levels.json. */
  const DICTIONARY_SOURCES = [];

  const LEVEL_STORAGE_KEY = "spider-web-level-id";
  const MENU_PAGE_SIZE = 20;
  let levelsList = [];
  let menuPage = 0;
  let level = null;
  let foundWords = new Set();
  let wrongCount = 0;
  /** Single game mode: spider flees after 3 misses (3 anger levels). */
  const MAX_WRONG = 3;
  let streak = 0;
  let bestStreak = 0;
  let hintUsed = false;
  /** Words that already received a 50/50 for this level. */
  let hintedWords = new Set();
  /** Stable option pairs after a hint: wordNorm -> [labelA, labelB]. */
  let hintPairs = Object.create(null);
  let summaryShown = false;
  let layoutCache = null;
  let layoutCacheLevelId = "";
  /** Set before `render()` so only this derivative replays the catch animation once. */
  let animatePopForWord = null;
  /**
   * When non-null, every word in this set replays the catch animation on the
   * next render, with `--catch-delay` set to its index * stagger ms.
   */
  let revealStaggerForWords = null;
  /** Sticky fly selection: stays big until toggled off or another fly is picked. */
  let pinnedFlyWord = null;

  function hashString(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /** Mulberry32 PRNG: deterministic, lightweight; seeded by an integer. */
  function makeSeededRng(seed) {
    let t = seed >>> 0;
    return function () {
      t = (t + 0x6d2b79f5) >>> 0;
      let r = t;
      r = Math.imul(r ^ (r >>> 15), r | 1);
      r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function normalize(value) {
    return String(value || "").trim().toLowerCase();
  }

  function toMatchKey(value) {
    return normalize(value).replace(/[^a-z0-9]/g, "");
  }

  function parseJsonArrayFromText(text) {
    const raw = String(text || "");
    try {
      return JSON.parse(raw);
    } catch (_) {
      const start = raw.indexOf("[");
      const end = raw.lastIndexOf("]");
      if (start >= 0 && end > start) {
        return JSON.parse(raw.slice(start, end + 1));
      }
      throw _;
    }
  }

  const POS_SLUGS = [
    "noun",
    "verb",
    "adjective",
    "adverb",
    "preposition",
    "pronoun",
    "conjunction",
    "interjection",
  ];

  function normalizePartOfSpeechSlug(input) {
    const s = normalize(String(input || "")).replace(/[^a-z]/g, "");
    const alias = {
      noun: "noun",
      n: "noun",
      verb: "verb",
      v: "verb",
      adjective: "adjective",
      adj: "adjective",
      adverb: "adverb",
      adv: "adverb",
      preposition: "preposition",
      prep: "preposition",
      pronoun: "pronoun",
      pron: "pronoun",
      conjunction: "conjunction",
      conj: "conjunction",
      interjection: "interjection",
      int: "interjection",
      participle: "verb",
      gerund: "verb",
    };

    if (alias[s]) return alias[s];
    if (POS_SLUGS.includes(s)) return s;
    return "noun";
  }

  function partOfSpeechSlugs(raw) {
    if (Array.isArray(raw)) return raw.map((x) => normalizePartOfSpeechSlug(x));
    if (typeof raw === "string" && raw.trim()) return [normalizePartOfSpeechSlug(raw)];
    return [];
  }

  function primaryPosSlug(slugs) {
    return slugs.length ? slugs[0] : "noun";
  }

  function fillWebNodeInner(inner, wordText, slugs) {
    inner.className = "web-node-inner";
    const wordEl = document.createElement("span");
    const primary = primaryPosSlug(slugs);
    wordEl.className =
      "web-node-word pos-word pos-word--" +
      primary +
      (wordText === "?" ? " web-node-word--hidden" : "");
    wordEl.textContent = wordText;
    inner.appendChild(wordEl);
  }

  function renderRootIntoWeb() {
    if (!$webRoot || !level) return;
    const existingInner = $webRoot.querySelector(".web-node-inner");
    if (existingInner) {
      existingInner.innerHTML = "";
      fillWebNodeInner(existingInner, level.root || "?", []);
    } else {
      const inner = document.createElement("span");
      fillWebNodeInner(inner, level.root || "?", []);
      $webRoot.appendChild(inner);
    }
  }

  function invalidateLayoutCache() {
    layoutCache = null;
    layoutCacheLevelId = "";
  }

  /** Centre of web in viewBox / %-layout space (matches SVG circles). */
  const LAYOUT_CX = 50;
  const LAYOUT_CY = 50;

  /**
   * Layout constants for the symmetric polar-tree placement.
   * Words sit on concentric orbits around the spider:
   *   - Inner zone:  non-compound chain. Ring index = chain depth from root.
   *   - Outer zone:  compounds (and any descendants of compounds).
   *                  Ring index = maxInnerRing + 1 + chain depth within the
   *                  compound subtree, so the first compound sits one orbit
   *                  past the deepest non-compound and its derivatives push
   *                  outward from there.
   * A reserved wedge at the top (TOP_GAP) keeps the spider sprite uncluttered.
   */
  const R_INNER_MIN = 18;
  const R_OUTER_MAX = 41;
  const COMPOUND_GAP_BONUS = 2;
  const TOP_GAP = (40 * Math.PI) / 180;

  function computeWordLayout(derivatives, rootStr) {
    const rootNorm = normalize(rootStr);
    const byWord = Object.create(null);
    derivatives.forEach((item) => {
      byWord[normalize(item.word)] = item;
    });

    function resolveParentKey(item) {
      const wordNorm = normalize(item.word);
      const fromNorm = normalize(item.from);
      if (!fromNorm || fromNorm === wordNorm || fromNorm === rootNorm) return rootNorm;
      return byWord[fromNorm] ? fromNorm : rootNorm;
    }

    /** Single-parent tree: each child has exactly one parent, so cycles are impossible. */
    const parentOf = Object.create(null);
    const children = Object.create(null);
    children[rootNorm] = [];
    derivatives.forEach((item) => {
      const w = normalize(item.word);
      const p = resolveParentKey(item);
      parentOf[w] = p;
      if (!children[p]) children[p] = [];
      children[p].push(item);
    });
    Object.keys(children).forEach((k) => {
      children[k].sort((a, b) => normalize(a.word).localeCompare(normalize(b.word)));
    });

    /**
     * Outer zone = word is itself compound, OR its parent is in the outer
     * zone. Once the chain enters the outer zone it stays there, so a
     * compound's non-compound descendants still sit on outer rings.
     */
    const isOuter = Object.create(null);
    isOuter[rootNorm] = false;
    function markZone(nodeKey) {
      (children[nodeKey] || []).forEach((item) => {
        const w = normalize(item.word);
        isOuter[w] = isCompoundWord(item) || !!isOuter[nodeKey];
        markZone(w);
      });
    }
    markZone(rootNorm);

    /**
     * Per-zone chain depth.
     *   innerDepthOf[w]  = steps from root within the inner subgraph (root = 0).
     *   outerDepthOf[w]  = steps within the outer zone, where the FIRST outer
     *                      node in any chain has outerDepth 0; deeper compound
     *                      derivatives gain +1 per step.
     * Final ringIdx merges the two: inner uses innerDepth directly; outer
     * places everything past maxInnerRing.
     */
    const innerDepthOf = Object.create(null);
    const outerDepthOf = Object.create(null);
    innerDepthOf[rootNorm] = 0;
    function assignDepths(nodeKey) {
      (children[nodeKey] || []).forEach((item) => {
        const w = normalize(item.word);
        if (isOuter[w]) {
          outerDepthOf[w] = isOuter[nodeKey] ? (outerDepthOf[nodeKey] || 0) + 1 : 0;
        } else {
          innerDepthOf[w] = (innerDepthOf[nodeKey] || 0) + 1;
        }
        assignDepths(w);
      });
    }
    assignDepths(rootNorm);

    let maxInnerRing = 0;
    Object.keys(innerDepthOf).forEach((k) => {
      if (k === rootNorm) return;
      if (innerDepthOf[k] > maxInnerRing) maxInnerRing = innerDepthOf[k];
    });

    const ringIdx = Object.create(null);
    derivatives.forEach((item) => {
      const w = normalize(item.word);
      ringIdx[w] = isOuter[w]
        ? maxInnerRing + 1 + (outerDepthOf[w] || 0)
        : (innerDepthOf[w] || 1);
    });

    let totalRings = 0;
    derivatives.forEach((item) => {
      const r = ringIdx[normalize(item.word)] || 1;
      if (r > totalRings) totalRings = r;
    });
    if (totalRings < 1) totalRings = 1;

    /** Distribute totalRings evenly between R_INNER_MIN and R_OUTER_MAX. */
    const radii = new Array(totalRings + 1);
    radii[0] = 0;
    if (totalRings === 1) {
      radii[1] = (R_INNER_MIN + R_OUTER_MAX) / 2;
    } else {
      const span = R_OUTER_MAX - R_INNER_MIN;
      for (let i = 1; i <= totalRings; i++) {
        radii[i] = R_INNER_MIN + ((i - 1) * span) / (totalRings - 1);
      }
    }
    /** Tiny visual gap separating inner zone from the first compound ring. */
    if (maxInnerRing >= 1) {
      for (let i = maxInnerRing + 1; i <= totalRings; i++) {
        radii[i] = Math.min(R_OUTER_MAX, radii[i] + COMPOUND_GAP_BONUS);
      }
    }

    /**
     * Subtree-wedge angle assignment. Reserve TOP_GAP centred on -pi/2 so
     * the spider sprite has clear sky above. The remaining sweep is split
     * equally among root children; each non-root parent splits its
     * inherited wedge equally among its own children. Result: every
     * subtree owns a contiguous angular slice outward, parent-child
     * edges never cross other branches, and the layout is rotationally
     * symmetric in root-child count.
     */
    const angleByWord = Object.create(null);
    const sweepStart = -Math.PI / 2 + TOP_GAP / 2;
    const sweepEnd = sweepStart + (Math.PI * 2 - TOP_GAP);

    function assignWedge(nodeKey, startAngle, endAngle) {
      angleByWord[nodeKey] = (startAngle + endAngle) / 2;
      const kids = children[nodeKey] || [];
      if (!kids.length) return;
      const span = (endAngle - startAngle) / kids.length;
      kids.forEach((item, i) => {
        const w = normalize(item.word);
        assignWedge(w, startAngle + i * span, startAngle + (i + 1) * span);
      });
    }
    assignWedge(rootNorm, sweepStart, sweepEnd);

    /** Polar placement. Root is dead-centre; everything else on its orbit. */
    const pos = Object.create(null);
    pos[rootNorm] = { x: LAYOUT_CX, y: LAYOUT_CY };
    derivatives.forEach((item) => {
      const w = normalize(item.word);
      const r = radii[ringIdx[w] || 1] || R_INNER_MIN;
      const a = angleByWord[w];
      const angle = typeof a === "number" ? a : -Math.PI / 2;
      pos[w] = {
        x: LAYOUT_CX + Math.cos(angle) * r,
        y: LAYOUT_CY + Math.sin(angle) * r,
      };
    });

    return { pos, resolveParentKey, parentOf, depth: ringIdx };
  }

  function getLayout() {
    const id = level?.id || "";
    if (!layoutCache || layoutCacheLevelId !== id) {
      layoutCache = computeWordLayout(getDerivatives(), level.root);
      layoutCacheLevelId = id;
    }
    return layoutCache;
  }

  /**
   * Convert the CSS `--fly-lift` (in px) into viewBox-y units so branch lines
   * anchor at the fly's visual center, not the underlying node centroid. The
   * branch-lines SVG uses `preserveAspectRatio="none"`, so y is stretched
   * independently of x and 100 viewBox-y units == SVG element height in px.
   */
  function getFlyLiftViewBox() {
    const svg = $webBranchLines?.ownerSVGElement;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    if (!rect.height) return 0;
    const styles = getComputedStyle(svg);
    const liftRaw = styles.getPropertyValue("--fly-lift").trim();
    const liftPx = parseFloat(liftRaw) || 18;
    return (liftPx / rect.height) * 100;
  }

  function renderBranchLines(derivatives, layout) {
    if (!$webBranchLines) return;
    $webBranchLines.innerHTML = "";
    const rootKey = normalize(level?.root);
    const flyLiftVb = getFlyLiftViewBox();

    derivatives.forEach((item) => {
      const w = normalize(item.word);
      const parentKey = layout.resolveParentKey(item);
      /**
       * Compounds float free of the spider; only their own derivatives link
       * back to them. So skip the edge whenever a compound's parent is the
       * root, but keep every compound -> child edge.
       */
      if (parentKey === rootKey && isCompoundWord(item)) return;
      const p0 = layout.pos[parentKey];
      const p1 = layout.pos[w];
      if (!p0 || !p1) return;

      // Unfound endpoints render as flies translated up by `--fly-lift`; lift
      // the line endpoint to match so it actually meets the fly. The root and
      // any caught word sits at its centroid, so leave those untouched.
      const parentLifted =
        parentKey !== rootKey && !foundWords.has(parentKey);
      const childLifted = !foundWords.has(w);
      const y1 = parentLifted ? p0.y - flyLiftVb : p0.y;
      const y2 = childLifted ? p1.y - flyLiftVb : p1.y;

      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", String(p0.x));
      line.setAttribute("y1", String(y1));
      line.setAttribute("x2", String(p1.x));
      line.setAttribute("y2", String(y2));
      $webBranchLines.appendChild(line);
    });
  }

  /** Background spider web: 12 spokes, 4 spiral threads, scattered dewdrops. */
  function renderWebBackground() {
    if (!$webSpokes || !$webSpirals || !$webDew) return;

    $webSpokes.innerHTML = "";
    $webSpirals.innerHTML = "";
    $webDew.innerHTML = "";

    const SPOKE_COUNT = 12;
    const SPOKE_REACH = R_OUTER_MAX + 6;
    const seed = hashString(level?.id || "default");
    const rng = makeSeededRng(seed);

    /** Per-spoke angle, with a tiny seeded jitter so the web feels hand-spun. */
    const spokeAngles = [];
    for (let i = 0; i < SPOKE_COUNT; i++) {
      const base = -Math.PI / 2 + (i / SPOKE_COUNT) * Math.PI * 2;
      const jitter = (rng() - 0.5) * 0.08;
      spokeAngles.push(base + jitter);
    }

    spokeAngles.forEach((angle) => {
      const x2 = LAYOUT_CX + Math.cos(angle) * SPOKE_REACH;
      const y2 = LAYOUT_CY + Math.sin(angle) * SPOKE_REACH;
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", String(LAYOUT_CX));
      line.setAttribute("y1", String(LAYOUT_CY));
      line.setAttribute("x2", String(x2));
      line.setAttribute("y2", String(y2));
      $webSpokes.appendChild(line);
    });

    const spiralRadii = [12, 19, 27, 35, 42];
    spiralRadii.forEach((baseRadius, ringIdx) => {
      const points = [];
      for (let i = 0; i <= SPOKE_COUNT; i++) {
        const angle = spokeAngles[i % SPOKE_COUNT];
        const drift = (rng() - 0.5) * 1.6;
        const radius = baseRadius + drift;
        const x = LAYOUT_CX + Math.cos(angle) * radius;
        const y = LAYOUT_CY + Math.sin(angle) * radius;
        points.push(`${x.toFixed(2)},${y.toFixed(2)}`);
      }
      const polyline = document.createElementNS(SVG_NS, "polyline");
      polyline.setAttribute("points", points.join(" "));
      if (ringIdx >= spiralRadii.length - 1) {
        polyline.setAttribute("class", "web-spiral--outer");
      }
      $webSpirals.appendChild(polyline);
    });

    const DEW_COUNT = 14;
    for (let i = 0; i < DEW_COUNT; i++) {
      const ringIdx = Math.floor(rng() * spiralRadii.length);
      const baseRadius = spiralRadii[ringIdx];
      const segIdx = Math.floor(rng() * SPOKE_COUNT);
      const t = rng();
      const a0 = spokeAngles[segIdx];
      const a1 = spokeAngles[(segIdx + 1) % SPOKE_COUNT];
      let da = a1 - a0;
      if (da > Math.PI) da -= 2 * Math.PI;
      if (da < -Math.PI) da += 2 * Math.PI;
      const angle = a0 + da * t;
      const drift = (rng() - 0.5) * 1.4;
      const radius = baseRadius + drift;
      const cx = LAYOUT_CX + Math.cos(angle) * radius;
      const cy = LAYOUT_CY + Math.sin(angle) * radius;
      const r = 0.45 + rng() * 0.6;
      const drop = document.createElementNS(SVG_NS, "circle");
      drop.setAttribute("cx", cx.toFixed(2));
      drop.setAttribute("cy", cy.toFixed(2));
      drop.setAttribute("r", r.toFixed(2));
      $webDew.appendChild(drop);
    }
  }

  /** Map a derivative's attributes to the best matching fly sprite. */
  const FLY_SPRITES = {
    noun: "./fly_noun.png",
    verb: "./fly_verb.png",
    adjective: "./fly_adjective.png",
    adverb: "./fly_adverb.png",
    gerund: "./fly_gerund.png",
    past_participle: "./fly_past_participle.png",
    compound_noun: "./fly_compound_noun.png",
    compound_adjective: "./fly_compound_adjective.png",
  };

  function rawPrimaryPos(item) {
    const raw = Array.isArray(item?.pos) ? item.pos[0] : item?.pos;
    return normalize(String(raw || "")).replace(/[\s-]+/g, "_");
  }

  function isCompoundWord(item) {
    return normalize(item?.quality) === "compound";
  }

  function flyKindForItem(item) {
    const normalizedPos = primaryPosSlug(partOfSpeechSlugs(item?.pos));
    const rawPos = rawPrimaryPos(item);
    const isCompound = isCompoundWord(item);

    if (isCompound) {
      const compoundKey = `compound_${normalizedPos}`;
      if (FLY_SPRITES[compoundKey]) return compoundKey;
      return normalizedPos || "noun";
    }
    if (rawPos === "gerund") return "gerund";
    if (rawPos === "past_participle" || rawPos === "pastparticiple") return "past_participle";
    return normalizedPos || "noun";
  }

  function flySpriteForItem(item) {
    return FLY_SPRITES[flyKindForItem(item)] || FLY_SPRITES.noun;
  }

  function buildFlyElement(item) {
    const wrap = document.createElement("span");
    const kind = flyKindForItem(item);
    wrap.className = `fly fly--${kind}`;
    const h = hashString(item.word || "");
    const rotation = (h % 30) - 15;
    const jitterDelay = h % 1200;
    wrap.style.setProperty("--fly-rotation", `${rotation}deg`);
    wrap.style.setProperty("--jitter-delay", `${jitterDelay}ms`);

    const img = document.createElement("img");
    img.className = "fly__img";
    img.src = flySpriteForItem(item);
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.setAttribute("draggable", "false");

    wrap.appendChild(img);
    return wrap;
  }

  function setFeedback(message, tone) {
    $feedback.textContent = message;
    $feedback.className = `feedback${tone ? ` feedback--${tone}` : ""}`;
  }

  const $toastHost = document.getElementById("toast-host");
  let toastTimer = 0;

  function showToast(message, ms = 2200) {
    if (!$toastHost || !message) return;
    $toastHost.replaceChildren();
    const el = document.createElement("p");
    el.className = "toast";
    el.textContent = message;
    $toastHost.appendChild(el);
    requestAnimationFrame(() => el.classList.add("is-in"));
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      el.classList.add("is-out");
      el.classList.remove("is-in");
      window.setTimeout(() => {
        if (el.parentNode === $toastHost) el.remove();
      }, 220);
    }, ms);
  }

  async function ensureHubDictionaryLoaded() {
    const wp = window.WordProgress;
    if (!wp || typeof wp.loadDictionary !== "function") return;
    if (ensureHubDictionaryLoaded._promise) return ensureHubDictionaryLoaded._promise;
    ensureHubDictionaryLoaded._promise = wp.loadDictionary(DICTIONARY_SOURCES).catch(() => {
      /** Continue; definition helpers fall back until a retry. */
    });
    return ensureHubDictionaryLoaded._promise;
  }

  function normalizePosToken(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  function derivativePosList(item) {
    const raw = item?.pos;
    const parts = Array.isArray(raw) ? raw : raw ? [raw] : [];
    return parts.map(normalizePosToken).filter(Boolean);
  }

  function definitionTextForDerivative(item) {
    /** levels.json is the source of truth for definitions (formerly `hint`). */
    const fromLevel = item && typeof item.definition === "string" ? item.definition.trim() : "";
    if (fromLevel) return fromLevel;

    const wp = window.WordProgress;
    if (!wp || typeof wp.resolveEntry !== "function") return "";
    const entry = wp.resolveEntry(item.word);
    const senses = entry && Array.isArray(entry.senses) ? entry.senses : [];
    if (!senses.length) return "";

    const positions = derivativePosList(item);
    let sense = senses[0];
    if (positions.length) {
      const hit = senses.find((s) => positions.includes(normalizePosToken(s.pos)));
      if (hit) sense = hit;
    }

    const picked = String(sense.definition || "").trim();
    if (picked) return picked;
    return String(senses[0].definition || "").trim();
  }

  /** Shown after a catch / in summaries when the merged hub dictionary has no gloss yet. */
  function fallbackDerivativeDefinition(item) {
    const root = level?.root || "root";
    return `Word related to "${root}".`;
  }

  function displayDefinitionForDerivative(item) {
    const gloss = definitionTextForDerivative(item);
    if (gloss) return gloss;
    const fb = fallbackDerivativeDefinition(item);
    return fb || "Same root.";
  }

  function getDerivatives() {
    return Array.isArray(level?.derivatives) ? level.derivatives : [];
  }

  function updateScore() {
    const total = getDerivatives().length;
    const found = foundWords.size;
    if ($scoreText) {
      $scoreText.textContent = `${found} / ${total} caught`;
    }
    if ($scorePill) {
      const ratio = total > 0 ? found / total : 0;
      const empty = Math.max(0, Math.min(100, (1 - ratio) * 100));
      $scorePill.style.setProperty("--belly-empty", `${empty}%`);
    }
    updateRemainingUI();
  }

  function unlockWord(rawWord, options) {
    const wp = window.WordProgress;
    if (!wp || typeof wp.unlockWord !== "function") return;
    const opts = options && typeof options === "object" ? options : {};

    const result = wp.unlockWord({
      rawWord,
      sourceGame: "spider-web",
      levelId: level?.id || "orphan",
      allowUnknown: !!opts.allowUnknown,
      definition: typeof opts.definition === "string" ? opts.definition : "",
      topics: Array.isArray(opts.topics) ? opts.topics : ["general"],
    });

    const announce = opts.announceAchievements !== false;
    if (
      announce &&
      result?.newAchievements?.length &&
      typeof wp.showAchievementUnlocks === "function"
    ) {
      wp.showAchievementUnlocks(result.newAchievements);
    }
  }

  function buildClozeInput(item) {
    const input = document.createElement("input");
    const word = normalize(item.word);
    input.className = "cloze-input";
    input.type = "text";
    input.autocomplete = "off";
    input.autocorrect = "off";
    input.autocapitalize = "off";
    input.spellcheck = false;
    input.placeholder = "type word";
    input.dataset.word = word;
    input.dataset.matchKey = toMatchKey(item.word);
    input.setAttribute("aria-label", `Type the missing word for this sentence`);
    return input;
  }

  /**
   * Build a sentence node with `\bword\b` (case-insensitive) replaced by either
   * an inline answer input (pre-catch) or a POS-coloured word (post-catch).
   * Only the first pre-catch occurrence becomes an input; later occurrences
   * stay redacted so a repeated word does not create duplicate controls.
   */
  function buildSentenceFragment(sentence, item, slugs, reveal) {
    const frag = document.createDocumentFragment();
    const text = String(sentence || "");
    const target = String(item?.word || "").trim();
    if (!text || !target) {
      frag.appendChild(document.createTextNode(text));
      return frag;
    }
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b${escaped}\\b`, "gi");
    let lastIndex = 0;
    let match;
    let matched = false;
    let inputAdded = false;
    while ((match = re.exec(text)) !== null) {
      matched = true;
      if (match.index > lastIndex) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      if (reveal) {
        const slug = primaryPosSlug(slugs);
        const pill = document.createElement("span");
        pill.className = `cloze-reveal pos-word pos-word--${slug}`;
        pill.textContent = match[0];
        frag.appendChild(pill);
      } else if (!inputAdded) {
        frag.appendChild(buildClozeInput(item));
        inputAdded = true;
      } else {
        const blank = document.createElement("span");
        blank.className = "cloze-blank";
        blank.setAttribute("aria-label", "missing word");
        blank.textContent = "______";
        frag.appendChild(blank);
      }
      lastIndex = match.index + match[0].length;
      if (match[0].length === 0) re.lastIndex++;
    }
    if (lastIndex < text.length) {
      frag.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
    if (!matched) {
      frag.textContent = "";
      frag.appendChild(document.createTextNode(text));
      if (!reveal) {
        frag.appendChild(document.createTextNode(" "));
        frag.appendChild(buildClozeInput(item));
      }
    }
    return frag;
  }

  function renderFoundList() {
    const derivatives = getDerivatives();
    $foundList.innerHTML = "";

    derivatives.forEach((item) => {
      const word = normalize(item.word);
      const isFound = foundWords.has(word);
      const row = document.createElement("div");
      row.className = `found-item${isFound ? " found-item--found" : ""}`;
      row.dataset.word = word;

      const slugs = partOfSpeechSlugs(item.pos);
      const sentenceText = String(item.sentence || "").trim();

      const sentenceEl = document.createElement("p");
      sentenceEl.className = "found-sentence";
      if (sentenceText) {
        sentenceEl.appendChild(buildSentenceFragment(sentenceText, item, slugs, isFound));
      } else {
        sentenceEl.classList.add("found-sentence--empty");
        sentenceEl.appendChild(document.createTextNode("Sentence coming soon. "));
        if (!isFound) {
          sentenceEl.appendChild(buildClozeInput(item));
        }
      }
      row.appendChild(sentenceEl);

      const defEl = document.createElement("p");
      defEl.className = "found-definition" + (isFound ? "" : " found-definition--reserved");
      defEl.textContent = displayDefinitionForDerivative(item);
      if (!isFound) defEl.setAttribute("aria-hidden", "true");
      row.appendChild(defEl);

      if (!isFound) {
        const slot = document.createElement("div");
        slot.className = "hint-choices";
        slot.setAttribute("role", "group");
        slot.setAttribute("aria-label", "Two options");
        if (hintedWords.has(word)) {
          const pair = hintPairs[word];
          if (Array.isArray(pair) && pair.length >= 2) {
            pair.forEach((label) => {
              const btn = document.createElement("button");
              btn.type = "button";
              btn.className = "hint-choice";
              btn.textContent = label;
              btn.dataset.guess = label;
              btn.dataset.word = word;
              slot.appendChild(btn);
            });
          }
        }
        row.appendChild(slot);
      }

      $foundList.appendChild(row);
    });
  }

  function shuffleInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function pickFiftyFiftyPair(correctItem) {
    const correctWord = normalize(correctItem.word);
    const others = getDerivatives().filter((d) => normalize(d.word) !== correctWord);
    if (!others.length) return null;
    const unfoundOthers = others.filter((d) => !foundWords.has(normalize(d.word)));
    const pool = unfoundOthers.length ? unfoundOthers : others;
    const distractor = pool[Math.floor(Math.random() * pool.length)];
    return shuffleInPlace([correctItem.word, distractor.word]);
  }

  function getHintTargetItem() {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.classList.contains("cloze-input")) {
      const w = normalize(active.dataset.word);
      const hit = getDerivatives().find((d) => normalize(d.word) === w);
      if (hit && !foundWords.has(w)) return hit;
    }
    if (pinnedFlyWord && !foundWords.has(pinnedFlyWord)) {
      const hit = getDerivatives().find((d) => normalize(d.word) === pinnedFlyWord);
      if (hit) return hit;
    }
    return getUnfoundDerivatives().find((d) => !hintedWords.has(normalize(d.word))) || null;
  }

  function updateHintButton() {
    if (!$hintBtn) return;
    if (!level || getDerivatives().length < 2) {
      $hintBtn.disabled = true;
      return;
    }
    const remaining = getUnfoundDerivatives().filter((d) => !hintedWords.has(normalize(d.word)));
    $hintBtn.disabled = remaining.length === 0;
  }

  function useFiftyFiftyHint() {
    if (!$hintBtn || $hintBtn.disabled) return;
    const target = getHintTargetItem();
    if (!target) {
      setFeedback("Pick a blank first.", "muted");
      return;
    }
    const word = normalize(target.word);
    if (hintedWords.has(word)) {
      showToast("Already hinted.");
      return;
    }
    if (getDerivatives().length < 2) {
      setFeedback("Need another word for 50/50.", "muted");
      return;
    }

    hintedWords.add(word);
    hintPairs[word] = pickFiftyFiftyPair(target);
    if (!hintPairs[word]) {
      hintedWords.delete(word);
      setFeedback("Need another word for 50/50.", "muted");
      return;
    }
    hintUsed = true;
    if (pinnedFlyWord && pinnedFlyWord !== word) applyPinnedFly(pinnedFlyWord, false);
    pinnedFlyWord = word;
    render();
    revealSentenceForWord(word);
  }

  const REVEAL_STAGGER_MS = 90;
  const FLY_TO_SPIDER_MS = 750;

  function renderWeb() {
    const derivatives = getDerivatives();
    const layout = getLayout();
    renderWebBackground();
    renderBranchLines(derivatives, layout);

    const popTarget = animatePopForWord;
    animatePopForWord = null;
    const staggerList = revealStaggerForWords;

    $webNodes.innerHTML = "";

    derivatives.forEach((item) => {
      const word = normalize(item.word);
      const position = layout.pos[word];
      if (!position) return;

      const node = document.createElement("div");
      const found = foundWords.has(word);
      let cls = "web-node web-node--answer";
      if (found) cls += " web-node--found";

      let catchDelayMs = null;
      if (found && popTarget === word) {
        cls += " web-node--catching";
        catchDelayMs = 0;
      } else if (found && staggerList) {
        const idx = staggerList.indexOf(word);
        if (idx >= 0) {
          cls += " web-node--catching";
          catchDelayMs = idx * REVEAL_STAGGER_MS;
        }
      }

      node.className = cls;
      node.dataset.word = word;
      node.style.left = `${position.x}%`;
      node.style.top = `${position.y}%`;
      if (catchDelayMs !== null) {
        node.style.setProperty("--catch-delay", `${catchDelayMs}ms`);
      }

      if (!found || catchDelayMs !== null) {
        node.appendChild(buildFlyElement(item));
      }

      const inner = document.createElement("span");
      const wordShown = found ? item.word : "";
      fillWebNodeInner(inner, wordShown, partOfSpeechSlugs(item.pos));
      if (!found) {
        inner.style.display = "none";
      }
      node.appendChild(inner);

      $webNodes.appendChild(node);
    });

    setFlyTargetsForCatchingNodes();

    if (staggerList) {
      revealStaggerForWords = null;
    }
  }

  /**
   * Each `.web-node--catching` fly needs a translation vector toward the spider.
   * Measure DOM rects so the trajectory is exact regardless of card aspect.
   */
  function setFlyTargetsForCatchingNodes() {
    const catching = $webNodes ? $webNodes.querySelectorAll(".web-node--catching") : null;
    if (!catching || !catching.length) return;
    const spider = $webRoot ? $webRoot.querySelector(".web-spider") : null;
    const spiderTargetEl = spider || $webRoot;
    if (!spiderTargetEl) return;

    const targetRect = spiderTargetEl.getBoundingClientRect();
    if (targetRect.width < 4 || targetRect.height < 4) {
      requestAnimationFrame(setFlyTargetsForCatchingNodes);
      return;
    }
    /** Aim for the spider's mouth near the lower-center of the sprite. */
    const targetX = targetRect.left + targetRect.width / 2;
    const targetY = targetRect.top + targetRect.height * 0.88;

    catching.forEach((node) => {
      const r = node.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      node.style.setProperty("--fly-target-x", `${(targetX - cx).toFixed(2)}px`);
      node.style.setProperty("--fly-target-y", `${(targetY - cy).toFixed(2)}px`);
      node.classList.add("web-node--armed");
    });
  }

  function render() {
    if (!level) return;
    $rootWord.textContent = level.root;
    renderRootIntoWeb();
    updateScore();
    renderWeb();
    renderFoundList();
    updateGoalUI();
    updateStreakUI();
    if (pinnedFlyWord && foundWords.has(pinnedFlyWord)) {
      pinnedFlyWord = null;
    }
    if (pinnedFlyWord) applyPinnedFly(pinnedFlyWord, true);
    updateHintButton();
  }

  function disableSentenceInputs(disabled) {
    if (!$foundList) return;
    $foundList.querySelectorAll(".cloze-input").forEach((input) => {
      input.disabled = disabled;
    });
  }

  function focusInput() {
    const input = $foundList ? $foundList.querySelector(".cloze-input:not(:disabled)") : null;
    if (!(input instanceof HTMLInputElement)) return;
    try {
      input.focus({ preventScroll: true });
    } catch (_) {
      input.focus();
    }
  }

  function playMissAnimation() {
    const spider = $webRoot ? $webRoot.querySelector(".web-spider") : null;
    if (spider) {
      spider.classList.remove("is-lunging");
      void spider.offsetWidth;
      spider.classList.add("is-lunging");
      const onEnd = () => {
        spider.classList.remove("is-lunging");
        spider.removeEventListener("animationend", onEnd);
      };
      spider.addEventListener("animationend", onEnd);
    }

    if ($webCard) {
      $webCard.classList.remove("is-wobbling");
      void $webCard.offsetWidth;
      $webCard.classList.add("is-wobbling");
      const onEnd = () => {
        $webCard.classList.remove("is-wobbling");
        $webCard.removeEventListener("animationend", onEnd);
      };
      $webCard.addEventListener("animationend", onEnd);
    }

    /** Pick a random uncaught fly to buzz briefly. */
    const uncaught = Array.from(document.querySelectorAll(".web-node--answer:not(.web-node--found)"));
    if (uncaught.length) {
      const target = uncaught[Math.floor(Math.random() * uncaught.length)];
      target.classList.remove("web-node--buzzing");
      void target.offsetWidth;
      target.classList.add("web-node--buzzing");
      const onEnd = () => {
        target.classList.remove("web-node--buzzing");
        target.removeEventListener("animationend", onEnd);
      };
      target.addEventListener("animationend", onEnd);
    }
  }

  function getSpiderEl() {
    return $webRoot ? $webRoot.querySelector(".web-spider") : null;
  }

  function updatePatienceUI() {
    if ($patience) {
      const dots = $patience.querySelectorAll(".patience__dot");
      dots.forEach((dot, idx) => {
        dot.classList.toggle("is-spent", idx < wrongCount);
      });
      $patience.classList.toggle("is-empty", wrongCount >= MAX_WRONG);
    }
    const spider = getSpiderEl();
    if (spider) {
      spider.classList.remove("web-spider--anger-1", "web-spider--anger-2");
      if (wrongCount === 1) spider.classList.add("web-spider--anger-1");
      else if (wrongCount === 2) spider.classList.add("web-spider--anger-2");
    }
  }

  function triggerSpiderFlee() {
    const spider = getSpiderEl();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (spider) {
      const fleeDir = Math.random() < 0.5 ? -1 : 1;
      const fleeFromY = spider.classList.contains("is-angry-cover") ? "-22%" : "-65%";
      spider.style.setProperty("--flee-dir", String(fleeDir));
      spider.style.setProperty("--flee-from-y", fleeFromY);
      spider.classList.remove(
        "is-lunging",
        "is-chomping",
        "is-pulsing",
        "is-poked",
        "is-poked-again",
        "is-angry-cover",
        "web-spider--anger-1",
        "web-spider--anger-2"
      );
      void spider.offsetWidth;
      spider.classList.add("is-fleeing");
    }

    if ($webCard) {
      $webCard.classList.remove("is-wobbling");
      void $webCard.offsetWidth;
      $webCard.classList.add("is-wobbling");
      const onWobbleEnd = () => {
        $webCard.classList.remove("is-wobbling");
        $webCard.removeEventListener("animationend", onWobbleEnd);
      };
      $webCard.addEventListener("animationend", onWobbleEnd);
    }

    disableSentenceInputs(true);
    setFeedback("The spider lost patience and skittered away. Pick a new level to try again.", "error");

    const finishLose = () => showRoundSummary("lose");
    if (!spider || reducedMotion) {
      finishLose();
      return;
    }

    const onFleeEnd = (event) => {
      if (event.animationName !== "spiderFlee") return;
      spider.removeEventListener("animationend", onFleeEnd);
      finishLose();
    };
    spider.addEventListener("animationend", onFleeEnd);
  }

  /**
   * Poking the spider plays an angry recoil shake; after the shake it settles
   * low over the root capsule, body covering the root word, and stays there
   * sulking until the player lands a correct catch (which calls
   * `clearAngryCover`). Ignored while fleeing so the game-over pose stays put.
   */
  function playSpiderPoke() {
    const spider = getSpiderEl();
    if (!spider) return;
    if (spider.classList.contains("is-fleeing")) return;
    spider.classList.remove(
      "is-lunging",
      "is-chomping",
      "is-pulsing",
      "is-poked",
      "is-angry-cover",
      "web-spider--anger-1",
      "web-spider--anger-2"
    );
    void spider.offsetWidth;
    spider.classList.add("is-poked");
    const onEnd = () => {
      spider.classList.remove("is-poked");
      spider.removeEventListener("animationend", onEnd);
      // Settle into the lowered "covering the word" angry pose.
      spider.classList.add("is-angry-cover");
    };
    spider.addEventListener("animationend", onEnd);
  }

  /** Lift the angry-cover pose if it's active (e.g. on a correct catch). */
  function clearAngryCover() {
    const spider = getSpiderEl();
    if (!spider) return;
    if (!spider.classList.contains("is-angry-cover")) return;
    spider.classList.remove("is-angry-cover");
    // Restore the patience-driven anger filter, in case wrongs are banked.
    updatePatienceUI();
  }

  /** Fire a spider chomp animation (timed to match a fly's arrival). */
  function playSpiderChomp(delayMs) {
    const spider = $webRoot ? $webRoot.querySelector(".web-spider") : null;
    if (!spider) return;
    const trigger = () => {
      spider.classList.remove("is-chomping");
      void spider.offsetWidth;
      spider.classList.add("is-chomping");
      const onEnd = () => {
        spider.classList.remove("is-chomping");
        spider.removeEventListener("animationend", onEnd);
      };
      spider.addEventListener("animationend", onEnd);
    };
    if (delayMs > 0) {
      setTimeout(trigger, delayMs);
    } else {
      trigger();
    }
  }

  function handleCorrectGuess(item) {
    const word = normalize(item.word);
    foundWords.add(word);
    unlockWord(item.word, {
      allowUnknown: true,
      definition: definitionTextForDerivative(item) || fallbackDerivativeDefinition(item),
      topics: ["general"],
    });
    animatePopForWord = word;
    /** Each successful catch refills one patience point (min 0). */
    if (wrongCount > 0) {
      wrongCount = Math.max(0, wrongCount - 1);
    }
    streak += 1;
    if (streak > bestStreak) bestStreak = streak;
    // A correct catch placates the spider: lift it off the root word.
    clearAngryCover();
    render();
    updatePatienceUI();
    updateStreakUI();

    /** flyToSpider lasts 0.75s; chomp fires near its end (when the fly reaches the jaws). */
    playSpiderChomp(620);

    if (foundWords.size === getDerivatives().length) {
      setFeedback("Web complete! You caught every derivative.", "success");
      disableSentenceInputs(true);
      showRoundSummary("win");
      return;
    }

    setFeedback("");
    focusInput();
  }

  function handleWrongGuess() {
    streak = 0;
    updateStreakUI();
    wrongCount = Math.min(MAX_WRONG, wrongCount + 1);
    updatePatienceUI();
    if (wrongCount >= MAX_WRONG) {
      triggerSpiderFlee();
      return;
    }
    const remainingMisses = MAX_WRONG - wrongCount;
    const tail = remainingMisses === 1
      ? "One more miss and the spider runs."
      : `${remainingMisses} misses left before the spider gives up.`;
    /** Once they've caught at least one word, nudge toward the most common remaining POS. */
    let clue = "";
    if (foundWords.size > 0) {
      const pos = getSuggestedPosToTry();
      if (pos) clue = ` Try ${articleFor(pos)} ${pos}.`;
    }
    setFeedback(`Not in this root set.${clue} ${tail}`, "error");
    playMissAnimation();
    focusInput();
  }

  function submitSentenceGuess(input) {
    if (!level) return;
    if (!(input instanceof HTMLInputElement) || input.disabled) return;
    const guess = normalize(input.value);
    const guessKey = toMatchKey(guess);
    if (!guess) {
      setFeedback("Type the missing word in the sentence blank.", "muted");
      return;
    }

    if (guess === normalize(level.root)) {
      setFeedback("The root word is already in the center. Try a derivative.", "muted");
      focusInput();
      return;
    }

    const targetWord = normalize(input.dataset.word);
    const targetItem = getDerivatives().find((entry) => normalize(entry.word) === targetWord);
    if (!targetItem) return;

    const foundDerivative = getDerivatives().find(
      (entry) => normalize(entry.word) === guess || toMatchKey(entry.word) === guessKey
    );
    if (foundDerivative && foundWords.has(normalize(foundDerivative.word))) {
      setFeedback("Already caught. Try another branch.", "muted");
      input.value = "";
      focusInput();
      return;
    }

    const targetKey = toMatchKey(targetItem.word);
    if (normalize(targetItem.word) === guess || targetKey === guessKey) {
      handleCorrectGuess(targetItem);
      return;
    }

    const otherDerivative = getDerivatives().find(
      (entry) => normalize(entry.word) === guess || toMatchKey(entry.word) === guessKey
    );
    if (otherDerivative) {
      setFeedback(`"${otherDerivative.word}" belongs in another sentence. Try this blank's word.`, "muted");
      input.focus();
      input.select();
      return;
    }

    input.value = "";
    handleWrongGuess();
  }

  function getStoredLevelId() {
    try {
      return localStorage.getItem(LEVEL_STORAGE_KEY);
    } catch (_) {
      return null;
    }
  }

  function persistLevelId(id) {
    try {
      localStorage.setItem(LEVEL_STORAGE_KEY, id);
    } catch (_) {}
  }

  function getUnfoundDerivatives() {
    return getDerivatives().filter((d) => !foundWords.has(normalize(d.word)));
  }

  function articleFor(word) {
    return /^[aeiou]/i.test(String(word || "")) ? "an" : "a";
  }

  function getLevelGoalText() {
    if (!level) return "Catch all derivatives.";
    if (typeof level.goalText === "string" && level.goalText.trim()) {
      return level.goalText.trim();
    }
    const total = getDerivatives().length;
    const root = level.root || "the root";
    return `Catch all ${total} ${root} derivatives.`;
  }

  function updateGoalUI() {
    if ($goalText) $goalText.textContent = getLevelGoalText();
  }

  function updateRemainingUI() {
    if (!$remainingCount) return;
    const total = getDerivatives().length;
    const remaining = Math.max(0, total - foundWords.size);
    $remainingCount.textContent = String(remaining);
  }

  function updateStreakUI() {
    if (!$streakText || !$streakPill) return;
    const display = bestStreak >= 2
      ? `${streak} (best ${bestStreak})`
      : String(streak);
    $streakText.textContent = display;
    $streakPill.classList.toggle("is-hot", streak >= 3);
  }

  /** Most common POS among unfound derivatives, used for nudging miss feedback. */
  function getSuggestedPosToTry() {
    const remaining = getUnfoundDerivatives();
    if (!remaining.length) return null;
    const counts = Object.create(null);
    remaining.forEach((d) => {
      const slug = primaryPosSlug(partOfSpeechSlugs(d.pos));
      counts[slug] = (counts[slug] || 0) + 1;
    });
    let best = null;
    let bestN = 0;
    Object.keys(counts).forEach((k) => {
      if (counts[k] > bestN) {
        best = k;
        bestN = counts[k];
      }
    });
    return best;
  }

  function hideRoundSummary() {
    if ($roundSummary) {
      $roundSummary.hidden = true;
      $roundSummary.removeAttribute("data-tone");
    }
    if ($foundPanelNext) $foundPanelNext.hidden = true;
    if ($nextLevelBtn) $nextLevelBtn.hidden = true;
    summaryShown = false;
  }

  /** Build and show the post-level summary card. `outcome` is "win" or "lose". Next always lives below sentences. */
  function showRoundSummary(outcome) {
    if (!$roundSummary || !$roundSummaryText || !$foundPanelNext || !$nextLevelBtn) return;
    summaryShown = true;
    const total = getDerivatives().length;
    const caught = foundWords.size;
    const cleanCatch = outcome === "win" && wrongCount === 0 && !hintUsed;

    /** Clear remnants from earlier outcomes even when this round hides the summary card. */
    $roundSummary.querySelectorAll(".round-summary__badge, .round-summary__focus").forEach((el) => el.remove());
    const titleEl = $roundSummary.querySelector(".round-summary__title");

    {
      const title = outcome === "lose" ? "The spider gave up." : "Web complete!";
      $roundSummary.setAttribute("data-tone", outcome === "lose" ? "lose" : "win");
      if (titleEl) titleEl.textContent = title;

      const lines = [];
      lines.push(`${caught} / ${total} caught`);
      lines.push(`${wrongCount} miss${wrongCount === 1 ? "" : "es"}`);
      lines.push(`Best streak: ${bestStreak}`);
      $roundSummaryText.textContent = lines.join("  ·  ");

      if (cleanCatch) {
        const badge = document.createElement("span");
        badge.className = "round-summary__badge";
        badge.textContent = "Clean catch";
        $roundSummaryText.insertAdjacentElement("afterend", badge);
      }

      if (outcome === "lose") {
        const review = getUnfoundDerivatives()
          .slice()
          .sort((a, b) => String(b.word).length - String(a.word).length)
          .slice(0, 3);
        if (review.length) {
          const list = document.createElement("ul");
          list.className = "round-summary__focus";
          review.forEach((item) => {
            const li = document.createElement("li");
            li.innerHTML = `<b>${item.word}</b> - ${displayDefinitionForDerivative(item)}`;
            list.appendChild(li);
          });
          ($roundSummary.querySelector(".round-summary__badge") || $roundSummaryText).insertAdjacentElement("afterend", list);
        }
      }

      $roundSummary.hidden = false;
    }

    $foundPanelNext.hidden = false;
    $nextLevelBtn.hidden = false;
  }

  function goToNextLevel() {
    if (!levelsList.length) return;
    const nextIdx = (getCurrentLevelIndex() + 1) % levelsList.length;
    setActiveLevel(nextIdx);
  }

  function getCurrentLevelIndex() {
    if (!levelsList.length || !level) return 0;
    const currentId = level.id || "";
    const idx = levelsList.findIndex((l) => (l.id || "") === currentId);
    return idx >= 0 ? idx : 0;
  }

  function showScreen(id) {
    if (id === "screen-game") screenSwap?.showGame();
    else {
      // Keep the menu page aligned with the level you just left.
      if (levelsList.length && level) {
        menuPage = Math.floor(getCurrentLevelIndex() / MENU_PAGE_SIZE);
      }
      renderLevelMenu();
      screenSwap?.showMenu();
    }
  }

  function menuPageCount() {
    return Math.max(1, Math.ceil(levelsList.length / MENU_PAGE_SIZE));
  }

  function clampMenuPage(page) {
    return Math.max(0, Math.min(menuPageCount() - 1, page));
  }

  function updateMenuPageNav() {
    if (!$menuPageNav) return;
    const pages = menuPageCount();
    const show = levelsList.length > MENU_PAGE_SIZE;
    $menuPageNav.hidden = !show;
    if (!show) return;

    menuPage = clampMenuPage(menuPage);
    const start = menuPage * MENU_PAGE_SIZE + 1;
    const end = Math.min(levelsList.length, (menuPage + 1) * MENU_PAGE_SIZE);
    if ($menuPageLabel) $menuPageLabel.textContent = `${start}–${end}`;
    if ($menuPagePrev) $menuPagePrev.disabled = menuPage <= 0;
    if ($menuPageNext) $menuPageNext.disabled = menuPage >= pages - 1;
  }

  function setMenuPage(page) {
    menuPage = clampMenuPage(page);
    renderLevelMenu();
  }

  function renderLevelMenu() {
    if (!$levelGrid || !window.JournalLevelCards) return;
    updateMenuPageNav();

    const start = menuPage * MENU_PAGE_SIZE;
    const end = Math.min(levelsList.length, start + MENU_PAGE_SIZE);
    const frag = document.createDocumentFragment();

    for (let idx = start; idx < end; idx++) {
      const lvl = levelsList[idx];
      const root = lvl.root || `Level ${idx + 1}`;
      const title = lvl.title ? `: ${lvl.title}` : "";
      const card = JournalLevelCards.createCard({
        badge: idx + 1,
        label: root,
        modifier: "journal-photo--root",
        playOverlay: false,
        ariaLabel: `Play ${root}${title}`,
        onClick: () => startLevelFromMenu(idx),
      });
      frag.appendChild(card);
    }

    $levelGrid.replaceChildren(frag);
  }

  function startLevelFromMenu(idx) {
    setActiveLevel(idx);
    showScreen("screen-game");
  }

  function updateLevelNavigatorUI(idx) {
    const safeIdx = Math.max(0, Math.min(levelsList.length - 1, idx));
    const selected = levelsList[safeIdx];
    if ($levelNavLabel) {
      $levelNavLabel.textContent = selected?.root || `Level ${safeIdx + 1}`;
    }
    if ($levelPrevBtn) $levelPrevBtn.disabled = !levelsList.length;
    if ($levelNextBtn) $levelNextBtn.disabled = !levelsList.length;
  }

  function setActiveLevel(levelIdOrIndex) {
    if (!levelsList.length) return;

    invalidateLayoutCache();
    animatePopForWord = null;
    revealStaggerForWords = null;
    wrongCount = 0;
    streak = 0;
    bestStreak = 0;
    hintUsed = false;
    hintedWords = new Set();
    hintPairs = Object.create(null);
    summaryShown = false;
    pinnedFlyWord = null;
    hideRoundSummary();
    const spider = getSpiderEl();
    if (spider) {
      spider.classList.remove(
        "is-fleeing",
        "is-lunging",
        "is-chomping",
        "is-pulsing",
        "is-poked",
        "is-poked-again",
        "is-angry-cover",
        "web-spider--anger-1",
        "web-spider--anger-2"
      );
      spider.style.removeProperty("--flee-dir");
      spider.style.removeProperty("--flee-from-y");
    }

    let idx =
      typeof levelIdOrIndex === "number"
        ? levelIdOrIndex
        : levelsList.findIndex((l) => (l.id || "") === levelIdOrIndex);
    if (idx < 0) idx = 0;
    if (idx >= levelsList.length) idx = 0;

    const lvl = levelsList[idx];
    level = lvl;
    foundWords = new Set();
    persistLevelId(lvl.id || String(idx));
    updateLevelNavigatorUI(idx);

    setFeedback("", null);
    render();
    updateStreakUI();
    updatePatienceUI();
  }

  function showLoadError() {
    $menuLoadError?.classList.remove("hidden");
    if ($levelGrid) $levelGrid.innerHTML = "";
    $rootWord.textContent = "-";
    if ($webRoot) {
      const inner = $webRoot.querySelector(".web-node-inner");
      if (inner) inner.textContent = "-";
    }
    if ($webBranchLines) $webBranchLines.innerHTML = "";
    disableSentenceInputs(true);
    $hintBtn && ($hintBtn.disabled = true);
    if ($levelPrevBtn) $levelPrevBtn.disabled = true;
    if ($levelNextBtn) $levelNextBtn.disabled = true;
    setFeedback("Could not load the Spider Web level.", "error");
  }

  async function init() {
    try {
      await ensureHubDictionaryLoaded();
      const levelsResponse = await fetch("./levels.json");
      if (!levelsResponse.ok) throw new Error(`HTTP ${levelsResponse.status}`);
      const levelsText = await levelsResponse.text();
      const raw = parseJsonArrayFromText(levelsText);
      levelsList = Array.isArray(raw)
        ? raw.filter((entry) => entry && typeof entry.root === "string" && entry.root.trim())
        : [];

      if (!levelsList.length) throw new Error("No levels in levels.json");
      $menuLoadError?.classList.add("hidden");
      menuPage = 0;
      showScreen("screen-menu");
    } catch (error) {
      console.error(error);
      showLoadError();
    }
  }

  if ($levelPrevBtn) {
    $levelPrevBtn.addEventListener("click", () => {
      if (!levelsList.length || !level) return;
      const prevIdx = (getCurrentLevelIndex() - 1 + levelsList.length) % levelsList.length;
      setActiveLevel(prevIdx);
    });
  }
  if ($levelNextBtn) {
    $levelNextBtn.addEventListener("click", goToNextLevel);
  }
  if ($menuPagePrev) {
    $menuPagePrev.addEventListener("click", () => setMenuPage(menuPage - 1));
  }
  if ($menuPageNext) {
    $menuPageNext.addEventListener("click", () => setMenuPage(menuPage + 1));
  }
  if ($backToMenu) {
    $backToMenu.addEventListener("click", () => showScreen("screen-menu"));
  }
  if ($nextLevelBtn) {
    $nextLevelBtn.addEventListener("click", goToNextLevel);
  }
  $hintBtn?.addEventListener("click", useFiftyFiftyHint);

  // Click/tap on the spider sprite to poke it. The sprite lives inside the
  // static root node so we attach once on startup; clicks outside the sprite
  // (e.g. on the root word capsule) are ignored.
  if ($webRoot) {
    $webRoot.addEventListener("click", (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest(".web-spider")) {
        playSpiderPoke();
      }
    });
  }
  if ($foundList) {
    $foundList.addEventListener("keydown", (event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || !input.classList.contains("cloze-input")) return;
      if (event.key === "Enter") {
        event.preventDefault();
        submitSentenceGuess(input);
      }
    });
    $foundList.addEventListener("click", (event) => {
      const btn = event.target instanceof Element ? event.target.closest(".hint-choice") : null;
      if (!(btn instanceof HTMLButtonElement)) return;
      const guess = btn.dataset.guess;
      const word = normalize(btn.dataset.word);
      if (!guess || !word) return;
      const input = $foundList.querySelector(`.cloze-input[data-word="${word}"]`);
      if (!(input instanceof HTMLInputElement) || input.disabled) return;
      input.value = guess;
      submitSentenceGuess(input);
    });
  }

  /**
   * Bidirectional hover/focus link between a fly node and its sentence row,
   * keyed on data-word. Hovering a fly highlights the matching sentence so
   * the player can map fly -> word-formation logic visually, and vice versa.
   * Clicking a fly pins it (stays big) and scrolls its sentence into view.
   */
  function setLinkedHighlight(word, on) {
    if (!word) return;
    const safeWord = String(word).replace(/"/g, '\\"');
    if ($webNodes) {
      $webNodes
        .querySelectorAll(`.web-node--answer[data-word="${safeWord}"]`)
        .forEach((el) => el.classList.toggle("is-fly-active", on));
    }
    if ($foundList) {
      $foundList
        .querySelectorAll(`.found-item[data-word="${safeWord}"]`)
        .forEach((el) => el.classList.toggle("is-sentence-active", on));
    }
  }

  function applyPinnedFly(word, on) {
    if (!word) return;
    const safeWord = String(word).replace(/"/g, '\\"');
    if ($webNodes) {
      $webNodes
        .querySelectorAll(`.web-node--answer[data-word="${safeWord}"]`)
        .forEach((el) => el.classList.toggle("is-fly-pinned", on));
    }
    if ($foundList) {
      $foundList
        .querySelectorAll(`.found-item[data-word="${safeWord}"]`)
        .forEach((el) => el.classList.toggle("is-sentence-pinned", on));
    }
  }

  function clearPinnedFly() {
    if (!pinnedFlyWord) return;
    applyPinnedFly(pinnedFlyWord, false);
    pinnedFlyWord = null;
  }

  function revealSentenceForWord(word) {
    if (!$foundList || !word) return;
    const safeWord = String(word).replace(/"/g, '\\"');
    const row = $foundList.querySelector(`.found-item[data-word="${safeWord}"]`);
    if (!(row instanceof HTMLElement)) return;
    row.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const input = row.querySelector(".cloze-input:not(:disabled)");
    if (input instanceof HTMLInputElement) {
      try {
        input.focus({ preventScroll: true });
      } catch (_) {
        input.focus();
      }
    }
  }

  function pinFly(word) {
    if (!word || foundWords.has(word)) return;
    if (pinnedFlyWord === word) {
      clearPinnedFly();
      return;
    }
    if (pinnedFlyWord) applyPinnedFly(pinnedFlyWord, false);
    pinnedFlyWord = word;
    applyPinnedFly(word, true);
    revealSentenceForWord(word);
  }

  function closestLinkedTarget(event, selector) {
    return event.target instanceof Element ? event.target.closest(selector) : null;
  }

  /**
   * Delegated enter: activates the link when the cursor enters a target. Skips
   * intra-element traversal (mouseover bubbling) by ignoring events whose
   * relatedTarget already lives inside the same target node.
   */
  function bindLinkedEnter(host, selector) {
    if (!host) return;
    host.addEventListener("mouseover", (event) => {
      const node = closestLinkedTarget(event, selector);
      if (!node) return;
      const related = event.relatedTarget instanceof Element ? event.relatedTarget : null;
      if (related && node.contains(related)) return;
      const w = node.dataset ? node.dataset.word : null;
      if (w) setLinkedHighlight(w, true);
    });
    host.addEventListener("mouseout", (event) => {
      const node = closestLinkedTarget(event, selector);
      if (!node) return;
      const related = event.relatedTarget instanceof Element ? event.relatedTarget : null;
      if (related && node.contains(related)) return;
      const w = node.dataset ? node.dataset.word : null;
      if (w) setLinkedHighlight(w, false);
    });
    host.addEventListener("focusin", (event) => {
      const node = closestLinkedTarget(event, selector);
      const w = node && node.dataset ? node.dataset.word : null;
      if (w) setLinkedHighlight(w, true);
    });
    host.addEventListener("focusout", (event) => {
      const node = closestLinkedTarget(event, selector);
      const w = node && node.dataset ? node.dataset.word : null;
      if (w) setLinkedHighlight(w, false);
    });
  }

  bindLinkedEnter($webNodes, ".web-node--answer");
  bindLinkedEnter($foundList, ".found-item");

  if ($webNodes) {
    $webNodes.addEventListener("click", (event) => {
      const node = closestLinkedTarget(event, ".web-node--answer:not(.web-node--found)");
      if (!node) return;
      const w = node.dataset ? node.dataset.word : null;
      if (w) pinFly(w);
    });
  }

  init();
})();
