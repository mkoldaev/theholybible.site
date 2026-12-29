import { BROWSER_LOCALE_MAP, getUiStrings } from "./i18n.js?v=3";
import { FullTextSearchIndex } from "./search_engine.js?v=4";

const STORAGE_KEYS = {
  prefs: "thb_prefs_v1",
  lastPos: "thb_last_pos_v1",
  bookmarks: "thb_bookmarks_v1",
};

const DEFAULT_PREFS = {
  fontSize: 20,
  fontFamily: "serif", // serif | sans
  lineHeight: 1.75,
  width: "medium", // narrow | medium | wide | full
  verseLayout: "lines", // lines | paragraph
  theme: "paper", // paper | light | dark | system
};

const WIDTH_CYCLE = ["narrow", "medium", "wide", "full"];
const THEME_CYCLE = ["paper", "light", "dark"];

const state = {
  languages: [],
  langsByCode: new Map(),
  langCode: "en",
  meta: null,
  bookId: 1,
  chapter: 1,
  targetVerse: null,
  selectedVerse: null,
  expandedBookId: 1,
  testamentFilter: "all",
  sidebarSearchQuery: "",
  sidebarSearchResults: [],
  sidebarSearchTotal: 0,
  sidebarSearchSpecs: [],
  sidebarSearchRendered: 0,
  searchScope: "all",
  searchResults: [],
  searchTotal: 0,
  searchSpecs: [],
  searchRenderedCount: 0,
  bookCache: new Map(), // `${lang}:${bookId}` -> bookJson
  metaCache: new Map(), // lang -> metaJson
  searchCache: new Map(), // lang -> flat index array
  prefs: loadPrefs(),
  bookmarks: loadBookmarks(),
  isFullscreen: false,
  hudTimer: null,
  ui: getUiStrings("en"),
  j2meCatalogMap: null,
  j2meCatalogPromise: null,
  pdfCatalogMap: null,
  pdfCatalogPromise: null,
  navToken: 0,
};

// ==================== DOM Elements ====================
const $ = (id) => document.getElementById(id);
const els = {
  brandLink: $("brandLink"),
  brandTitle: $("brandTitle"),
  footerPdfLink: $("footerPdfLink"),
  footerJ2meLink: $("footerJ2meLink"),
  pdfCard: $("pdfCard"),
  j2meCard: $("j2meCard"),
  currentRefLabel: $("currentRefLabel"),
  currentLangLabel: $("currentLangLabel"),
  btnToggleSidebar: $("btnToggleSidebar"),
  btnCloseSidebar: $("btnCloseSidebar"),
  btnOpenPicker: $("btnOpenPicker"),
  btnOpenLangs: $("btnOpenLangs"),
  btnFontDec: $("btnFontDec"),
  btnFontInc: $("btnFontInc"),
  btnOpenAppearance: $("btnOpenAppearance"),
  btnOpenSearch: $("btnOpenSearch"),
  btnOpenBookmarks: $("btnOpenBookmarks"),
  btnOpenPdf: $("btnOpenPdf"),
  btnSidebarPdf: $("btnSidebarPdf"),
  sidebarPdfLabel: $("sidebarPdfLabel"),
  btnOpenJ2me: $("btnOpenJ2me"),
  btnSidebarJ2me: $("btnSidebarJ2me"),
  sidebarJ2meLabel: $("sidebarJ2meLabel"),
  btnToggleFullscreen: $("btnToggleFullscreen"),
  bookmarksCountBadge: $("bookmarksCountBadge"),
  sidebar: $("sidebar"),
  sidebarBackdrop: $("sidebarBackdrop"),
  sidebarSearchInput: $("sidebarSearchInput"),
  btnClearSidebarSearch: $("btnClearSidebarSearch"),
  sidebarSearchStatus: $("sidebarSearchStatus"),
  tabCurrentBook: $("tabCurrentBook"),
  testamentTabs: $("testamentTabs"),
  booksList: $("booksList"),
  readerStage: $("readerStage"),
  readerContainer: $("readerContainer"),
  translationBadge: $("translationBadge"),
  chapterTitle: $("chapterTitle"),
  chapterSubtitle: $("chapterSubtitle"),
  versesContainer: $("versesContainer"),
  btnPrevChapter: $("btnPrevChapter"),
  btnNextChapter: $("btnNextChapter"),
  prevChapterLabel: $("prevChapterLabel"),
  nextChapterLabel: $("nextChapterLabel"),
  appearancePopover: $("appearancePopover"),
  btnResetAppearance: $("btnResetAppearance"),
  fontSizeValue: $("fontSizeValue"),
  fontSizeSlider: $("fontSizeSlider"),
  popFontDec: $("popFontDec"),
  popFontInc: $("popFontInc"),
  fontFamilyGroup: $("fontFamilyGroup"),
  lineHeightGroup: $("lineHeightGroup"),
  widthGroup: $("widthGroup"),
  verseLayoutGroup: $("verseLayoutGroup"),
  themeGroup: $("themeGroup"),
  fsHud: $("fsHud"),
  fsPrevChapter: $("fsPrevChapter"),
  fsNextChapter: $("fsNextChapter"),
  fsRefLabel: $("fsRefLabel"),
  fsFontDec: $("fsFontDec"),
  fsFontInc: $("fsFontInc"),
  fsFontVal: $("fsFontVal"),
  fsWidthCycle: $("fsWidthCycle"),
  fsThemeCycle: $("fsThemeCycle"),
  fsExitBtn: $("fsExitBtn"),
  verseToolbar: $("verseToolbar"),
  verseToolbarRef: $("verseToolbarRef"),
  vtCopy: $("vtCopy"),
  vtShare: $("vtShare"),
  vtBookmark: $("vtBookmark"),
  vtClose: $("vtClose"),
  langsModal: $("langsModal"),
  langsCountSub: $("langsCountSub"),
  langSearchInput: $("langSearchInput"),
  langsList: $("langsList"),
  searchModal: $("searchModal"),
  scriptureSearchInput: $("scriptureSearchInput"),
  searchScopes: $("searchScopes"),
  searchStatus: $("searchStatus"),
  searchResults: $("searchResults"),
  bookmarksModal: $("bookmarksModal"),
  bookmarksList: $("bookmarksList"),
  pdfModal: $("pdfModal"),
  pdfModalTitle: $("pdfModalTitle"),
  pdfModalSub: $("pdfModalSub"),
  pdfModalBody: $("pdfModalBody"),
  j2meModal: $("j2meModal"),
  j2meModalTitle: $("j2meModalTitle"),
  j2meModalSub: $("j2meModalSub"),
  j2meModalBody: $("j2meModalBody"),
  toast: $("toast"),
  metaThemeColor: $("metaThemeColor"),
};

// ==================== Persistence ====================
function loadPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.prefs);
    if (!raw) return { ...DEFAULT_PREFS };
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs() {
  try {
    localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(state.prefs));
  } catch {}
}

function loadBookmarks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.bookmarks);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveBookmarks() {
  try {
    localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(state.bookmarks));
  } catch {}
  updateBookmarkBadge();
}

function saveLastPosition() {
  try {
    localStorage.setItem(
      STORAGE_KEYS.lastPos,
      JSON.stringify({ lang: state.langCode, book: state.bookId, chapter: state.chapter })
    );
  } catch {}
}

function loadLastPosition() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.lastPos);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// ==================== Helpers ====================
function isDesktop() {
  return window.innerWidth >= 1024;
}

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => els.toast.classList.add("hidden"), 2200);
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function detectBrowserLang() {
  const navLangs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || "en"];
  for (const raw of navLangs) {
    const primary = String(raw).toLowerCase().split("-")[0];
    if (state.langsByCode.has(primary)) return primary;
    const mapped = BROWSER_LOCALE_MAP[primary];
    if (mapped && state.langsByCode.has(mapped)) return mapped;
  }
  return "en";
}

