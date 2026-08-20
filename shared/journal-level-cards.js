/**
 * Moodboard-style taped journal level cards for game menus.
 */
(function () {
  "use strict";

  const escapeHtml = (str) =>
  window.GameUtils?.escapeHtml
    ? window.GameUtils.escapeHtml(str)
    : String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function createTape() {
    const tape = document.createElement("span");
    tape.className = "journal-photo__tape";
    tape.setAttribute("aria-hidden", "true");
    return tape;
  }

  function createPlayOverlay() {
    const play = document.createElement("span");
    play.className = "journal-photo__play";
    play.setAttribute("aria-hidden", "true");
    play.textContent = "Play";
    return play;
  }

  function createBadge(text) {
    const badge = document.createElement("span");
    badge.className = "level-card-badge";
    badge.textContent = String(text ?? "");
    return badge;
  }

  function createImageContent(src) {
    const img = document.createElement("img");
    img.className = "level-card-thumb";
    img.src = src;
    img.alt = "";
    img.loading = "lazy";
    img.onerror = () => {
      img.onerror = null;
      const ph = document.createElement("div");
      ph.className = "level-card-thumb-placeholder";
      ph.setAttribute("aria-hidden", "true");
      img.replaceWith(ph);
    };
    return img;
  }

  function createLabelContent(label) {
    const text = document.createElement("div");
    text.className = "level-card-text";
    const labelEl = document.createElement("span");
    labelEl.className = "level-card-text__label";
    labelEl.textContent = label;
    text.appendChild(labelEl);
    return text;
  }

  function createPairContent(pair) {
    const wrap = document.createElement("div");
    wrap.className = "level-card-pair";
    if (pair.phrase) wrap.classList.add("level-card-pair--phrase");

    const words = document.createElement("div");
    words.className = "level-card-pair__words";

    if (pair.start != null && pair.start !== "") {
      const start = document.createElement("span");
      start.className = "level-card-pair__word level-card-pair__word--start";
      start.textContent = pair.start;
      words.appendChild(start);
    }

    if (pair.end != null && pair.end !== "") {
      const arrow = document.createElement("span");
      arrow.className = "level-card-pair__arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "→";
      words.appendChild(arrow);

      const end = document.createElement("span");
      end.className = "level-card-pair__word level-card-pair__word--goal";
      end.textContent = pair.end;
      words.appendChild(end);
    }

    wrap.appendChild(words);

    if (pair.metaHtml) {
      const meta = document.createElement("div");
      meta.className = "level-card-pair__meta";
      if (pair.metaAriaLabel) meta.setAttribute("aria-label", pair.metaAriaLabel);
      meta.innerHTML = pair.metaHtml;
      wrap.appendChild(meta);
    }

    return wrap;
  }

  /**
   * @param {object} opts
   * @param {string|number} opts.badge - Shown below the card as #N
   * @param {string} opts.ariaLabel
   * @param {() => void} [opts.onClick]
   * @param {string} [opts.image] - Thumbnail src
   * @param {boolean} [opts.blurPreview] - Blur thumb until hover (commons)
   * @param {string} [opts.label] - Text inside the frame
   * @param {string} [opts.modifier] - Extra class on the card button
   * @param {string} [opts.footerHtml] - HTML in the bottom white strip below the frame
   * @param {string} [opts.footerAriaLabel]
   * @param {boolean} [opts.playOverlay=true] - Show "Play" hover overlay
   * @param {{ start?: string, end?: string, phrase?: boolean, metaHtml?: string, metaAriaLabel?: string }} [opts.pair]
   */
  function createCard(opts) {
    const card = document.createElement("button");
    card.type = "button";

    let className = "level-card level-card--compact journal-photo";
    if (opts.blurPreview) className += " journal-photo--blur-preview";
    if (opts.modifier) className += ` ${opts.modifier}`;
    card.className = className;

    if (opts.ariaLabel) card.setAttribute("aria-label", opts.ariaLabel);

    const frame = document.createElement("div");
    frame.className = "level-card-thumb-wrap journal-photo__frame";

    if (opts.image) {
      frame.appendChild(createImageContent(opts.image));
    } else if (opts.label != null) {
      frame.appendChild(createLabelContent(opts.label));
    } else if (opts.pair) {
      frame.appendChild(createPairContent(opts.pair));
    }

    if (opts.playOverlay !== false) {
      frame.append(createPlayOverlay());
    }

    if (opts.footerHtml) {
      const footer = document.createElement("div");
      footer.className = "level-card-footer";
      if (opts.badge != null) footer.appendChild(createBadge(opts.badge));
      const meta = document.createElement("div");
      meta.className = "level-card-footer__meta";
      if (opts.footerAriaLabel) meta.setAttribute("aria-label", opts.footerAriaLabel);
      meta.innerHTML = opts.footerHtml;
      footer.appendChild(meta);
      card.append(createTape(), frame, footer);
    } else {
      frame.append(createBadge(opts.badge));
      card.append(createTape(), frame);
    }

    if (typeof opts.onClick === "function") {
      card.addEventListener("click", opts.onClick);
    }

    return card;
  }

  window.JournalLevelCards = {
    createCard,
    escapeHtml,
  };
})();
