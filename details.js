// Hands-on sections after the film. Works on its own; when hands3d.js is running, each section also drives
// (and listens to) its real 3D object through h3d:* events.
//  - MEPPS: drag or press the RR mark onto the network; score a month by dropping events onto roles
//  - Five layers: rows and 3D slabs select each other; the stack walks its layers when idle
//  - ARC Affiliates: rows and 3D towers select each other; the chosen tower plays its pipeline
//  - Hiring board: drag by the grip (3D tilt with drag speed) or arrow keys; a hire flips into Onboarded
//  - Request inbox: drag a request onto the Answered pile, or press Mark answered
//  - Every block builds in with depth as it scrolls into view
// Built per the frontend-component-build and micro-interaction skills: real buttons, a keyboard path for
// every drag, live regions for changing numbers, short transform/opacity motion, instant press feedback.
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
  const on = (name, fn) => document.addEventListener(name, (e) => fn(e.detail || {}));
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
  const inside = (el, x, y) => { const r = el.getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; };
  // one polite live region for announcements
  const live = document.createElement("p");
  live.setAttribute("aria-live", "polite");
  live.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap";
  document.body.appendChild(live);
  const say = (msg) => { live.textContent = ""; requestAnimationFrame(() => (live.textContent = msg)); };
  // a floating copy of an element that follows the pointer while dragging
  const ghostOf = (el, w) => {
    const g = el.cloneNode(true);
    g.classList.add("drag-ghost");
    g.removeAttribute("id");
    g.style.width = w + "px";
    document.body.appendChild(g);
    return g;
  };
  const dropGhost = (g, toRect, after) => {
    let finished = false;
    const done = () => { if (finished) return; finished = true; g.remove(); if (after) after(); };
    if (reduced || !toRect) { done(); return; }
    g.animate([{ transform: g.style.transform, opacity: 1 }, { transform: `translate(${toRect.left}px, ${toRect.top}px) scale(.6)`, opacity: 0 }], { duration: 220, easing: "cubic-bezier(.16,1,.3,1)" }).onfinish = done;
    setTimeout(done, 450);
  };

  /* ---------- header: mark "Hands-on" as current while these sections are on screen ---------- */
  const handsLink = $('.links a[href="#hands-on"]'), hands = $("#hands-on");
  if (handsLink && hands) new IntersectionObserver(([e]) => handsLink.setAttribute("aria-current", String(e.isIntersecting)), { rootMargin: "-40% 0px -40% 0px" }).observe(hands);

  /* ---------- scroll: blocks build in with depth ---------- */
  if (!reduced && !new URLSearchParams(location.search).has("h3d") && "IntersectionObserver" in window && hands) {
    const groups = [
      [".detail .d-head"], [".act-action"], [".view3d"], [".act-reaction"], [".story-result > div", true], [".console"], [".chips"], [".table-wrap"], [".data tbody tr", true], [".board .col", true],
      [".inbox"], [".thread", true], [".tray-row"], [".d-facts li", true], [".d-contact .wrap"],
    ];
    const rise = [];
    groups.forEach(([sel, stagger]) => $$(sel, hands).forEach((el, i) => { el.classList.add("rise"); if (stagger) el.style.setProperty("--d", String(i % 8)); rise.push(el); }));
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    rise.forEach((el) => io.observe(el));
    // the board's columns are filled later by this script; observe them once they exist
    window.__riseObserve = (el, i) => { el.classList.add("rise"); el.style.setProperty("--d", String(i % 8)); io.observe(el); };
  }
  const riseLater = (el, i) => { if (window.__riseObserve) window.__riseObserve(el, i); };

  /* ---------- MEPPS: switch it on ---------- */
  const map = $("[data-map]");
  const dropZone = $("[data-drop]") || map;
  const mark = $("[data-mark]");
  if (map && mark) {
    const svg = $(".edges", map);
    const text = $("#console-text");
    const disputesEl = $("[data-disputes]"), settledEl = $("[data-settled]"), resetBtn = $("[data-reset]");
    // 2D fallback map (shown only when 3D is unavailable)
    const EDGES = [["late", "log"], ["deadline", "log"], ["helped", "log"], ["log", "review"], ["review", "finance"], ["finance", "reward"], ["finance", "deduction"], ["finance", "closed"]];
    const node = (n) => $(`[data-n="${n}"]`, map);
    $$(".mcol", map).forEach((c, i) => $$(".node", c).forEach((n) => n.style.setProperty("--col", i)));
    const NS = "http://www.w3.org/2000/svg";
    const draw = () => {
      const m = map.getBoundingClientRect();
      if (!m.width) return;
      svg.setAttribute("viewBox", `0 0 ${m.width} ${m.height}`);
      svg.textContent = "";
      EDGES.forEach(([a, b]) => {
        const A = node(a).getBoundingClientRect(), B = node(b).getBoundingClientRect();
        let d;
        if (B.left > A.right - 4) {
          const x1 = A.right - m.left, y1 = A.top + A.height / 2 - m.top, x2 = B.left - m.left, y2 = B.top + B.height / 2 - m.top, dx = (x2 - x1) * 0.5;
          d = `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
        } else {
          const x1 = A.left + A.width / 2 - m.left, y1 = A.bottom - m.top, x2 = B.left + B.width / 2 - m.left, y2 = B.top - m.top, dy = (y2 - y1) * 0.5;
          d = `M${x1},${y1} C${x1},${y1 + dy} ${x2},${y2 - dy} ${x2},${y2}`;
        }
        ["base", "flow"].forEach((cls) => { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); p.setAttribute("class", cls); svg.appendChild(p); });
      });
    };
    new ResizeObserver(draw).observe(map);
    if (document.fonts) document.fonts.ready.then(draw);

    const OFF = text.innerHTML;
    const ON_TEXT = "<b>MEPPS is on.</b> Every late check-in, missed deadline and helping hand is logged as points, reviewed at month end and applied by finance. Disputes settle against the written rules.";
    // only what Rownok has stated about MEPPS: rule breaches and rewards become points, reviewed monthly,
    // finance turns the totals into rewards and deductions, everyone works to the same written rules
    const STEPS = {
      late: "<b>Input · late check-in.</b> Logged as points against the written rule.",
      deadline: "<b>Input · missed deadline.</b> Logged as points against the written rule.",
      helped: "<b>Input · helped a teammate.</b> Good work counts too, as reward points.",
      ontime: "<b>Input · on time all month.</b> A clean month counts as reward points.",
      log: "<b>Step 1 · logged as points.</b> Every rule breach and every reward goes on the person's MEPPS sheet.",
      review: "<b>Step 2 · monthly review.</b> At month end I review every sheet.",
      finance: "<b>Step 3 · sent to finance.</b> Finance turns the totals into rewards and deductions.",
      reward: "<b>Outcome · reward.</b> Rewards are paid to the people who earned them.",
      deduction: "<b>Outcome · deduction.</b> Deductions follow the same written rules for everyone.",
      closed: "<b>Outcome · dispute closed.</b> With one written set of rules, conflicts are settled fairly and consistently.",
    };
    let isOn = false;
    const setOn = (v) => {
      if (v === isOn) return;
      isOn = v;
      map.classList.toggle("on", isOn);
      mark.setAttribute("aria-pressed", String(isOn));
      resetBtn.hidden = !isOn;
      emit("h3d:mepps", { on: isOn });
      if (isOn) {
        text.innerHTML = ON_TEXT;
        tween(3, 0, 1200, (x) => (disputesEl.textContent = Math.round(x)));
        tween(0, 3, 1200, (x) => (settledEl.textContent = Math.round(x)));
      } else {
        text.innerHTML = OFF;
        disputesEl.textContent = "3";
        settledEl.textContent = "0";
      }
    };
    window.__meppsOn = () => setOn(true);
    resetBtn.addEventListener("click", () => { setOn(false); mark.focus(); });
    on("h3d:pick-node", ({ id }) => { if (STEPS[id]) text.innerHTML = STEPS[id]; });

    // drag the mark onto the network; a plain press toggles it (keyboard: Enter / Space)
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
      const over = inside(dropZone, e.clientX, e.clientY);
      dropZone.classList.toggle("drop-ready", over);
      map.classList.toggle("drop-ready", over);
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const wasDrag = drag.moved, over = dropZone.classList.contains("drop-ready");
      drag = null;
      mark.classList.remove("dragging");
      dropZone.classList.remove("drop-ready");
      map.classList.remove("drop-ready");
      mark.classList.add("returning");
      mark.style.transform = "";
      if (wasDrag) { mark.dataset.skipClick = "1"; if (over) setOn(true); }
    };
    mark.addEventListener("pointerup", end);
    mark.addEventListener("pointercancel", end);
    mark.addEventListener("click", () => {
      if (mark.dataset.skipClick) { delete mark.dataset.skipClick; return; }
      setOn(!isOn);
    });
  }

  /* ---------- MEPPS: score a month (drag an event onto a role, or pick then press a row) ---------- */
  const scorer = $("[data-scorer]");
  if (scorer) {
    const EVENTS = { late: ["Late check-in", -2], deadline: ["Missed deadline", -3], helped: ["Helped a teammate", 3], ontime: ["On time all month", 5] };
    const START = [["Designer", { ontime: 1 }], ["Developer", { late: 1 }], ["Support lead", { helped: 1 }], ["QA tester", { deadline: 1 }], ["Account manager", {}]];
    let rows = START.map(([role, log]) => ({ role, log: { ...log } }));
    const body = $("[data-score-rows]"), total = $("[data-score-total]");
    const pts = (r) => Object.entries(r.log).reduce((s, [k, n]) => s + EVENTS[k][1] * n, 0);
    const fmt = (n) => (n > 0 ? "+" + n : n < 0 ? "−" + Math.abs(n) : "0");
    const render = (flash) => {
      body.innerHTML = rows.map((r, i) => {
        const p = pts(r), logged = Object.entries(r.log).filter(([, n]) => n).map(([k, n]) => EVENTS[k][0] + (n > 1 ? " ×" + n : "")).join(", ") || "No entries";
        return `<tr tabindex="0" data-row="${i}" class="drop-row${flash === i ? " flash" : ""}"><th scope="row">${r.role}</th><td>${logged}</td><td class="num ${p > 0 ? "plus" : p < 0 ? "minus" : ""}">${fmt(p)}</td><td>${p > 0 ? "Reward" : p < 0 ? "Deduction" : "Nothing to apply"}</td></tr>`;
      }).join("");
      const plus = rows.reduce((s, r) => s + Math.max(0, pts(r)), 0), minus = rows.reduce((s, r) => s + Math.max(0, -pts(r)), 0);
      total.innerHTML = `Sent to finance: <b>${plus}</b> points rewarded, <b>${minus}</b> deducted`;
    };
    render();
    const apply = (kind, i) => {
      rows[i].log[kind] = (rows[i].log[kind] || 0) + 1;
      render(i);
      const [name, p] = EVENTS[kind];
      emit("h3d:play", { kind, pts: p });
      if (window.__meppsOn) window.__meppsOn();
      say(`${name} logged for ${rows[i].role}: ${fmt(p)} points, now ${fmt(pts(rows[i]))}`);
    };
    $("[data-score-reset]", scorer).addEventListener("click", () => { rows = START.map(([role, log]) => ({ role, log: { ...log } })); render(); say("Month reset"); });

    // keyboard / tap path: pick an event, then press a row
    let pickedKind = null;
    const chips = $$(".chip", scorer);
    const pickChip = (c) => { pickedKind = c && c.getAttribute("aria-pressed") !== "true" ? c.dataset.kind : null; chips.forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.kind === pickedKind))); scorer.classList.toggle("picking", !!pickedKind); };
    body.addEventListener("click", (e) => { const tr = e.target.closest("tr[data-row]"); if (tr && pickedKind) apply(pickedKind, Number(tr.dataset.row)); });
    body.addEventListener("keydown", (e) => { const tr = e.target.closest("tr[data-row]"); if (tr && pickedKind && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); const i = Number(tr.dataset.row); apply(pickedKind, i); $(`tr[data-row="${i}"]`, body).focus(); } });

    // pointer path: drag a chip onto a row
    let d = null;
    chips.forEach((c) => {
      c.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const r = c.getBoundingClientRect();
        d = { id: e.pointerId, chip: c, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, sx: e.clientX, sy: e.clientY, started: false, lx: e.clientX };
        c.setPointerCapture(e.pointerId);
      });
      c.addEventListener("pointermove", (e) => {
        if (!d || e.pointerId !== d.id) return;
        if (!d.started) { if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return; d.started = true; d.ghost = ghostOf(c, d.w); c.classList.add("placeholder"); }
        const vx = Math.max(-20, Math.min(20, (e.clientX - d.lx) * 1.5)); d.lx = e.clientX;
        d.ghost.style.transform = `translate(${e.clientX - d.ox}px, ${e.clientY - d.oy}px) perspective(500px) rotateY(${vx}deg) rotateX(12deg) scale(1.06)`;
        const under = document.elementFromPoint(e.clientX, e.clientY);
        const tr = under && under.closest("tr[data-row]");
        $$("tr[data-row]", body).forEach((x) => x.classList.toggle("target", x === tr));
      });
      const end = (e) => {
        if (!d || e.pointerId !== d.id) return;
        const { chip, ghost, started } = d;
        d = null;
        chip.classList.remove("placeholder");
        if (!started) { pickChip(chip); return; }
        chip.dataset.skip = "1";
        const tr = $("tr.target", body);
        $$("tr[data-row]", body).forEach((x) => x.classList.remove("target"));
        dropGhost(ghost, tr && tr.getBoundingClientRect());
        if (tr) apply(chip.dataset.kind, Number(tr.dataset.row));
      };
      c.addEventListener("pointerup", end);
      c.addEventListener("pointercancel", end);
      c.addEventListener("click", (e) => { if (c.dataset.skip) { delete c.dataset.skip; return; } if (e.detail === 0) pickChip(c); });
    });
  }

  /* ---------- five layers: rows ↔ 3D slabs ---------- */
  const lt = $("[data-layer-table]"), s3 = $("[data-stack3d]");
  if (lt) {
    const slabs = s3 ? $$(".s3-slab", s3) : [];
    const rows = $$("tbody tr", lt);
    let user = false, locked = null, auto = null, k = 0;
    const show = (l, tell = true) => {   // l: "0".."4" or null
      if (s3) { s3.classList.toggle("has-active", l !== null); slabs.forEach((s) => s.classList.toggle("active", s.dataset.l === l)); }
      rows.forEach((r) => r.classList.toggle("lit", r.dataset.layer === l));
      if (tell) emit("h3d:layer", { i: l === null ? null : Number(l) });
    };
    rows.forEach((tr) => {
      const l = tr.dataset.layer;
      tr.addEventListener("pointerenter", () => { user = true; if (locked === null) show(l); });
      tr.addEventListener("focus", () => { user = true; if (locked === null) show(l); });
      tr.addEventListener("click", () => { user = true; locked = locked === l ? null : l; show(locked ?? l); });
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tr.click(); } });
    });
    lt.addEventListener("pointerleave", () => { user = false; if (locked === null) show(null); });
    lt.addEventListener("focusout", (e) => { if (!lt.contains(e.relatedTarget)) { user = false; if (locked === null) show(null); } });
    on("h3d:pick-layer", ({ i }) => { user = true; locked = i === null ? null : String(i); show(locked, false); });
    // when nobody is pointing, the stack walks through its layers (stops off screen and after any interaction)
    const target = $(".l3d") || s3;
    const start = () => { if (reduced || auto) return; auto = setInterval(() => { if (!user && locked === null) { show(String(k)); k = (k + 1) % 5; } }, 2400); };
    const stop = () => { clearInterval(auto); auto = null; if (!user && locked === null) show(null); };
    if (target) new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()), { threshold: 0.3 }).observe(target);
  }

  /* ---------- ARC Affiliates: rows ↔ 3D towers ---------- */
  const towerRows = $$("tr[data-tower]");
  if (towerRows.length) {
    let sel = null;
    const show = (i, tell = true) => {
      sel = i;
      towerRows.forEach((r) => r.classList.toggle("lit", sel !== null && Number(r.dataset.tower) === sel));
      if (tell) emit("h3d:tower", { i: sel });
    };
    towerRows.forEach((tr) => {
      const i = Number(tr.dataset.tower);
      tr.addEventListener("click", () => show(sel === i ? null : i));
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(sel === i ? null : i); } });
    });
    on("h3d:pick-tower", ({ i }) => show(i, false));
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
      riseLater(col, i);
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
    const hiredFlip = (card) => { if (!reduced) card.animate([{ transform: "perspective(600px) rotateY(0)" }, { transform: "perspective(600px) rotateY(180deg) scale(1.04)" }, { transform: "perspective(600px) rotateY(360deg)" }], { duration: 650, easing: "cubic-bezier(.16,1,.3,1)" }); };

    board.addEventListener("keydown", (e) => {
      const grip = e.target.closest(".grip");
      if (!grip || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
      e.preventDefault();
      const card = grip.closest(".kcard");
      const to = Math.max(0, Math.min(3, colOf(card) + (e.key === "ArrowRight" ? 1 : -1)));
      if (to === colOf(card)) return;
      moveTo(card, to);
      grip.focus();
      if (to === 3) hiredFlip(card);
      refresh(`${card.dataset.role} moved to ${STAGES[to]}`);
    });

    let d = null;
    board.addEventListener("pointerdown", (e) => {
      const grip = e.target.closest(".grip");
      if (!grip || e.button !== 0) return;
      const card = grip.closest(".kcard");
      const r = card.getBoundingClientRect();
      d = { id: e.pointerId, card, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, tx: 0, ty: 0, started: false, from: colOf(card) };
      grip.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    board.addEventListener("pointermove", (e) => {
      if (!d || e.pointerId !== d.id) return;
      if (!d.started) {
        if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
        d.started = true;
        d.ghost = ghostOf(d.card, d.w);
        d.card.classList.add("placeholder");
      }
      // tilt in 3D with the drag speed, settling back when the pointer slows
      d.tx += ((e.clientX - d.lx) * 1.6 - d.tx) * 0.35;
      d.ty += ((e.clientY - d.ly) * 1.2 - d.ty) * 0.35;
      d.lx = e.clientX; d.ly = e.clientY;
      const ry = Math.max(-24, Math.min(24, d.tx)), rx = Math.max(-18, Math.min(18, -d.ty));
      d.ghost.style.transform = `translate(${e.clientX - d.ox}px, ${e.clientY - d.oy}px) perspective(700px) rotateY(${ry.toFixed(1)}deg) rotateX(${(rx + 6).toFixed(1)}deg) scale(1.05)`;
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const col = under && under.closest(".col");
      $$(".col", board).forEach((c) => c.classList.toggle("over", c === col));
      if (col) {
        const list = col.querySelector(".col-list");
        const before = [...list.children].filter((c) => c !== d.card).find((c) => { const r = c.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }) || null;
        if (d.card.parentElement !== list || d.card.nextElementSibling !== before) moveTo(d.card, Number(col.dataset.col), before);
      }
      const br = board.getBoundingClientRect();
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
      const done = () => { if (finished) return; finished = true; ghost.remove(); card.classList.remove("placeholder"); if (colOf(card) === 3 && from !== 3) hiredFlip(card); };
      if (reduced) done();
      else {
        ghost.animate([{ transform: ghost.style.transform }, { transform: `translate(${r.left}px, ${r.top}px)` }], { duration: 180, easing: "cubic-bezier(.16,1,.3,1)" }).onfinish = done;
        setTimeout(done, 400);
      }
      const to = colOf(card);
      refresh(to !== from ? `${card.dataset.role} moved to ${STAGES[to]}` : null);
    };
    board.addEventListener("pointerup", endDrag);
    board.addEventListener("pointercancel", endDrag);
  }

  /* ---------- request inbox + answered pile ---------- */
  const threadsEl = $("[data-threads]"), pane = $("[data-pane]");
  if (threadsEl && pane) {
    const T = [
      { ini: "DV", who: "Developer", team: "Delivery team · leave request", tag: "Approved", q: "Can I take leave next Thursday?", a: "Approved. It's recorded in LofiHRM, enjoy the day off.", s: "Approved · Thursday" },
      { ini: "DS", who: "Designer", team: "Design team · attendance", tag: "Fixed", q: "I clocked in late, but the system was down.", a: "Thanks for flagging it. I checked the log and corrected it, so no MEPPS points.", s: "Corrected · no points" },
      { ini: "SL", who: "Support lead", team: "Support team · payslip", tag: "Replied", q: "Why was there a deduction this month?", a: "Two late arrivals under MEPPS this month. The breakdown is in your monthly summary.", s: "Explained · MEPPS" },
      { ini: "PC", who: "Project coordinator", team: "Delivery team · training", tag: "Scheduled", q: "Can I join the next project management training?", a: "Yes. You're booked for the next session, and it counts toward your development plan.", s: "Scheduled · next session" },
    ];
    const tray = $("[data-tray]"), pile = $("[data-pile]"), countEl = $("[data-answered]"), trayReset = $("[data-tray-reset]");
    pane.id = "rq-pane";
    let cur = 0;
    const answered = new Set();
    const btns = T.map((t, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "thread";
      b.id = "th-" + i;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-controls", "rq-pane");
      b.innerHTML = `<span class="av" aria-hidden="true">${t.ini}</span><span><b>${t.who}</b><small>${t.team}</small></span><span class="tag">${t.tag}</span>`;
      threadsEl.appendChild(b);
      riseLater(b, i);
      return b;
    });
    const renderPile = () => {
      pile.innerHTML = [...answered].map((i, k) => `<span class="pile-card" style="--k:${k}"><b>${T[i].who}</b><small>${T[i].s}</small></span>`).join("");
      countEl.textContent = answered.size;
      trayReset.hidden = answered.size === 0;
      btns.forEach((b, i) => b.classList.toggle("done", answered.has(i)));
      tray.classList.toggle("has", answered.size > 0);
    };
    const markAnswered = (i) => {
      if (answered.has(i)) return;
      answered.add(i);
      renderPile();
      if (!reduced && tray) tray.animate([{ transform: "scale(1)" }, { transform: "scale(1.04)" }, { transform: "scale(1)" }], { duration: 260, easing: "cubic-bezier(.16,1,.3,1)" });
      say(`${T[i].who}'s request marked answered. ${answered.size} of ${T.length} answered.`);
      if (cur === i) show(i);
    };
    const show = (i) => {
      cur = (i + T.length) % T.length;
      const t = T[cur], done = answered.has(cur);
      btns.forEach((b, j) => { b.setAttribute("aria-selected", String(j === cur)); b.tabIndex = j === cur ? 0 : -1; });
      pane.setAttribute("aria-labelledby", btns[cur].id);
      pane.innerHTML = `<div class="pane-head"><div><b>${t.who}</b><small>${t.team}</small></div><div class="pane-actions"><button class="pill solid small-pill" type="button" data-answer ${done ? "disabled" : ""}>${done ? "Answered" : "Mark answered"}</button><button class="pill line small-pill" type="button" data-next>Next <span aria-hidden="true">→</span></button></div></div><p class="bubble q">${t.q}</p><p class="bubble a">${t.a}</p><p class="status outcome">${t.s}</p>`;
      $("[data-next]", pane).addEventListener("click", () => { show(cur + 1); btns[cur].focus(); });
      $("[data-answer]", pane).addEventListener("click", () => markAnswered(cur));
    };
    trayReset.addEventListener("click", () => { answered.clear(); renderPile(); say("Inbox reset"); });
    threadsEl.addEventListener("keydown", (e) => {
      const next = e.key === "ArrowDown" || e.key === "ArrowRight", prev = e.key === "ArrowUp" || e.key === "ArrowLeft";
      if (!next && !prev) return;
      e.preventDefault();
      show(cur + (next ? 1 : -1));
      btns[cur].focus();
    });
    // a press opens the request; a drag carries it to the Answered pile
    let d = null;
    btns.forEach((b, i) => {
      b.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const r = b.getBoundingClientRect();
        d = { id: e.pointerId, b, i, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, sx: e.clientX, sy: e.clientY, lx: e.clientX, started: false };
        if (e.pointerType === "mouse") b.setPointerCapture(e.pointerId);
      });
      b.addEventListener("pointermove", (e) => {
        if (!d || e.pointerId !== d.id || e.pointerType !== "mouse") return;
        if (!d.started) { if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return; d.started = true; d.ghost = ghostOf(b, d.w); b.classList.add("placeholder"); }
        const vx = Math.max(-20, Math.min(20, (e.clientX - d.lx) * 1.5)); d.lx = e.clientX;
        d.ghost.style.transform = `translate(${e.clientX - d.ox}px, ${e.clientY - d.oy}px) perspective(600px) rotateY(${vx}deg) rotateX(10deg) scale(1.03)`;
        tray.classList.toggle("over", inside(tray, e.clientX, e.clientY));
      });
      const end = (e) => {
        if (!d || e.pointerId !== d.id) return;
        const { ghost, started } = d, idx = d.i;
        d = null;
        b.classList.remove("placeholder");
        if (!started) { show(idx); return; }
        const over = tray.classList.contains("over");
        tray.classList.remove("over");
        dropGhost(ghost, over ? tray.getBoundingClientRect() : null, () => { if (over) markAnswered(idx); });
      };
      b.addEventListener("pointerup", end);
      b.addEventListener("pointercancel", (e) => { if (d && e.pointerId === d.id) { if (d.ghost) d.ghost.remove(); b.classList.remove("placeholder"); d = null; tray.classList.remove("over"); } });
      b.addEventListener("click", (e) => { if (e.detail === 0) show(i); }); // keyboard
    });
    renderPile();
    show(0);
  }
})();