function parseRoute() {
  const path = window.location.pathname.replace(/^\/+|\/+$/g, "");
  const hash = window.location.hash || "";
  const vMatch = hash.match(/^#v(\d+)$/);
  const verse = vMatch ? parseInt(vMatch[1], 10) : null;

  if (!path) return { lang: null, book: null, chapter: null, verse };
  const parts = path.split("/");
  const lang = parts[0] && state.langsByCode.has(parts[0]) ? parts[0] : null;
  if (!lang) return { lang: null, book: null, chapter: null, verse };
  const book = parts[1] ? parseInt(parts[1], 10) : 1;
  const chapter = parts[2] ? parseInt(parts[2], 10) : 1;
  return {
    lang,
    book: Number.isFinite(book) && book >= 1 && book <= 66 ? book : 1,
    chapter: Number.isFinite(chapter) && chapter >= 1 ? chapter : 1,
    verse,
  };
}

function updateUrl(replace = false) {
  const hash = state.targetVerse ? `#v${state.targetVerse}` : "";
  const target = `/${state.langCode}/${state.bookId}/${state.chapter}${hash}`;
  if (window.location.pathname + window.location.hash !== target) {
    if (replace) {
      history.replaceState({ lang: state.langCode, book: state.bookId, chapter: state.chapter }, "", target);
    } else {
      history.pushState({ lang: state.langCode, book: state.bookId, chapter: state.chapter }, "", target);
    }
  }
}

// ==================== Preferences & Theme ====================
function resolveEffectiveTheme(mode) {
  if (mode === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "paper";
  }
  return mode;
}

function applyPrefs() {
  const p = state.prefs;
  const effectiveTheme = resolveEffectiveTheme(p.theme);
  document.documentElement.dataset.theme = effectiveTheme;
  document.body.dataset.width = p.width;
  document.body.dataset.vlayout = p.verseLayout;

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty("--reader-font-size", `${p.fontSize}px`);
  rootStyle.setProperty("--reader-line-height", String(p.lineHeight));
  rootStyle.setProperty("--reader-font", p.fontFamily === "sans" ? "var(--font-sans)" : "var(--font-serif)");

  const themeBgColors = { paper: "#FAF8F4", light: "#FFFFFF", dark: "#141414" };
  if (els.metaThemeColor) {
    els.metaThemeColor.setAttribute("content", themeBgColors[effectiveTheme] || "#FAF8F4");
  }

  // Sync controls
  els.fontSizeValue.textContent = `${p.fontSize}px`;
  els.fontSizeSlider.value = String(p.fontSize);
  els.fsFontVal.textContent = `${p.fontSize}px`;

  els.fontFamilyGroup.querySelectorAll(".seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.font === p.fontFamily);
  });
  els.lineHeightGroup.querySelectorAll(".seg-btn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.lh) === Number(p.lineHeight));
  });
  els.widthGroup.querySelectorAll(".seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.width === p.width);
  });
  els.verseLayoutGroup.querySelectorAll(".seg-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.vlayout === p.verseLayout);
  });
  els.themeGroup.querySelectorAll(".theme-chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.themeVal === p.theme);
  });
}

function changeFontSize(delta) {
  const next = Math.max(12, Math.min(42, state.prefs.fontSize + delta));
  if (next === state.prefs.fontSize) return;
  state.prefs.fontSize = next;
  applyPrefs();
  savePrefs();
}

// ==================== Localization ====================
function applyUiTranslations() {
  state.ui = getUiStrings(state.langCode);
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.dataset.i18n;
    if (state.ui[key]) node.textContent = state.ui[key];
  });
  els.sidebarSearchInput.placeholder = state.ui.searchHint;
  els.langSearchInput.placeholder = state.ui.searchLangsHint;
  els.scriptureSearchInput.placeholder = state.ui.searchHint;
  els.langsCountSub.textContent = state.ui.languagesSubtitle.replace("{count}", String(state.languages.length));
  els.btnToggleFullscreen.title = state.ui.fullscreenEnter;
  els.fsExitBtn.title = state.ui.fullscreenExit;
}

// ==================== Data Fetching ====================
async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function loadMeta(langCode) {
  if (state.metaCache.has(langCode)) return state.metaCache.get(langCode);
  const meta = await fetchJson(`/data/${langCode}/meta.json`);
  state.metaCache.set(langCode, meta);
  return meta;
}

async function loadBook(langCode, bookId) {
  const key = `${langCode}:${bookId}`;
  if (state.bookCache.has(key)) return state.bookCache.get(key);
  const data = await fetchJson(`/data/${langCode}/books/${bookId}.json`);
  state.bookCache.set(key, data);
  return data;
}

async function loadSearchIndex(langCode) {
  if (state.searchCache.has(langCode)) return state.searchCache.get(langCode);
  const [raw, meta] = await Promise.all([
    fetchJson(`/data/${langCode}/search.json`),
    loadMeta(langCode),
  ]);
  const index = new FullTextSearchIndex(langCode, meta, raw);
  state.searchCache.set(langCode, index);
  return index;
}

// ==================== Navigation & Rendering ====================
function getBookMeta(bookId) {
  return state.meta?.books.find((b) => b.id === bookId) || null;
}

function getAdjacentChapter(dir) {
  if (!state.meta) return null;
  const books = state.meta.books;
  const idx = books.findIndex((b) => b.id === state.bookId);
  if (idx === -1) return null;
  const curBook = books[idx];

  if (dir < 0) {
    if (state.chapter > 1) return { bookId: curBook.id, bookName: curBook.name, chapter: state.chapter - 1 };
    if (idx > 0) {
      const prevBook = books[idx - 1];
      return { bookId: prevBook.id, bookName: prevBook.name, chapter: prevBook.chapters };
    }
    return null;
  } else {
    if (state.chapter < curBook.chapters) return { bookId: curBook.id, bookName: curBook.name, chapter: state.chapter + 1 };
    if (idx < books.length - 1) {
      const nextBook = books[idx + 1];
      return { bookId: nextBook.id, bookName: nextBook.name, chapter: 1 };
    }
    return null;
  }
}

function renderChapterChrome(bookMeta) {
  const isPsalm = bookMeta.id === 19;
  const chWord = isPsalm ? state.meta.psalmLabel : state.meta.chapterLabel;
  const shortRef = `${bookMeta.name} ${state.chapter}`;

  els.currentRefLabel.textContent = shortRef;
  els.fsRefLabel.textContent = shortRef;
  els.translationBadge.textContent = state.meta.translationName;
  els.chapterTitle.textContent = bookMeta.name;
  els.chapterSubtitle.textContent = `${chWord} ${state.chapter} / ${bookMeta.chapters}`;
  document.title = `${shortRef} — ${state.meta.nativeName} | theholybible.site`;

  const prev = getAdjacentChapter(-1);
  const next = getAdjacentChapter(1);
  els.btnPrevChapter.disabled = !prev;
  els.fsPrevChapter.disabled = !prev;
  els.prevChapterLabel.textContent = prev ? `${prev.bookName} ${prev.chapter}` : "—";

  els.btnNextChapter.disabled = !next;
  els.fsNextChapter.disabled = !next;
  els.nextChapterLabel.textContent = next ? `${next.bookName} ${next.chapter}` : "—";
}

