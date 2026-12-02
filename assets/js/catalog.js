/**
 * Contract-first catalog filtering, URL query state parsing, and DOM extraction.
 * Exposes a pure, deterministic API on `window.ThanhTechCatalog`.
 */
(() => {
  "use strict";

  const VALID_CATEGORIES = new Set(["all", "ai", "systems", "web", "live"]);
  const ROW_CATEGORIES = new Set(["ai", "systems", "web"]);
  const MAX_QUERY_LENGTH = 100;
  const DEFAULT_PAGE_SIZE = 8;

  /**
   * @typedef {Object} CatalogItem
   * @property {HTMLElement} element - Backing DOM row element.
   * @property {string} category - Validated item category ("ai" | "systems" | "web" | "other").
   * @property {boolean} live - Whether the project has a verified live demo.
   * @property {number} stars - Non-negative integer star count.
   * @property {string} searchNormalized - Accent-folded, lowercase searchable text.
   */

  /**
   * @typedef {Object} CatalogFilterState
   * @property {"all"|"ai"|"systems"|"web"|"live"} category - Active filter tab.
   * @property {string} query - Raw bounded search string (<= 100 chars).
   * @property {number} [limit] - Maximum visible matched rows (defaults to 8).
   */

  /**
   * @typedef {Object} CatalogResult
   * @property {CatalogItem[]} matches - Ordered items matching category and query.
   * @property {number} visibleCount - Count of matched items shown under current limit.
   * @property {number} totalMatches - Total matched items across all pages.
   * @property {boolean} hasActiveFilter - True when category !== "all" or query is non-empty.
   */

  /**
   * Fold Vietnamese diacritics and lowercase for accent-insensitive matching.
   * @param {unknown} value
   * @returns {string}
   */
  function normalizeText(value) {
    if (typeof value !== "string") return "";
    return value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  }

  function normalizeCategory(value) {
    const candidate = typeof value === "string" ? value.trim().toLowerCase() : "";
    return VALID_CATEGORIES.has(candidate) ? candidate : "all";
  }

  function normalizeQuery(value) {
    return typeof value === "string" ? value.trim().slice(0, MAX_QUERY_LENGTH) : "";
  }

  function clampLimit(value) {
    const parsed = Number.isFinite(value) ? Math.floor(value) : DEFAULT_PAGE_SIZE;
    return parsed > 0 ? parsed : DEFAULT_PAGE_SIZE;
  }

  /**
   * Validate `?category=...&q=...` at the URL boundary.
   * Rejects unknown categories back to "all" and clamps query length <= 100 chars.
   * @param {string} [searchString]
   * @returns {CatalogFilterState}
   */
  function parseQueryState(searchString) {
    const fallback = { category: "all", query: "", limit: DEFAULT_PAGE_SIZE };
    if (typeof searchString !== "string" || !searchString) return fallback;
    try {
      const params = new URLSearchParams(searchString);
      return {
        category: normalizeCategory(params.get("category")),
        query: normalizeQuery(params.get("q")),
        limit: DEFAULT_PAGE_SIZE,
      };
    } catch {
      return fallback;
    }
  }

  /**
   * Serialize non-default catalog state to a query string ("" when default).
   * @param {Partial<CatalogFilterState>} [state]
   * @returns {string}
   */
  function buildSearchQueryString(state) {
    const params = new URLSearchParams();
    const category = normalizeCategory(state?.category);
    const query = normalizeQuery(state?.query);
    if (category !== "all") params.set("category", category);
    if (query) params.set("q", query);
    const serialized = params.toString();
    return serialized ? `?${serialized}` : "";
  }

  /**
   * Extract and validate project metadata at the DOM dataset boundary.
   * @param {HTMLElement} rowElement
   * @returns {CatalogItem|null}
   */
  function parseProjectRow(rowElement) {
    if (!rowElement || !rowElement.dataset) return null;
    const rawCategory = (rowElement.dataset.category || "").trim().toLowerCase();
    const category = ROW_CATEGORIES.has(rawCategory) ? rawCategory : "other";
    const live = rowElement.dataset.live === "true";
    const parsedStars = Number.parseInt(rowElement.dataset.stars || "0", 10);
    const stars = Number.isFinite(parsedStars) && parsedStars >= 0 ? parsedStars : 0;
    const rawSearch = rowElement.dataset.search || rowElement.textContent || "";
    return {
      element: rowElement,
      category,
      live,
      stars,
      searchNormalized: normalizeText(rawSearch),
    };
  }

  /**
   * Pure deterministic filter & pagination evaluation.
   * @param {CatalogItem[]} items
   * @param {Partial<CatalogFilterState>} [state]
   * @returns {CatalogResult}
   */
  function evaluateCatalog(items, state) {
    const safeItems = Array.isArray(items) ? items : [];
    const category = normalizeCategory(state?.category);
    const queryNormalized = normalizeText(normalizeQuery(state?.query));
    const limit = clampLimit(state?.limit);

    const matches = safeItems.filter((item) => {
      if (!item) return false;
      const matchesCategory =
        category === "all" ||
        (category === "live" ? Boolean(item.live) : item.category === category);
      if (!matchesCategory) return false;
      if (!queryNormalized) return true;
      return typeof item.searchNormalized === "string" && item.searchNormalized.includes(queryNormalized);
    });

    const totalMatches = matches.length;
    const visibleCount = Math.min(limit, totalMatches);
    const hasActiveFilter = category !== "all" || queryNormalized.length > 0;
    return { matches, visibleCount, totalMatches, hasActiveFilter };
  }

  const root = typeof window !== "undefined" ? window : globalThis;
  root.ThanhTechCatalog = Object.freeze({
    VALID_CATEGORIES,
    DEFAULT_PAGE_SIZE,
    MAX_QUERY_LENGTH,
    normalizeText,
    parseQueryState,
    buildSearchQueryString,
    parseProjectRow,
    evaluateCatalog,
  });
})();
