// Entrance reveals and the ledger count. Content is visible without this file;
// it only adds the "ready" class (which arms the reveals) once the observer is in place.
(function () {
  const root = document.documentElement;
  const motion = root.classList.contains("motion");

  /* reveals: each group staggers its own children by 50ms */
  const items = [...document.querySelectorAll("[data-reveal]")];
  const groups = new Map();
  items.forEach((el) => {
    const g = el.parentElement;
    const n = groups.get(g) || 0;
    el.style.setProperty("--i", String(Math.min(n, 6)));
    groups.set(g, n + 1);
  });

  const countUp = (el) => {
    const to = Number(el.dataset.count);
    if (!motion || !to) return;
    const t0 = performance.now(), dur = 700;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - t, 3))));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  if (motion && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add("in");
        if (e.target.matches("[data-ledger]")) e.target.querySelectorAll("[data-count]").forEach(countUp);
        io.unobserve(e.target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    items.forEach((el) => io.observe(el));
    root.classList.add("ready");
  }
})();