async function navigateTo(langCode, bookId, chapter, { verse = null, replaceUrl = false, scrollTop = true } = {}) {
  clearVerseSelection();
  const token = ++state.navToken;

  const langChanged = !state.meta || state.langCode !== langCode;
  state.langCode = langCode;
  const requestedBookId = bookId || 1;

  // Запускаем загрузку книги параллельно с meta.json для мгновенного переключения языка
  const preBookPromise = loadBook(langCode, requestedBookId).catch(() => null);

  if (langChanged) {
    els.versesContainer.innerHTML = `
      <div class="skeleton-loader">
        <div class="sk-line w90"></div><div class="sk-line w100"></div>
        <div class="sk-line w85"></div><div class="sk-line w95"></div><div class="sk-line w75"></div>
      </div>`;
    try {
      const meta = await loadMeta(langCode);
      if (token !== state.navToken) return;
      state.meta = meta;
    } catch (err) {
      if (token !== state.navToken) return;
      els.versesContainer.innerHTML = `<div class="empty-state">${escapeHtml(state.ui.loadError)}</div>`;
      return;
    }

    document.documentElement.lang = langCode;
    document.documentElement.dir = state.meta.isRtl ? "rtl" : "ltr";
    applyUiTranslations();
    els.brandTitle.textContent = state.meta.iconLabel || "The Holy Bible";
    els.currentLangLabel.innerHTML = `<span class="lang-full-text">${escapeHtml(state.meta.nativeName)}</span><span class="lang-short-code">${escapeHtml(state.langCode.toUpperCase())}</span>`;
    if (els.footerPdfLink) {
      els.footerPdfLink.href = `/pdf/#${encodeURIComponent(state.langCode)}`;
    }
    if (els.footerJ2meLink) {
      els.footerJ2meLink.href = `/j2me/#${encodeURIComponent(state.langCode)}`;
    }
    renderPdfCard(langCode);
    renderJ2meCard(langCode);
  }

  const bookMeta = getBookMeta(bookId) || state.meta.books[0];
  state.bookId = bookMeta.id;
  state.chapter = Math.max(1, Math.min(bookMeta.chapters, chapter || 1));
  state.expandedBookId = state.bookId;
  state.targetVerse = verse;

  // Сразу обновляем заголовок главы, название перевода и кнопки «Предыдущая / Следующая»
  renderChapterChrome(bookMeta);
  updateUrl(replaceUrl);
  saveLastPosition();
  if (state.sidebarSearchQuery.trim()) {
    if (langChanged || state.testamentFilter === "book") {
      runSidebarSearch();
    } else {
      highlightActiveSidebarHit();
    }
  } else {
    renderBooksList();
    const activeBookRow = els.booksList.querySelector(".book-row.active");
    if (activeBookRow) activeBookRow.scrollIntoView({ block: "nearest" });
  }

  try {
    const bookData =
      bookMeta.id === requestedBookId
        ? (await preBookPromise) || (await loadBook(state.langCode, state.bookId))
        : await loadBook(state.langCode, state.bookId);
    if (token !== state.navToken) return;
    renderChapter(bookMeta, bookData);
    if (scrollTop && !verse) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    const nextAdj = getAdjacentChapter(1);
    if (nextAdj && nextAdj.bookId !== state.bookId) {
      loadBook(state.langCode, nextAdj.bookId).catch(() => {});
    }
  } catch (err) {
    if (token !== state.navToken) return;
    els.versesContainer.innerHTML = `<div class="empty-state">${escapeHtml(state.ui.loadError)}</div>`;
  }
}

function renderChapter(bookMeta, bookData) {
  renderChapterChrome(bookMeta);
  const verses = bookData.chapters[String(state.chapter)] || [];

  const bookmarkedSet = new Set(
    state.bookmarks
      .filter((b) => b.lang === state.langCode && b.book === state.bookId && b.chapter === state.chapter)
      .map((b) => b.verse)
  );

  const frag = document.createDocumentFragment();
  for (const [vNum, text] of verses) {
    const div = document.createElement("div");
    div.className = "verse" + (bookmarkedSet.has(vNum) ? " bookmarked" : "");
    div.id = `v${vNum}`;
    div.dataset.verse = String(vNum);
    div.dataset.text = text;

    const numSpan = document.createElement("span");
    numSpan.className = "verse-num";
    numSpan.textContent = String(vNum);

    const textSpan = document.createElement("span");
    textSpan.className = "verse-text";
    textSpan.textContent = text;

    div.append(numSpan, textSpan);
    frag.appendChild(div);
  }
  els.versesContainer.innerHTML = "";
  els.versesContainer.appendChild(frag);

  // Target verse highlight & scroll
  if (state.targetVerse) {
    const targetEl = document.getElementById(`v${state.targetVerse}`);
    if (targetEl) {
      targetEl.classList.add("highlighted");
      requestAnimationFrame(() => {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
  }
}

function renderBooksList() {
  if (!state.meta) return;
  if (state.sidebarSearchQuery.trim()) return;
  const books = state.meta.books.filter((b) => {
    if (state.testamentFilter === "ot" && b.id > 39) return false;
    if (state.testamentFilter === "nt" && b.id <= 39) return false;
    return true;
  });

  const frag = document.createDocumentFragment();
  for (const b of books) {
    const group = document.createElement("div");
    group.className = "book-group";

    const row = document.createElement("button");
    row.type = "button";
    row.className = "book-row" + (b.id === state.bookId ? " active" : "");
    row.innerHTML = `<span>${escapeHtml(b.name)}</span><span class="book-ch-count">${b.chapters}</span>`;
    row.addEventListener("click", () => {
      state.expandedBookId = state.expandedBookId === b.id ? null : b.id;
      renderBooksList();
    });
    group.appendChild(row);

    if (state.expandedBookId === b.id) {
      const grid = document.createElement("div");
      grid.className = "chapters-grid";
      for (let c = 1; c <= b.chapters; c++) {
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "ch-cell" + (b.id === state.bookId && c === state.chapter ? " active" : "");
        cell.textContent = String(c);
        cell.addEventListener("click", () => {
          closeMobileSidebar();
          navigateTo(state.langCode, b.id, c);
        });
        grid.appendChild(cell);
      }
      group.appendChild(grid);
    }

    frag.appendChild(group);
  }
  els.booksList.innerHTML = "";
  els.booksList.appendChild(frag);
}

// ==================== Sidebar Controls ====================
function toggleSidebar() {
  if (isDesktop()) {
    document.body.classList.toggle("sidebar-collapsed");
  } else {
    const open = document.body.classList.toggle("sidebar-open");
    els.sidebarBackdrop.classList.toggle("hidden", !open);
  }
}

function openSidebar() {
  if (isDesktop()) {
    document.body.classList.remove("sidebar-collapsed");
  } else {
    document.body.classList.add("sidebar-open");
    els.sidebarBackdrop.classList.remove("hidden");
  }
  const activeBook = els.booksList.querySelector(".book-row.active");
  if (activeBook) activeBook.scrollIntoView({ block: "center" });
}

function closeMobileSidebar() {
  document.body.classList.remove("sidebar-open");
  els.sidebarBackdrop.classList.add("hidden");
}

// ==================== Fullscreen Mode ====================
function bumpFsHud() {
  if (!state.isFullscreen) return;
  document.body.classList.add("fs-hud-visible");
  clearTimeout(state.hudTimer);
  state.hudTimer = setTimeout(() => {
    if (!els.fsHud.matches(":hover")) {
      document.body.classList.remove("fs-hud-visible");
    }
  }, 3200);
}

async function enterFullscreen() {
  closeAllModals();
  closeAppearancePopover();
  closeMobileSidebar();

  state.isFullscreen = true;
  document.body.classList.add("is-fullscreen");
  bumpFsHud();

  // Нативный Fullscreen API с мягким fallback (например, для iOS Safari)
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      await el.requestFullscreen();
    } else if (!document.webkitFullscreenElement && el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    }
  } catch {
    // Fallback CSS-fullscreen уже активен
  }
}

async function exitFullscreen() {
  state.isFullscreen = false;
  document.body.classList.remove("is-fullscreen", "fs-hud-visible");
  clearTimeout(state.hudTimer);

  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
  } catch {}
}

function toggleFullscreen() {
  if (state.isFullscreen) {
    exitFullscreen();
  } else {
    enterFullscreen();
  }
}

