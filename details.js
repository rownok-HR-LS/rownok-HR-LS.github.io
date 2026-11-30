// Hands-on sections after the film: MEPPS map (drag or press the RR mark), five-layer table + 3D stack,
// hiring board (drag by the grip, or arrow keys), request inbox. Independent of film.js.
// Built per the frontend-component-build and micro-interaction skills: real buttons, keyboard paths for
// every drag, live regions for changing numbers, 100-250ms transform/opacity motion, instant press feedback.
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tween = (from, to, ms, fn) => {
    if (reduced) { fn(to); return; }
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      fn(from + (to - from) * (1 - Math.pow(1 - t, 3)));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  // one polite live region for announcements (drag results etc.)
  const live = document.createElement("p");
  live.setAttribute("aria-live", "polite");
  live.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap";
  document.body.appendChild(live);
  const say = (msg) => { live.textContent = ""; requestAnimationFrame(() => (live.textContent = msg)); };

  /* ---------- header: mark "Hands-on" as current while these sections are on screen ---------- */
  const handsLink = $('.links a[href="#hands-on"]'), hands = $("#hands-on");
  if (handsLink && hands) new IntersectionObserver(([e]) => handsLink.setAttribute("aria-current", String(e.isIntersecting)), { rootMargin: "-40% 0px -40% 0px" }).observe(hands);

  /* ---------- MEPPS map ---------- */
  const map = $("[data-map]");
  if (map) {
    const svg = $(".edges", map);
    const mark = $("[data-mark]");
    const text = $("#console-text");
    const disputesEl = $("[data-disputes]"), settledEl = $("[data-settled]"), resetBtn = $("[data-reset]");
    const EDGES = [["late", "log"], ["deadline", "log"], ["helped", "log"], ["log", "review"], ["review", "finance"], ["finance", "reward"], ["finance", "deduction"], ["finance", "closed"]];
    const node = (n) => $(`[data-n="${n}"]`, map);
    $$(".mcol", map).forEach((c, i) => $$(".node", c).forEach((n) => n.style.setProperty("--col", i)));
    const NS = "http://www.w3.org/2000/svg";
    const draw = () => {
      const m = map.getBoundingClientRect();
      svg.setAttribute("viewBox", `0 0 ${m.width} ${m.height}`);
      svg.textContent = "";
      EDGES.forEach(([a, b]) => {
        const A = node(a).getBoundingClientRect(), B = node(b).getBoundingClientRect();
        let d;
        if (B.left > A.right - 4) {                       // columns side by side: left → right
          const x1 = A.right - m.left, y1 = A.top + A.height / 2 - m.top, x2 = B.left - m.left, y2 = B.top + B.height / 2 - m.top, dx = (x2 - x1) * 0.5;
          d = `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
        } else {                                          // stacked (phones): top → bottom
          const x1 = A.left + A.width / 2 - m.left, y1 = A.bottom - m.top, x2 = B.left + B.width / 2 - m.left, y2 = B.top - m.top, dy = (y2 - y1) * 0.5;
          d = `M${x1},${y1} C${x1},${y1 + dy} ${x2},${y2 - dy} ${x2},${y2}`;
        }
        ["base", "flow"].forEach((cls) => { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); p.setAttribute("class", cls); svg.appendChild(p); });
      });
    };
    new ResizeObserver(draw).observe(map);
    if (document.fonts) document.fonts.ready.then(draw);

    const OFF = text.innerHTML;
    let on = false;
    const setOn = (v) => {
      if (v === on) return;
      on = v;
      map.classList.toggle("on", on);
      mark.setAttribute("aria-pressed", String(on));
      resetBtn.hidden = !on;
      if (on) {
        text.innerHTML = "<b>MEPPS is on.</b> Every late check-in, missed deadline and helping hand is logged as points, reviewed at month end and applied by finance. Disputes settle against the written rules.";
        tween(3, 0, 1200, (x) => (disputesEl.textContent = Math.round(x)));
        tween(0, 3, 1200, (x) => (settledEl.textContent = Math.round(x)));
      } else {
        text.innerHTML = OFF;
        disputesEl.textContent = "3";
        settledEl.textContent = "0";
      }
    };
    resetBtn.addEventListener("click", () => { setOn(false); mark.focus(); });

    // drag the mark onto the map; a plain press toggles it (keyboard: Enter / Space)
    let drag = null;
    mark.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      mark.setPointerCapture(e.pointerId);
    });
    mark.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      if (!drag.moved) { drag.moved = true; mark.classList.add("dragging"); mark.classList.remove("returning"); }
      mark.style.transform = `translate(${dx}px, ${dy}px) rotate(${Math.max(-8, Math.min(8, dx * 0.04)).toFixed(1)}deg) scale(1.06)`;
      const r = map.getBoundingClientRect();
      map.classList.toggle("drop-ready", e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom);
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const wasDrag = drag.moved, overMap = map.classList.contains("drop-ready");
      drag = null;
      mark.classList.remove("dragging");
      map.classList.remove("drop-ready");
      mark.classList.add("returning");
      mark.style.transform = "";
      if (wasDrag) {
        mark.dataset.skipClick = "1";
        if (overMap) setOn(true);
      }
    };
    mark.addEventListener("pointerup", end);
    mark.addEventListener("pointercancel", end);
    mark.addEventListener("click", () => {
      if (mark.dataset.skipClick) { delete mark.dataset.skipClick; return; }
      setOn(!on);
    });
  }

  /* ---------- five layers: table rows lift their slab in the 3D stack ---------- */
  const lt = $("[data-layer-table]"), s3 = $("[data-stack3d]");
  if (lt && s3) {
    const slabs = $$(".s3-slab", s3);
    const rows = $$("tbody tr", lt);
    let hovering = false, auto = null, k = 0;
    const set = (l) => {
      s3.classList.toggle("has-active", l !== null);
      slabs.forEach((s) => s.classList.toggle("active", s.dataset.l === l));
      rows.forEach((r) => r.classList.toggle("lit", r.dataset.layer === l));
    };
    rows.forEach((tr) => {
      const l = tr.dataset.layer;
      tr.addEventListener("pointerenter", () => { hovering = true; set(l); });
      tr.addEventListener("focus", () => { hovering = true; set(l); });
    });
    lt.addEventListener("pointerleave", () => { hovering = false; set(null); });
    lt.addEventListener("focusout", (e) => { if (!lt.contains(e.relatedTarget)) { hovering = false; set(null); } });
    // when nobody is pointing, the stack walks through its layers on its own (stops off screen)
    const start = () => { if (reduced || auto) return; auto = setInterval(() => { if (!hovering) { set(String(k)); k = (k + 1) % 5; } }, 2200); };
    const stop = () => { clearInterval(auto); auto = null; if (!hovering) set(null); };
    new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()), { threshold: 0.3 }).observe(s3);
  }

  /* ---------- hiring board ---------- */
  const board = $("[data-board]");
  if (board) {
    const STAGES = ["Applied", "Interview", "Offer", "Onboarded"];
    // roles, not invented names; the stage counts are illustrative, the 7 real hires are stated in text
    const CANDS = [
      ["Frontend developer", "LinkedIn", "1d", 0], ["Project coordinator", "Referral", "2d", 0], ["Support executive", "Job board", "3h", 0],
      ["Designer", "LinkedIn", "4d", 1], ["QA tester", "Job board", "1d", 1], ["Sales executive", "Referral", "2d", 1],
      ["Content writer", "LinkedIn", "5d", 2], ["Backend developer", "Referral", "1d", 2],
      ["Ops assistant", "Job board", "6d", 3], ["HR assistant", "Referral", "2d", 3],
    ];
    const GRIP = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="4" r="1.2"/><circle cx="10.5" cy="4" r="1.2"/><circle cx="5.5" cy="8" r="1.2"/><circle cx="10.5" cy="8" r="1.2"/><circle cx="5.5" cy="12" r="1.2"/><circle cx="10.5" cy="12" r="1.2"/></svg>';
    const lists = STAGES.map((s, i) => {
      const col = document.createElement("section");
      col.className = "col";
      col.dataset.col = i;
      col.setAttribute("aria-label", s);
      col.innerHTML = `<h3>${s} <span data-n>0</span></h3><ul class="col-list"></ul>`;
      board.appendChild(col);
      return col.querySelector(".col-list");
    });
    CANDS.forEach(([role, src, age, st]) => {
      const li = document.createElement("li");
      li.className = "kcard";
      li.dataset.role = role;
      li.innerHTML = `<button class="grip" type="button" aria-label="Move ${role}. Left and right arrow keys change the stage.">${GRIP}</button><div><b>${role}</b><small>${src} · ${age} ago</small></div>`;
      lists[st].appendChild(li);
    });
    const stats = $("[data-board-stats]");
    const refresh = (msg) => {
      lists.forEach((l) => (l.parentElement.querySelector("[data-n]").textContent = l.children.length));
      const offer = lists[2].children.length, hired = lists[3].children.length;
      stats.innerHTML = `<b>${offer + hired}</b> at offer or hired on this board · <b>${hired}</b> onboarded · <b>7</b> real hires so far, each run end to end`;
      if (msg) say(msg);
    };
    refresh();

    // FLIP: every card glides from where it was to where it lands
    const flip = (fn) => {
      const cards = $$(".kcard", board);
      const first = new Map(cards.map((c) => [c, c.getBoundingClientRect()]));
      fn();
      if (reduced) return;
      cards.forEach((c) => {
        const a = first.get(c), b = c.getBoundingClientRect();
        const dx = a.left - b.left, dy = a.top - b.top;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
        c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.16,1,.3,1)" });
      });
    };
    const colOf = (card) => Number(card.closest(".col").dataset.col);
    const moveTo = (card, col, before = null) => flip(() => lists[col].insertBefore(card, before));

    // keyboard: grip + arrow keys
    board.addEventListener("keydown", (e) => {
      const grip = e.target.closest(".grip");
      if (!grip || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
      e.preventDefault();
      const card = grip.closest(".kcard");
      const to = Math.max(0, Math.min(3, colOf(card) + (e.key === "ArrowRight" ? 1 : -1)));
      if (to === colOf(card)) return;
      moveTo(card, to);
      grip.focus();
      refresh(`${card.dataset.role} moved to ${STAGES[to]}`);
    });

    // pointer: drag by the grip (the rest of the card still scrolls the page on phones)
    let d = null;
    board.addEventListener("pointerdown", (e) => {
      const grip = e.target.closest(".grip");
      if (!grip || e.button !== 0) return;
      const card = grip.closest(".kcard");
      const r = card.getBoundingClientRect();
      d = { id: e.pointerId, card, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, sx: e.clientX, sy: e.clientY, started: false, from: colOf(card) };
      grip.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    board.addEventListener("pointermove", (e) => {
      if (!d || e.pointerId !== d.id) return;
      if (!d.started) {
        if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
        d.started = true;
        d.ghost = d.card.cloneNode(true);
        d.ghost.classList.add("drag-ghost");
        d.ghost.style.width = d.w + "px";
        document.body.appendChild(d.ghost);
        d.card.classList.add("placeholder");
      }
      d.ghost.style.transform = `translate(${e.clientX - d.ox}px, ${e.clientY - d.oy}px) rotate(2deg) scale(1.03)`;
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const col = under && under.closest(".col");
      $$(".col", board).forEach((c) => c.classList.toggle("over", c === col));
      if (col) {
        const list = col.querySelector(".col-list");
        const before = [...list.children].filter((c) => c !== d.card).find((c) => { const r = c.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }) || null;
        if (d.card.parentElement !== list || d.card.nextElementSibling !== before) moveTo(d.card, Number(col.dataset.col), before);
      }
      const br = board.getBoundingClientRect();         // nudge the board sideways near its edges (phones)
      if (e.clientX > br.right - 40) board.scrollLeft += 12;
      else if (e.clientX < br.left + 40) board.scrollLeft -= 12;
    });
    const endDrag = (e) => {
      if (!d || e.pointerId !== d.id) return;
      const { card, ghost, started, from } = d;
      d = null;
      $$(".col", board).forEach((c) => c.classList.remove("over"));
      if (!started) return;
      const r = card.getBoundingClientRect();
      let finished = false;
      const done = () => { if (finished) return; finished = true; ghost.remove(); card.classList.remove("placeholder"); };
      if (reduced) done();
      else {
        ghost.animate([{ transform: ghost.style.transform }, { transform: `translate(${r.left}px, ${r.top}px)` }], { duration: 180, easing: "cubic-bezier(.16,1,.3,1)" }).onfinish = done;
        setTimeout(done, 400); // never leave a ghost behind (e.g. if the tab is hidden mid-drop)
      }
      const to = colOf(card);
      refresh(to !== from ? `${card.dataset.role} moved to ${STAGES[to]}` : null);
    };
    board.addEventListener("pointerup", endDrag);
    board.addEventListener("pointercancel", endDrag);
  }

  /* ---------- request inbox ---------- */
  const threadsEl = $("[data-threads]"), pane = $("[data-pane]");
  if (threadsEl && pane) {
    const T = [
      { ini: "DV", who: "Developer", team: "Delivery team · leave request", tag: "Approved", q: "Can I take leave next Thursday?", a: "Approved. It's recorded in LofiHRM, enjoy the day off.", s: "Approved · Thursday" },
      { ini: "DS", who: "Designer", team: "Design team · attendance", tag: "Fixed", q: "I clocked in late, but the system was down.", a: "Thanks for flagging it. I checked the log and corrected it, so no MEPPS points.", s: "Corrected · no points" },
      { ini: "SL", who: "Support lead", team: "Support team · payslip", tag: "Replied", q: "Why was there a deduction this month?", a: "Two late arrivals under MEPPS this month. The breakdown is in your monthly summary.", s: "Explained · MEPPS" },
      { ini: "PC", who: "Project coordinator", team: "Delivery team · training", tag: "Scheduled", q: "Can I join the next project management training?", a: "Yes. You're booked for the next session, and it counts toward your development plan.", s: "Scheduled · next session" },
    ];
    pane.id = "rq-pane";
    let cur = 0;
    const btns = T.map((t, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "thread";
      b.id = "th-" + i;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-controls", "rq-pane");
      b.innerHTML = `<span class="av" aria-hidden="true">${t.ini}</span><span><b>${t.who}</b><small>${t.team}</small></span><span class="tag">${t.tag}</span>`;
      b.addEventListener("click", () => show(i));
      threadsEl.appendChild(b);
      return b;
    });
    const show = (i) => {
      cur = (i + T.length) % T.length;
      const t = T[cur];
      btns.forEach((b, j) => { b.setAttribute("aria-selected", String(j === cur)); b.tabIndex = j === cur ? 0 : -1; });
      pane.setAttribute("aria-labelledby", btns[cur].id);
      pane.innerHTML = `<div class="pane-head"><div><b>${t.who}</b><small>${t.team}</small></div><button class="pill line small-pill" type="button" data-next>Next request <span aria-hidden="true">→</span></button></div><p class="bubble q">${t.q}</p><p class="bubble a">${t.a}</p><p class="status outcome">${t.s}</p>`;
      $("[data-next]", pane).addEventListener("click", () => { show(cur + 1); btns[cur].focus(); });
    };
    threadsEl.addEventListener("keydown", (e) => {
      const next = e.key === "ArrowDown" || e.key === "ArrowRight", prev = e.key === "ArrowUp" || e.key === "ArrowLeft";
      if (!next && !prev) return;
      e.preventDefault();
      show(cur + (next ? 1 : -1));
      btns[cur].focus();
    });
    show(0);
  }
})();
