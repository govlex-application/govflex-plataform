// R² Solutions Group – Tech & Consulting
// Dicas guiadas em balão para o primeiro contato com cada ferramenta e campo.
const MARGIN = 12;
const GAP = 14;

function isVisible(el) {
  if (!el || !el.isConnected) return false;
  if (el.closest("[hidden], .oculto")) return false;
  const style = getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function readSeen(key) {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeSeen(key) {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // Modo privado ou armazenamento bloqueado.
  }
}

export function createTour({ storageKey, steps }) {
  let open = false;
  let index = 0;
  let activeEl = null;
  let activeStepId = null;
  let returnFocusEl = null;
  let rafId = 0;

  const bubble = document.createElement("aside");
  bubble.className = "tour-bubble";
  bubble.setAttribute("role", "region");
  bubble.setAttribute("aria-label", "Dicas da página");
  bubble.setAttribute("aria-labelledby", "tourTitle");
  bubble.setAttribute("aria-describedby", "tourBody");
  bubble.hidden = true;
  bubble.innerHTML = `
    <span class="tour-arrow" aria-hidden="true"></span>
    <div class="tour-head">
      <span class="tour-step" id="tourStep"></span>
      <button type="button" class="tour-close" aria-label="Fechar dicas">×</button>
    </div>
    <h3 class="tour-title" id="tourTitle"></h3>
    <p class="tour-body" id="tourBody"></p>
    <div class="tour-foot">
      <button type="button" class="tour-skip">Pular</button>
      <div class="tour-nav">
        <button type="button" class="tour-prev">Anterior</button>
        <button type="button" class="tour-next">Próximo</button>
      </div>
    </div>
  `;
  document.body.appendChild(bubble);

  const elStep = bubble.querySelector("#tourStep");
  const elTitle = bubble.querySelector("#tourTitle");
  const elBody = bubble.querySelector("#tourBody");
  const btnClose = bubble.querySelector(".tour-close");
  const btnSkip = bubble.querySelector(".tour-skip");
  const btnPrev = bubble.querySelector(".tour-prev");
  const btnNext = bubble.querySelector(".tour-next");

  function available() {
    return steps
      .map((step) => ({ step, el: document.querySelector(step.selector) }))
      .filter(({ el }) => isVisible(el));
  }

  function clearHighlight() {
    if (activeEl) {
      activeEl.classList.remove("tour-target");
      activeEl = null;
    }
  }

  function place(target, preferred = "right") {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const tr = target.getBoundingClientRect();
    const br = bubble.getBoundingClientRect();
    const bw = br.width || Math.min(336, vw - MARGIN * 2);
    const bh = br.height || 170;

    const fits = {
      right: vw - tr.right - GAP - MARGIN >= bw,
      left: tr.left - GAP - MARGIN >= bw,
      bottom: vh - tr.bottom - GAP - MARGIN >= bh,
      top: tr.top - GAP - MARGIN >= bh,
    };

    const order =
      vw <= 850
        ? ["bottom", "top", "right", "left"]
        : [
            preferred,
            ...["right", "bottom", "top", "left"].filter((s) => s !== preferred),
          ];

    const side = order.find((s) => fits[s]) || (vw <= 850 ? "bottom" : order[0]);
    let top = MARGIN;
    let left = MARGIN;

    if (side === "right") {
      left = tr.right + GAP;
      top = tr.top + tr.height / 2 - bh / 2;
    } else if (side === "left") {
      left = tr.left - GAP - bw;
      top = tr.top + tr.height / 2 - bh / 2;
    } else if (side === "bottom") {
      left = tr.left + tr.width / 2 - bw / 2;
      top = tr.bottom + GAP;
    } else {
      left = tr.left + tr.width / 2 - bw / 2;
      top = tr.top - GAP - bh;
    }

    const clampedLeft = Math.max(MARGIN, Math.min(left, vw - bw - MARGIN));
    const clampedTop = Math.max(MARGIN, Math.min(top, vh - bh - MARGIN));
    const offscreen =
      tr.bottom < MARGIN || tr.top > vh - MARGIN || tr.right < MARGIN || tr.left > vw - MARGIN;

    bubble.dataset.side = offscreen ? "none" : side;
    bubble.style.left = `${Math.round(clampedLeft)}px`;
    bubble.style.top = `${Math.round(clampedTop)}px`;

    if (side === "right" || side === "left") {
      const targetMidY = tr.top + tr.height / 2;
      const arrowY = Math.max(18, Math.min(targetMidY - clampedTop - 6, bh - 26));
      bubble.style.setProperty("--arrow-pos", `${Math.round(arrowY)}px`);
    } else {
      const targetMidX = tr.left + tr.width / 2;
      const arrowX = Math.max(18, Math.min(targetMidX - clampedLeft - 6, bw - 26));
      bubble.style.setProperty("--arrow-pos", `${Math.round(arrowX)}px`);
    }
  }

  function render(scrollIntoView = false) {
    if (!open) return;
    const list = available();
    if (!list.length) {
      stop(false);
      return;
    }
    if (index >= list.length) index = list.length - 1;
    if (index < 0) index = 0;

    const { step, el } = list[index];
    clearHighlight();
    activeEl = el;
    activeStepId = step.id;
    activeEl.classList.add("tour-target");

    elStep.textContent = `Dica ${index + 1} de ${list.length}`;
    elTitle.textContent = step.title;
    elBody.textContent = step.text;
    btnPrev.hidden = index === 0;
    btnNext.textContent = index === list.length - 1 ? "Concluir" : "Próximo";
    bubble.hidden = false;

    if (scrollIntoView) {
      const rect = el.getBoundingClientRect();
      const outOfView =
        rect.top < 24 || rect.bottom > window.innerHeight - 24;
      if (outOfView) {
        el.scrollIntoView({
          block: rect.height > window.innerHeight * 0.55 ? "start" : "center",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "auto"
            : "smooth",
        });
      }
    }

    place(el, step.placement || "right");
  }

  function scheduleReposition() {
    if (!open) return;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      if (!open) return;
      const list = available();
      if (!list.length) {
        stop(false);
        return;
      }
      const kept = activeStepId
        ? list.findIndex(({ step }) => step.id === activeStepId)
        : -1;
      if (kept !== -1) index = kept;
      else if (index >= list.length) index = list.length - 1;
      const { step, el } = list[index];
      const stepLabel = `Dica ${index + 1} de ${list.length}`;
      if (el !== activeEl || elStep.textContent !== stepLabel) {
        render(false);
      } else {
        place(el, step.placement || "right");
      }
    });
  }

  function onKeyDown(e) {
    if (!open) return;
    if (e.key === "Escape") {
      if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
      stop(true);
      return;
    }
    if (bubble.contains(document.activeElement)) {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        prev();
      }
    }
  }

  function next() {
    const list = available();
    const kept = activeStepId
      ? list.findIndex(({ step }) => step.id === activeStepId)
      : -1;
    if (kept !== -1) index = kept;
    if (index >= list.length - 1) {
      stop(true);
    } else {
      index += 1;
      render(true);
    }
  }

  function prev() {
    const list = available();
    const kept = activeStepId
      ? list.findIndex(({ step }) => step.id === activeStepId)
      : -1;
    if (kept !== -1) index = kept;
    if (index > 0) {
      index -= 1;
      render(true);
    }
  }

  function start(force = false) {
    if (!force && readSeen(storageKey)) return false;
    const list = available();
    if (!list.length) return false;
    index = 0;
    open = true;
    window.addEventListener("resize", scheduleReposition, { passive: true });
    window.addEventListener("scroll", scheduleReposition, { passive: true });
    document.addEventListener("keydown", onKeyDown);
    render(true);
    if (force) {
      returnFocusEl =
        document.activeElement instanceof HTMLElement &&
        !bubble.contains(document.activeElement)
          ? document.activeElement
          : null;
      btnNext.focus({ preventScroll: true });
    }
    return true;
  }

  function stop(markSeen = false) {
    if (markSeen) writeSeen(storageKey);
    const shouldRestoreFocus =
      returnFocusEl &&
      (bubble.contains(document.activeElement) ||
        document.activeElement === document.body);
    const focusTarget = shouldRestoreFocus ? returnFocusEl : null;
    open = false;
    activeStepId = null;
    returnFocusEl = null;
    clearHighlight();
    bubble.hidden = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    window.removeEventListener("resize", scheduleReposition);
    window.removeEventListener("scroll", scheduleReposition);
    document.removeEventListener("keydown", onKeyDown);
    if (focusTarget && isVisible(focusTarget)) {
      focusTarget.focus();
    }
  }

  function refresh() {
    if (!open) return;
    scheduleReposition();
  }

  btnClose.addEventListener("click", () => stop(true));
  btnSkip.addEventListener("click", () => stop(true));
  btnPrev.addEventListener("click", prev);
  btnNext.addEventListener("click", next);

  return {
    start,
    stop,
    refresh,
    isOpen: () => open,
  };
}