// ==================== Verse Actions & Bookmarks ====================
function selectVerseEl(verseEl) {
  const vNum = parseInt(verseEl.dataset.verse, 10);
  const text = verseEl.dataset.text || "";

  if (state.selectedVerse && state.selectedVerse.verse === vNum) {
    clearVerseSelection();
    return;
  }

  clearVerseSelection();
  verseEl.classList.add("selected");
  const bookMeta = getBookMeta(state.bookId);
  state.selectedVerse = {
    lang: state.langCode,
    book: state.bookId,
    bookName: bookMeta ? bookMeta.name : "",
    chapter: state.chapter,
    verse: vNum,
    text,
  };

  els.verseToolbarRef.textContent = `${state.selectedVerse.bookName} ${state.chapter}:${vNum}`;
  const exists = isBookmarked(state.selectedVerse);
  els.vtBookmark.textContent = exists ? state.ui.bookmarked : state.ui.bookmark;
  els.verseToolbar.classList.remove("hidden");
}

function clearVerseSelection() {
  state.selectedVerse = null;
  els.versesContainer.querySelectorAll(".verse.selected").forEach((v) => v.classList.remove("selected"));
  els.verseToolbar.classList.add("hidden");
}

function isBookmarked(item) {
  return state.bookmarks.some(
    (b) => b.lang === item.lang && b.book === item.book && b.chapter === item.chapter && b.verse === item.verse
  );
}

function updateBookmarkBadge() {
  const count = state.bookmarks.length;
  els.bookmarksCountBadge.textContent = String(count);
  els.bookmarksCountBadge.classList.toggle("hidden", count === 0);
}

function renderBookmarksModal() {
  if (!state.bookmarks.length) {
    els.bookmarksList.innerHTML = `<div class="empty-state">${escapeHtml(state.ui.bookmarksEmpty)}</div>`;
    return;
  }
  const frag = document.createDocumentFragment();
  for (const bm of state.bookmarks) {
    const langInfo = state.langsByCode.get(bm.lang);
    const row = document.createElement("div");
    row.className = "bookmark-item";

    const mainBtn = document.createElement("button");
    mainBtn.type = "button";
    mainBtn.className = "bookmark-main";
    mainBtn.innerHTML = `
      <div class="bookmark-ref">${escapeHtml(bm.bookName)} ${bm.chapter}:${bm.verse} · ${escapeHtml(langInfo?.nativeName || bm.lang)}</div>
      <div class="bookmark-text">${escapeHtml(bm.text)}</div>`;
    mainBtn.addEventListener("click", () => {
      closeModal("bookmarksModal");
      navigateTo(bm.lang, bm.book, bm.chapter, { verse: bm.verse });
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "icon-btn";
    delBtn.title = state.ui.remove;
    delBtn.innerHTML = "&times;";
    delBtn.addEventListener("click", () => {
      state.bookmarks = state.bookmarks.filter(
        (x) => !(x.lang === bm.lang && x.book === bm.book && x.chapter === bm.chapter && x.verse === bm.verse)
      );
      saveBookmarks();
      renderBookmarksModal();
      const vEl = document.getElementById(`v${bm.verse}`);
      if (vEl && bm.lang === state.langCode && bm.book === state.bookId && bm.chapter === state.chapter) {
        vEl.classList.remove("bookmarked");
      }
    });

    row.append(mainBtn, delBtn);
    frag.appendChild(row);
  }
  els.bookmarksList.innerHTML = "";
  els.bookmarksList.appendChild(frag);
}

// ==================== Languages Modal (110 Languages) ====================
function renderLanguagesModal(query = "") {
  const q = query.trim().toLowerCase();
  const filtered = state.languages.filter((l) => {
    if (!q) return true;
    return (
      l.code.toLowerCase().includes(q) ||
      l.nativeName.toLowerCase().includes(q) ||
      (l.englishName || "").toLowerCase().includes(q) ||
      (l.russianName || "").toLowerCase().includes(q) ||
      (l.translationName || "").toLowerCase().includes(q) ||
      (l.countryRu || "").toLowerCase().includes(q)
    );
  });

  if (!filtered.length) {
    els.langsList.innerHTML = `<div class="empty-state">${escapeHtml(state.ui.noResults)}</div>`;
    return;
  }

  const frag = document.createDocumentFragment();
  const appendCard = (lang) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lang-card" + (lang.code === state.langCode ? " active" : "");
    btn.innerHTML = `
      <div class="lang-card-top">
        <span class="lang-native">${escapeHtml(lang.nativeName)}</span>
        <span class="lang-code">${escapeHtml(lang.code)}</span>
      </div>
      <div class="lang-en">${escapeHtml(lang.englishName || lang.russianName || "")}</div>
      <div class="lang-tr">${escapeHtml(lang.translationName || "")}</div>`;
    btn.addEventListener("click", () => {
      closeModal("langsModal");
      navigateTo(lang.code, state.bookId, state.chapter);
    });
    frag.appendChild(btn);
  };

  if (!q && filtered.length > 20) {
    const h1 = document.createElement("div");
    h1.className = "langs-section-title";
    h1.textContent = state.ui.popularLanguages;
    frag.appendChild(h1);
    filtered.slice(0, 12).forEach(appendCard);

    const h2 = document.createElement("div");
    h2.className = "langs-section-title";
    h2.textContent = state.ui.allLanguages;
    frag.appendChild(h2);
    filtered.slice(12).forEach(appendCard);
  } else {
    filtered.forEach(appendCard);
  }

  els.langsList.innerHTML = "";
  els.langsList.appendChild(frag);
}

// ==================== Sidebar Full-Text Search ====================
function clearSidebarSearch() {
  state.sidebarSearchQuery = "";
  state.sidebarSearchResults = [];
  state.sidebarSearchRendered = 0;
  els.sidebarSearchInput.value = "";
  els.btnClearSidebarSearch.classList.add("hidden");
  els.sidebarSearchStatus.classList.add("hidden");
  els.tabCurrentBook.classList.add("hidden");
  if (state.testamentFilter === "book") {
    state.testamentFilter = "all";
    els.testamentTabs.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.testament === "all");
    });
  }
  renderBooksList();
}

function highlightActiveSidebarHit() {
  els.booksList.querySelectorAll(".sidebar-hit").forEach((el) => {
    const isActive =
      Number(el.dataset.book) === state.bookId &&
      Number(el.dataset.chapter) === state.chapter &&
      Number(el.dataset.verse) === state.targetVerse;
    el.classList.toggle("active", isActive);
  });
}

async function runSidebarSearch() {
  const rawQuery = state.sidebarSearchQuery.trim();
  const hasQuery = rawQuery.length > 0;
  els.btnClearSidebarSearch.classList.toggle("hidden", !hasQuery);
  els.tabCurrentBook.classList.toggle("hidden", !hasQuery);

  if (!hasQuery) {
    els.sidebarSearchStatus.classList.add("hidden");
    if (state.testamentFilter === "book") {
      state.testamentFilter = "all";
      els.testamentTabs.querySelectorAll(".tab-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.testament === "all");
      });
    }
    renderBooksList();
    return;
  }

  const lang = state.langCode;
  els.sidebarSearchStatus.classList.remove("hidden");
  if (!state.searchCache.has(lang)) {
    els.sidebarSearchStatus.textContent = state.ui.searchLoading;
  }

  let index;
  try {
    index = await loadSearchIndex(lang);
  } catch {
    els.sidebarSearchStatus.textContent = state.ui.loadError;
    return;
  }

  if (state.sidebarSearchQuery.trim() !== rawQuery || state.langCode !== lang) return;

  const { total, hits, highlightSpecs } = index.search(rawQuery, {
    scope: state.testamentFilter,
    currentBookId: state.bookId,
    limit: 300,
  });

  state.sidebarSearchResults = hits;
  state.sidebarSearchTotal = total;
  state.sidebarSearchSpecs = highlightSpecs;
  state.sidebarSearchRendered = 0;
  els.booksList.innerHTML = "";
  els.booksList.scrollTop = 0;

  if (!hits.length) {
    els.sidebarSearchStatus.textContent = state.ui.noResults;
    els.booksList.innerHTML = `<div class="empty-state">${escapeHtml(state.ui.noResults)}</div>`;
    return;
  }

  els.sidebarSearchStatus.textContent = state.ui.resultsCount.replace("{count}", String(total));
  renderMoreSidebarHits(index);
}

