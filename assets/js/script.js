/**
 * Interactive UI controllers for thanhtech.cloud:
 * navigation drawer, theme toggle, catalog UI, email copy, swarm replay, scroll reveal.
 */
(() => {
  "use strict";

  const THEME_KEY = "thanhtech-theme";
  const THEME_COLORS = { light: "#f6f5f0", dark: "#0c110f" };
  const EMAIL_ADDRESS = "thanhdevuetvnu2024@gmail.com";
  const byId = (id) => document.getElementById(id);

  function initNavigation() {
    const toggle = document.querySelector(".menu-toggle");
    const nav = byId("navigation");
    if (!toggle || !nav) return;
    const setMenu = (open) => {
      nav.classList.toggle("open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Đóng menu" : "Mở menu");
    };
    toggle.addEventListener("click", () => setMenu(toggle.getAttribute("aria-expanded") !== "true"));
    nav.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => setMenu(false)));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") { setMenu(false); toggle.focus(); }
    });
    document.addEventListener("click", (e) => {
      if (e.target instanceof Element && !e.target.closest(".navbar")) setMenu(false);
    });
    window.matchMedia?.("(min-width: 768px)")?.addEventListener?.("change", (e) => { if (e.matches) setMenu(false); });
  }

  function initTheme() {
    const toggle = byId("theme-toggle");
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const applyTheme = (theme, persist) => {
      const next = theme === "dark" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      themeMeta?.setAttribute("content", THEME_COLORS[next]);
      toggle?.setAttribute("aria-pressed", String(next === "dark"));
      toggle?.setAttribute("aria-label", next === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối");
      if (persist) { try { window.localStorage.setItem(THEME_KEY, next); } catch {} }
    };
    let stored = null;
    try { stored = window.localStorage.getItem(THEME_KEY); } catch {}
    const initial = stored === "dark" || stored === "light" ? stored : (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    applyTheme(initial, false);
    toggle?.addEventListener("click", () => applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark", true));
  }

  function initCatalog() {
    const Catalog = window.ThanhTechCatalog;
    if (!Catalog) return;
    const items = [...document.querySelectorAll(".project-row")].map(Catalog.parseProjectRow).filter(Boolean);
    const filters = [...document.querySelectorAll(".filter[data-filter]")];
    const [search, searchClear, showMore, resetFilters, projectTotal, resultCount, emptyState, projectTools] = [
      "project-search", "search-clear", "show-more", "reset-filters",
      "project-total", "result-count", "empty-state", "project-tools",
    ].map(byId);
    if (!items.length && !projectTools) return;

    const state = Catalog.parseQueryState(window.location.search);
    if (search) search.value = state.query;

    const renderCatalog = (syncHistory) => {
      const result = Catalog.evaluateCatalog(items, state);
      const visible = new Set(result.matches.slice(0, result.visibleCount).map((i) => i.element));
      items.forEach((item) => { item.element.hidden = !visible.has(item.element); });
      filters.forEach((btn) => {
        const active = btn.dataset.filter === state.category;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      if (searchClear) searchClear.hidden = !(search ? search.value : state.query).trim();
      if (emptyState) emptyState.hidden = result.totalMatches !== 0;
      if (resultCount) resultCount.textContent = `${result.visibleCount} / ${result.totalMatches} dự án${result.hasActiveFilter ? " phù hợp" : ""}`;
      if (showMore) {
        const left = result.totalMatches - result.visibleCount;
        showMore.hidden = left <= 0;
        if (left > 0) {
          const arrow = Object.assign(document.createElement("span"), { textContent: "↓" });
          arrow.setAttribute("aria-hidden", "true");
          showMore.replaceChildren(`Xem thêm dự án (${left}) `, arrow);
        }
      }
      if (syncHistory && window.history?.replaceState) {
        const nextUrl = `${window.location.pathname}${Catalog.buildSearchQueryString(state)}${window.location.hash}`;
        if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(null, "", nextUrl);
      }
    };

    const updateState = (patch, syncHistory = true) => { Object.assign(state, patch); renderCatalog(syncHistory); };
    const clearQuery = (resetCat, focus) => {
      if (search) { search.value = ""; if (focus) search.focus(); }
      updateState({ ...(resetCat ? { category: "all" } : {}), query: "", limit: Catalog.DEFAULT_PAGE_SIZE });
    };

    filters.forEach((btn) => btn.addEventListener("click", () => {
      const cat = (btn.dataset.filter || "").trim().toLowerCase();
      updateState({ category: Catalog.VALID_CATEGORIES.has(cat) ? cat : "all", limit: Catalog.DEFAULT_PAGE_SIZE });
    }));
    search?.addEventListener("input", () => updateState({ query: search.value.slice(0, Catalog.MAX_QUERY_LENGTH), limit: Catalog.DEFAULT_PAGE_SIZE }));
    search?.addEventListener("keydown", (e) => { if (e.key === "Escape" && search.value) { e.preventDefault(); clearQuery(false, false); } });
    searchClear?.addEventListener("click", () => clearQuery(false, true));
    resetFilters?.addEventListener("click", () => clearQuery(true, false));
    showMore?.addEventListener("click", () => updateState({ limit: state.limit + Catalog.DEFAULT_PAGE_SIZE }, false));
    document.addEventListener("keydown", (e) => {
      const t = e.target;
      const editable = t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && search && !editable) { e.preventDefault(); search.focus(); }
    });
    if (projectTotal) projectTotal.textContent = String(items.length);
    if (projectTools) projectTools.hidden = false;
    renderCatalog(false);
  }

  function initEmailCopy() {
    const btn = byId("copy-email");
    const status = byId("copy-email-status");
    if (!btn) return;
    let timer = 0;
    const fallbackCopy = (text) => {
      const el = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
      el.style.cssText = "position:fixed;opacity:0;pointer-events:none";
      document.body.appendChild(el);
      el.select();
      try { return document.execCommand("copy"); } catch { return false; } finally { el.remove(); }
    };
    btn.addEventListener("click", async () => {
      const email = btn.dataset.email || EMAIL_ADDRESS;
      let copied = false;
      try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(email); copied = true; } } catch {}
      if (!copied) copied = fallbackCopy(email);
      if (!copied || !status) return;
      status.hidden = false;
      status.textContent = "Đã sao chép email";
      clearTimeout(timer);
      timer = window.setTimeout(() => { status.textContent = ""; }, 2500);
    });
  }

  function initReveal() {
    const nodes = [...document.querySelectorAll(".reveal")];
    if (!nodes.length) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || typeof IntersectionObserver !== "function") {
      nodes.forEach((n) => n.classList.add("is-visible"));
      return;
    }
    const obs = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("is-visible"); obs.unobserve(e.target); }
    }), { threshold: 0.01, rootMargin: "0px 0px -24px 0px" });
    nodes.forEach((n) => obs.observe(n));
  }

  function initSwarmReplay() {
    const btn = byId("swarm-replay");
    if (!btn) return;
    let loading = false;
    btn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "instant" });
      if (window.__swarmRebuild?.start) { window.__swarmRebuild.start(); return; }
      if (loading) return;
      const src = document.querySelector('script[src*="swarm.js"]')?.getAttribute("src") || "swarm-cursors/swarm-rebuild/swarm.js";
      loading = true;
      const script = Object.assign(document.createElement("script"), { src });
      const done = () => { loading = false; };
      script.addEventListener("load", done, { once: true });
      script.addEventListener("error", done, { once: true });
      document.body.appendChild(script);
    });
  }

  [initNavigation, initTheme, initCatalog, initEmailCopy, initReveal, initSwarmReplay].forEach((fn) => fn());
  const year = byId("year");
  if (year) year.textContent = String(new Date().getFullYear());
})();