function renderMoreSidebarHits(index) {
  const BATCH = 40;
  const start = state.sidebarSearchRendered;
  const end = Math.min(state.sidebarSearchResults.length, start + BATCH);

  const oldMore = els.booksList.querySelector(".sidebar-load-more");
  if (oldMore) oldMore.remove();

  const frag = document.createDocumentFragment();
  for (let i = start; i < end; i++) {
    const hit = state.sidebarSearchResults[i];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sidebar-hit";
    btn.dataset.book = String(hit.bookId);
    btn.dataset.chapter = String(hit.chapter);
    btn.dataset.verse = String(hit.verse);
    btn.innerHTML = `
      <div class="sidebar-hit-ref">${escapeHtml(hit.bookName)} ${hit.chapter}:${hit.verse}</div>
      <div class="sidebar-hit-text">${index.highlightHtml(hit.text, state.sidebarSearchSpecs, escapeHtml)}</div>`;
    btn.addEventListener("click", () => {
      if (!isDesktop()) closeMobileSidebar();
      navigateTo(state.langCode, hit.bookId, hit.chapter, { verse: hit.verse });
    });
    frag.appendChild(btn);
  }
  state.sidebarSearchRendered = end;

  if (end < state.sidebarSearchResults.length) {
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "sidebar-load-more";
    moreBtn.textContent = `${state.ui.loadMore} (${state.sidebarSearchResults.length - end})`;
    moreBtn.addEventListener("click", () => renderMoreSidebarHits(index));
    frag.appendChild(moreBtn);
  }

  els.booksList.appendChild(frag);
  highlightActiveSidebarHit();
}

// ==================== Full-Text Search ====================
async function runScriptureSearch() {
  const rawQuery = els.scriptureSearchInput.value.trim();
  if (!rawQuery) {
    els.searchStatus.textContent = state.ui.searchTip;
    els.searchResults.innerHTML = "";
    return;
  }

  const lang = state.langCode;
  if (!state.searchCache.has(lang)) {
    els.searchStatus.textContent = state.ui.searchLoading;
  }

  let index;
  try {
    index = await loadSearchIndex(lang);
  } catch {
    els.searchStatus.textContent = state.ui.loadError;
    return;
  }

  if (els.scriptureSearchInput.value.trim() !== rawQuery || state.langCode !== lang) return;

  const { total, hits, highlightSpecs } = index.search(rawQuery, {
    scope: state.searchScope,
    currentBookId: state.bookId,
    limit: 300,
  });

  state.searchResults = hits;
  state.searchTotal = total;
  state.searchSpecs = highlightSpecs;
  state.searchRenderedCount = 0;
  els.searchResults.innerHTML = "";

  if (!hits.length) {
    els.searchStatus.textContent = state.ui.noResults;
    els.searchResults.innerHTML = `<div class="empty-state">${escapeHtml(state.ui.noResults)}</div>`;
    return;
  }

  els.searchStatus.textContent = state.ui.resultsCount.replace("{count}", String(total));
  renderMoreSearchHits(index);
}

function renderMoreSearchHits(index) {
  const BATCH = 50;
  const start = state.searchRenderedCount;
  const end = Math.min(state.searchResults.length, start + BATCH);

  const oldMore = els.searchResults.querySelector(".load-more-btn");
  if (oldMore) oldMore.remove();

  const frag = document.createDocumentFragment();
  for (let i = start; i < end; i++) {
    const hit = state.searchResults[i];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "search-hit";
    btn.innerHTML = `
      <div class="search-hit-ref">${escapeHtml(hit.bookName)} ${hit.chapter}:${hit.verse}</div>
      <div class="search-hit-text">${index.highlightHtml(hit.text, state.searchSpecs, escapeHtml)}</div>`;
    btn.addEventListener("click", () => {
      closeModal("searchModal");
      navigateTo(state.langCode, hit.bookId, hit.chapter, { verse: hit.verse });
    });
    frag.appendChild(btn);
  }
  state.searchRenderedCount = end;

  if (end < state.searchResults.length) {
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "load-more-btn";
    moreBtn.textContent = `${state.ui.loadMore} (${state.searchResults.length - end})`;
    moreBtn.addEventListener("click", () => renderMoreSearchHits(index));
    frag.appendChild(moreBtn);
  }

  els.searchResults.appendChild(frag);
}

// ==================== Modals & Popovers ====================
function openModal(id) {
  closeAppearancePopover();
  const el = $(id);
  if (!el) return;
  el.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeModal(id) {
  const el = $(id);
  if (!el) return;
  el.classList.add("hidden");
  if (!document.querySelector(".modal-overlay:not(.hidden)")) {
    document.body.style.overflow = "";
  }
}

function closeAllModals() {
  document.querySelectorAll(".modal-overlay").forEach((m) => m.classList.add("hidden"));
  document.body.style.overflow = "";
}

function closeAppearancePopover() {
  els.appearancePopover.classList.add("hidden");
  els.btnOpenAppearance.classList.remove("active");
}

// ==================== Event Bindings ====================
function bindEvents() {
  // Sidebar
  els.btnToggleSidebar.addEventListener("click", toggleSidebar);
  els.btnCloseSidebar.addEventListener("click", closeMobileSidebar);
  els.sidebarBackdrop.addEventListener("click", closeMobileSidebar);
  els.btnOpenPicker.addEventListener("click", () => {
    if (state.sidebarSearchQuery.trim()) clearSidebarSearch();
    openSidebar();
  });
  els.fsRefLabel.addEventListener("click", async () => {
    await exitFullscreen();
    openSidebar();
  });

  let sidebarSearchDebounce;
  els.sidebarSearchInput.addEventListener("focus", () => {
    loadSearchIndex(state.langCode).catch(() => {});
  });
  els.sidebarSearchInput.addEventListener("input", () => {
    state.sidebarSearchQuery = els.sidebarSearchInput.value;
    clearTimeout(sidebarSearchDebounce);
    sidebarSearchDebounce = setTimeout(runSidebarSearch, 180);
  });
  els.sidebarSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.sidebarSearchQuery) {
      e.stopPropagation();
      clearSidebarSearch();
    }
  });
  els.btnClearSidebarSearch.addEventListener("click", () => {
    clearSidebarSearch();
    els.sidebarSearchInput.focus();
  });

  els.testamentTabs.addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-btn");
    if (!btn) return;
    state.testamentFilter = btn.dataset.testament;
    els.testamentTabs.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
    if (state.sidebarSearchQuery.trim()) {
      runSidebarSearch();
    } else {
      renderBooksList();
    }
  });

  // Chapter navigation
  const goPrev = () => {
    const prev = getAdjacentChapter(-1);
    if (prev) navigateTo(state.langCode, prev.bookId, prev.chapter);
  };
  const goNext = () => {
    const next = getAdjacentChapter(1);
    if (next) navigateTo(state.langCode, next.bookId, next.chapter);
  };
  els.btnPrevChapter.addEventListener("click", goPrev);
  els.btnNextChapter.addEventListener("click", goNext);
  els.fsPrevChapter.addEventListener("click", goPrev);
  els.fsNextChapter.addEventListener("click", goNext);

  // Font size quick buttons
  els.btnFontDec.addEventListener("click", () => changeFontSize(-2));
  els.btnFontInc.addEventListener("click", () => changeFontSize(2));
  els.popFontDec.addEventListener("click", () => changeFontSize(-1));
  els.popFontInc.addEventListener("click", () => changeFontSize(1));
  els.fsFontDec.addEventListener("click", () => changeFontSize(-2));
  els.fsFontInc.addEventListener("click", () => changeFontSize(2));

  els.fontSizeSlider.addEventListener("input", () => {
    state.prefs.fontSize = parseInt(els.fontSizeSlider.value, 10);
    applyPrefs();
    savePrefs();
  });

  // Appearance popover
  els.btnOpenAppearance.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = els.appearancePopover.classList.toggle("hidden");
    els.btnOpenAppearance.classList.toggle("active", !isHidden);
  });

  document.addEventListener("click", (e) => {
    if (
      !els.appearancePopover.classList.contains("hidden") &&
      !els.appearancePopover.contains(e.target) &&
      !els.btnOpenAppearance.contains(e.target)
    ) {
      closeAppearancePopover();
    }
  });

  els.btnResetAppearance.addEventListener("click", () => {
    state.prefs = { ...DEFAULT_PREFS };
    applyPrefs();
    savePrefs();
  });

  els.fontFamilyGroup.addEventListener("click", (e) => {
    const b = e.target.closest(".seg-btn");
    if (!b) return;
    state.prefs.fontFamily = b.dataset.font;
    applyPrefs();
    savePrefs();
  });

  els.lineHeightGroup.addEventListener("click", (e) => {
    const b = e.target.closest(".seg-btn");
    if (!b) return;
    state.prefs.lineHeight = parseFloat(b.dataset.lh);
    applyPrefs();
    savePrefs();
  });

  els.widthGroup.addEventListener("click", (e) => {
    const b = e.target.closest(".seg-btn");
    if (!b) return;
    state.prefs.width = b.dataset.width;
    applyPrefs();
    savePrefs();
  });

  els.verseLayoutGroup.addEventListener("click", (e) => {
    const b = e.target.closest(".seg-btn");
    if (!b) return;
    state.prefs.verseLayout = b.dataset.vlayout;
    applyPrefs();
    savePrefs();
  });

  els.themeGroup.addEventListener("click", (e) => {
    const b = e.target.closest(".theme-chip");
    if (!b) return;
    state.prefs.theme = b.dataset.themeVal;
    applyPrefs();
    savePrefs();
  });

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (state.prefs.theme === "system") applyPrefs();
  });

  // Fullscreen controls
  els.btnToggleFullscreen.addEventListener("click", toggleFullscreen);
  els.fsExitBtn.addEventListener("click", exitFullscreen);
  els.fsWidthCycle.addEventListener("click", () => {
    const idx = WIDTH_CYCLE.indexOf(state.prefs.width);
    state.prefs.width = WIDTH_CYCLE[(idx + 1) % WIDTH_CYCLE.length];
    applyPrefs();
    savePrefs();
    bumpFsHud();
  });
  els.fsThemeCycle.addEventListener("click", () => {
    const cur = resolveEffectiveTheme(state.prefs.theme);
    const idx = THEME_CYCLE.indexOf(cur);
    state.prefs.theme = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
    applyPrefs();
    savePrefs();
    bumpFsHud();
  });

  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && state.isFullscreen) {
      state.isFullscreen = false;
      document.body.classList.remove("is-fullscreen", "fs-hud-visible");
    }
  });

  document.addEventListener("mousemove", () => {
    if (state.isFullscreen) bumpFsHud();
  }, { passive: true });

  els.readerStage.addEventListener("click", (e) => {
    if (state.isFullscreen && !e.target.closest(".verse") && !e.target.closest(".chapter-nav")) {
      bumpFsHud();
    }
  });

  // Verse click & toolbar
  els.versesContainer.addEventListener("click", (e) => {
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) return;
    const verseEl = e.target.closest(".verse");
    if (!verseEl) return;
    selectVerseEl(verseEl);
  });

  els.vtClose.addEventListener("click", clearVerseSelection);

  els.vtCopy.addEventListener("click", async () => {
    if (!state.selectedVerse) return;
    const v = state.selectedVerse;
    const formatted = `${v.bookName} ${v.chapter}:${v.verse} — ${v.text}`;
    try {
      await navigator.clipboard.writeText(formatted);
      showToast(state.ui.copied);
    } catch {}
  });

  els.vtShare.addEventListener("click", async () => {
    if (!state.selectedVerse) return;
    const v = state.selectedVerse;
    const url = `${window.location.origin}/${v.lang}/${v.book}/${v.chapter}#v${v.verse}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast(state.ui.linkCopied);
    } catch {}
  });

  els.vtBookmark.addEventListener("click", () => {
    if (!state.selectedVerse) return;
    const v = state.selectedVerse;
    const exists = isBookmarked(v);
    if (exists) {
      state.bookmarks = state.bookmarks.filter(
        (b) => !(b.lang === v.lang && b.book === v.book && b.chapter === v.chapter && b.verse === v.verse)
      );
      showToast(state.ui.bookmarkRemoved);
    } else {
      state.bookmarks.unshift({ ...v, savedAt: Date.now() });
      showToast(state.ui.bookmarkAdded);
    }
    saveBookmarks();
    const el = document.getElementById(`v${v.verse}`);
    if (el) el.classList.toggle("bookmarked", !exists);
    els.vtBookmark.textContent = !exists ? state.ui.bookmarked : state.ui.bookmark;
  });

  // Languages Modal
  els.btnOpenLangs.addEventListener("click", () => {
    els.langSearchInput.value = "";
    renderLanguagesModal("");
    openModal("langsModal");
    setTimeout(() => els.langSearchInput.focus(), 40);
  });

  els.langSearchInput.addEventListener("input", () => {
    renderLanguagesModal(els.langSearchInput.value);
  });

  // Search trigger -> sidebar search when normal, modal when fullscreen
  els.btnOpenSearch.addEventListener("click", () => {
    if (state.isFullscreen) {
      openModal("searchModal");
      els.searchStatus.textContent = els.scriptureSearchInput.value.trim() ? els.searchStatus.textContent : state.ui.searchTip;
      setTimeout(() => els.scriptureSearchInput.focus(), 40);
      loadSearchIndex(state.langCode).catch(() => {});
      return;
    }
    openSidebar();
    setTimeout(() => {
      els.sidebarSearchInput.focus();
      els.sidebarSearchInput.select();
    }, 50);
    loadSearchIndex(state.langCode).catch(() => {});
  });

  let searchDebounce;
  els.scriptureSearchInput.addEventListener("input", () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(runScriptureSearch, 180);
  });

  els.searchScopes.addEventListener("click", (e) => {
    const chip = e.target.closest(".scope-chip");
    if (!chip) return;
    state.searchScope = chip.dataset.scope;
    els.searchScopes.querySelectorAll(".scope-chip").forEach((c) => c.classList.toggle("active", c === chip));
    if (els.scriptureSearchInput.value.trim()) runScriptureSearch();
  });

  // Bookmarks Modal
  els.btnOpenBookmarks.addEventListener("click", () => {
    renderBookmarksModal();
    openModal("bookmarksModal");
  });

  // PDF Download Modal (topbar & sidebar)
  const openPdfDownloadModal = () => {
    closeMobileSidebar();
    renderPdfModal(state.langCode);
    openModal("pdfModal");
  };
  if (els.btnOpenPdf) {
    els.btnOpenPdf.addEventListener("click", openPdfDownloadModal);
  }
  if (els.btnSidebarPdf) {
    els.btnSidebarPdf.addEventListener("click", openPdfDownloadModal);
  }

  // J2ME Feature Phone Download Modal (topbar & sidebar)
  const openJ2meDownloadModal = () => {
    closeMobileSidebar();
    renderJ2meModal(state.langCode);
    openModal("j2meModal");
  };
  if (els.btnOpenJ2me) {
    els.btnOpenJ2me.addEventListener("click", openJ2meDownloadModal);
  }
  if (els.btnSidebarJ2me) {
    els.btnSidebarJ2me.addEventListener("click", openJ2meDownloadModal);
  }

  // Close modals
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll(".modal-overlay").forEach((overlay) => {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeModal(overlay.id);
    });
  });

  // Brand link -> Genesis 1 of current language
  els.brandLink.addEventListener("click", (e) => {
    e.preventDefault();
    navigateTo(state.langCode, 1, 1);
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    const inInput = e.target.matches("input, textarea, [contenteditable]");

    if (e.key === "Escape") {
      if (document.querySelector(".modal-overlay:not(.hidden)")) {
        closeAllModals();
        return;
      }
      if (!els.appearancePopover.classList.contains("hidden")) {
        closeAppearancePopover();
        return;
      }
      if (state.selectedVerse) {
        clearVerseSelection();
        return;
      }
      if (state.isFullscreen) {
        exitFullscreen();
        return;
      }
    }

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      els.btnOpenSearch.click();
      return;
    }

    if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === "/") {
      e.preventDefault();
      els.btnOpenSearch.click();
    } else if (e.key === "f" || e.key === "F" || e.key === "а" || e.key === "А") {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key === "b" || e.key === "B") {
      e.preventDefault();
      if (!state.isFullscreen) toggleSidebar();
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      changeFontSize(2);
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      changeFontSize(-2);
    } else if (e.key === "ArrowLeft") {
      state.meta?.isRtl ? goNext() : goPrev();
    } else if (e.key === "ArrowRight") {
      state.meta?.isRtl ? goPrev() : goNext();
    }
  });

  // Browser back/forward
  window.addEventListener("popstate", () => {
    const r = parseRoute();
    if (r.lang) {
      navigateTo(r.lang, r.book || 1, r.chapter || 1, { verse: r.verse, replaceUrl: true });
    }
  });
}

// ==================== Bootstrap ====================
async function ensurePdfCatalog() {
  if (state.pdfCatalogMap) return state.pdfCatalogMap;
  if (!state.pdfCatalogPromise) {
    state.pdfCatalogPromise = fetchJson("/pdf/catalog.json?v=1.0.0")
      .then((cat) => {
        state.pdfVersion = cat.version || "1.0.0";
        const map = new Map();
        for (const item of cat.languages || []) {
          map.set(item.code, item);
        }
        state.pdfCatalogMap = map;
        return map;
      })
      .catch(() => null);
  }
  return state.pdfCatalogPromise;
}

function buildPdfRowHtml(langCode, entry) {
  const codeEnc = encodeURIComponent(langCode);
  const fileName = entry.file || `${langCode}bible.pdf`;
  const pdfUrl = `/pdf/${codeEnc}/${encodeURIComponent(fileName)}`;
  const metaParts = [
    formatJ2meSize(entry.size),
    entry.pages ? `${entry.pages} ${state.ui.pdfPages || "pages"}` : "",
    entry.bookmarks ? `${entry.bookmarks} ${state.ui.pdfBookmarks || "bookmarks"}` : "",
  ].filter(Boolean);

  return `
    <div class="j2me-vol-row">
      <div class="j2me-vol-info">
        <span class="j2me-vol-name">${escapeHtml(state.ui.j2meFull || "Full Bible (66 books)")}</span>
        <span class="j2me-vol-meta">
          <span>${escapeHtml(metaParts.join(" · "))}</span>
        </span>
      </div>
      <div class="j2me-vol-actions">
        <a class="j2me-dl-btn primary" href="${pdfUrl}" download="${escapeHtml(fileName)}" title="${escapeHtml(fileName)}">&darr; .PDF</a>
        <a class="j2me-dl-btn" href="${pdfUrl}" target="_blank" rel="noopener">${escapeHtml(state.ui.pdfOpen || "Open PDF")}</a>
      </div>
    </div>`;
}

async function renderPdfModal(langCode) {
  if (!els.pdfModalBody) return;
  const nativeTitle = state.meta?.nativeName || langCode.toUpperCase();
  const pdfTitle = state.ui.pdfTitle || "Download Bible in PDF";
  const pdfDesc = state.ui.pdfDesc || "Offline book-format PDF (B5, 66 books) with left sidebar bookmarks and full-text search.";
  const pdfAllLink = state.ui.pdfAllLink || "All 110 languages (PDF)";
  if (els.pdfModalTitle) els.pdfModalTitle.textContent = pdfTitle;
  if (els.pdfModalSub) els.pdfModalSub.textContent = `${nativeTitle} (${langCode.toUpperCase()}) · B5 · .PDF`;
  els.pdfModalBody.innerHTML = `<div class="empty-state">Loading...</div>`;

  const map = await ensurePdfCatalog();
  const codeEnc = encodeURIComponent(langCode);
  if (!map || !map.has(langCode)) {
    els.pdfModalBody.innerHTML = `
      <p class="j2me-modal-desc">${escapeHtml(pdfDesc)}</p>
      <div class="j2me-card-foot">
        <a href="/pdf/#${codeEnc}">${escapeHtml(pdfAllLink)} &rarr;</a>
      </div>`;
    return;
  }

  const entry = map.get(langCode);
  const rowHtml = buildPdfRowHtml(langCode, entry);
  els.pdfModalBody.innerHTML = `
    <p class="j2me-modal-desc">${escapeHtml(pdfDesc)}</p>
    <div class="j2me-vols">${rowHtml}</div>
    <div class="j2me-card-foot">
      <a href="https://github.com/mkoldaev/BiblePDF" target="_blank" rel="noopener">GitHub (BiblePDF) &rarr;</a>
      <a href="/pdf/#${codeEnc}">${escapeHtml(pdfAllLink)} &rarr;</a>
    </div>`;
}

async function renderPdfCard(langCode) {
  const nativeTitle = state.meta?.nativeName || langCode.toUpperCase();
  const pdfTitle = state.ui.pdfTitle || "Download Bible in PDF";
  const pdfDesc = state.ui.pdfDesc || "Offline book-format PDF (B5, 66 books) with left sidebar bookmarks and full-text search.";
  const pdfAllLink = state.ui.pdfAllLink || "All 110 languages (PDF)";
  if (els.sidebarPdfLabel) {
    els.sidebarPdfLabel.textContent = `${pdfTitle} (${langCode.toUpperCase()})`;
  }
  if (!els.pdfCard) return;
  const map = await ensurePdfCatalog();
  if (!map || state.langCode !== langCode) return;

  const entry = map.get(langCode);
  if (!entry) {
    els.pdfCard.classList.add("hidden");
    return;
  }

  const codeEnc = encodeURIComponent(langCode);
  const rowHtml = buildPdfRowHtml(langCode, entry);

  els.pdfCard.innerHTML = `
    <div class="j2me-card-head">
      <span class="j2me-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="9" y1="13" x2="15" y2="13"/>
          <line x1="9" y1="17" x2="13" y2="17"/>
        </svg>
      </span>
      <div>
        <h2 class="j2me-title">${escapeHtml(pdfTitle)} &mdash; ${escapeHtml(nativeTitle)}</h2>
        <p class="j2me-desc">${escapeHtml(pdfDesc)}</p>
      </div>
    </div>
    <div class="j2me-vols">${rowHtml}</div>
    <div class="j2me-card-foot">
      <a href="https://github.com/mkoldaev/BiblePDF" target="_blank" rel="noopener">GitHub (BiblePDF) &rarr;</a>
      <a href="/pdf/#${codeEnc}">${escapeHtml(pdfAllLink)} &rarr;</a>
    </div>`;
  els.pdfCard.classList.remove("hidden");
}

async function ensureJ2meCatalog() {
  if (state.j2meCatalogMap) return state.j2meCatalogMap;
  if (!state.j2meCatalogPromise) {
    state.j2meCatalogPromise = fetchJson("/j2me/catalog.json?v=1.1.0")
      .then((cat) => {
        state.j2meVersion = cat.version || "1.1.0";
        const map = new Map();
        for (const item of cat.languages || []) {
          map.set(item.code, item);
        }
        state.j2meCatalogMap = map;
        return map;
      })
      .catch(() => null);
  }
  return state.j2meCatalogPromise;
}

function formatJ2meSize(bytes) {
  const kb = bytes / 1024;
  return kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${Math.round(kb)} KB`;
}

function getJ2meVolumeLabel(kind) {
  if (kind === "full") return state.ui.j2meFull;
  if (kind === "ot") return `${state.ui.oldTestament} (39)`;
  if (kind === "nt") return `${state.ui.newTestament} (27)`;
  if (kind === "ot1") return state.ui.j2meOt1;
  if (kind === "ot2") return state.ui.j2meOt2;
  return kind;
}

function buildJ2meVolumesHtml(langCode, entry) {
  const ordered = [...entry.volumes].sort((a, b) => {
    const aNokia = a.nokia3110 ? 0 : 1;
    const bNokia = b.nokia3110 ? 0 : 1;
    if (aNokia !== bNokia) return aNokia - bNokia;
    const order = { full: 0, ot: 1, ot1: 1, ot2: 2, nt: 3 };
    return (order[a.kind] ?? 9) - (order[b.kind] ?? 9);
  });

  const codeEnc = encodeURIComponent(langCode);
  const vq = state.j2meVersion ? `?v=${encodeURIComponent(state.j2meVersion)}` : "";
  return ordered
    .map((vol) => {
      const jarUrl = `/j2me/${codeEnc}/${encodeURIComponent(vol.jar)}${vq}`;
      const jadUrl = `/j2me/${codeEnc}/${encodeURIComponent(vol.jad)}${vq}`;
      const badge = vol.nokia3110
        ? `<span class="j2me-nokia-badge">${escapeHtml(state.ui.j2meNokia)}</span>`
        : "";
      const primaryCls = vol.nokia3110 ? " primary" : "";
      return `
        <div class="j2me-vol-row">
          <div class="j2me-vol-info">
            <span class="j2me-vol-name">${escapeHtml(getJ2meVolumeLabel(vol.kind))}</span>
            <span class="j2me-vol-meta">
              <span>${escapeHtml(formatJ2meSize(vol.size))}</span>
              ${badge}
            </span>
          </div>
          <div class="j2me-vol-actions">
            <a class="j2me-dl-btn${primaryCls}" href="${jarUrl}" download="${escapeHtml(vol.jar)}" title="${escapeHtml(vol.jar)}">&darr; .JAR</a>
            <a class="j2me-dl-btn" href="${jadUrl}" download="${escapeHtml(vol.jad)}" title="${escapeHtml(vol.jad)}">&darr; .JAD</a>
          </div>
        </div>`;
    })
    .join("");
}

async function renderJ2meModal(langCode) {
  if (!els.j2meModalBody) return;
  const nativeTitle = state.meta?.nativeName || langCode.toUpperCase();
  if (els.j2meModalTitle) els.j2meModalTitle.textContent = state.ui.j2meTitle;
  if (els.j2meModalSub) els.j2meModalSub.textContent = `${nativeTitle} (${langCode.toUpperCase()}) · .JAR + .JAD`;
  els.j2meModalBody.innerHTML = `<div class="empty-state">Loading...</div>`;

  const map = await ensureJ2meCatalog();
  const codeEnc = encodeURIComponent(langCode);
  if (!map || !map.has(langCode)) {
    els.j2meModalBody.innerHTML = `
      <p class="j2me-modal-desc">${escapeHtml(state.ui.j2meDesc)}</p>
      <div class="j2me-card-foot">
        <a href="/j2me/simple.html#${codeEnc}">${escapeHtml(state.ui.j2meSimpleLink)} &rarr;</a>
        <a href="/j2me/#${codeEnc}">${escapeHtml(state.ui.j2meAllLink)} &rarr;</a>
      </div>`;
    return;
  }

  const entry = map.get(langCode);
  const rowsHtml = buildJ2meVolumesHtml(langCode, entry);
  els.j2meModalBody.innerHTML = `
    <p class="j2me-modal-desc">${escapeHtml(state.ui.j2meDesc)}</p>
    <div class="j2me-vols">${rowsHtml}</div>
    <div class="j2me-card-foot">
      <a href="/j2me/simple.html#${codeEnc}">${escapeHtml(state.ui.j2meSimpleLink)} &rarr;</a>
      <a href="/j2me/#${codeEnc}">${escapeHtml(state.ui.j2meAllLink)} &rarr;</a>
    </div>`;
}

async function renderJ2meCard(langCode) {
  const nativeTitle = state.meta?.nativeName || langCode.toUpperCase();
  if (els.sidebarJ2meLabel) {
    els.sidebarJ2meLabel.textContent = `${state.ui.j2meTitle} (${langCode.toUpperCase()})`;
  }
  if (!els.j2meCard) return;
  const map = await ensureJ2meCatalog();
  if (!map || state.langCode !== langCode) return;

  const entry = map.get(langCode);
  if (!entry || !entry.volumes || !entry.volumes.length) {
    els.j2meCard.classList.add("hidden");
    return;
  }

  const codeEnc = encodeURIComponent(langCode);
  const rowsHtml = buildJ2meVolumesHtml(langCode, entry);

  els.j2meCard.innerHTML = `
    <div class="j2me-card-head">
      <span class="j2me-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="6" y="2" width="12" height="20" rx="2"/>
          <rect x="8.5" y="4.5" width="7" height="6" rx="0.8"/>
          <line x1="9" y1="14" x2="9.01" y2="14"/>
          <line x1="12" y1="14" x2="12.01" y2="14"/>
          <line x1="15" y1="14" x2="15.01" y2="14"/>
          <line x1="9" y1="17" x2="9.01" y2="17"/>
          <line x1="12" y1="17" x2="12.01" y2="17"/>
          <line x1="15" y1="17" x2="15.01" y2="17"/>
        </svg>
      </span>
      <div>
        <h2 class="j2me-title">${escapeHtml(state.ui.j2meTitle)} &mdash; ${escapeHtml(nativeTitle)}</h2>
        <p class="j2me-desc">${escapeHtml(state.ui.j2meDesc)}</p>
      </div>
    </div>
    <div class="j2me-vols">${rowsHtml}</div>
    <div class="j2me-card-foot">
      <a href="/j2me/simple.html#${codeEnc}">${escapeHtml(state.ui.j2meSimpleLink)} &rarr;</a>
      <a href="/j2me/#${codeEnc}">${escapeHtml(state.ui.j2meAllLink)} &rarr;</a>
    </div>`;
  els.j2meCard.classList.remove("hidden");
}

async function init() {
  applyPrefs();
  updateBookmarkBadge();
  bindEvents();

  try {
    state.languages = await fetchJson("/data/languages.json");
    state.langsByCode = new Map(state.languages.map((l) => [l.code, l]));
  } catch (err) {
    els.chapterTitle.textContent = "Error loading languages";
    return;
  }

  const route = parseRoute();
  const last = loadLastPosition();

  let initLang = route.lang;
  let initBook = route.book;
  let initChapter = route.chapter;

  if (!initLang) {
    if (last && state.langsByCode.has(last.lang)) {
      initLang = last.lang;
      initBook = last.book || 1;
      initChapter = last.chapter || 1;
    } else {
      initLang = detectBrowserLang();
      initBook = 1;
      initChapter = 1;
    }
  }

  await navigateTo(initLang, initBook, initChapter, {
    verse: route.verse,
    replaceUrl: !route.lang,
  });
}

init();
