/**
 * Клиентский полнотекстовый поисковый движок для theholybible.site (110 языков).
 *
 * Возможности (как в BibleAndroid FTS5 + BibleFullSearch):
 *  - Инвертированный индекс по точным словам и основам (стеммам)
 *  - Ранжирование по BM25 (k1 = 1.5, b = 0.75) с бустом точных совпадений и близости фразы
 *  - Snowball-стеммер для русского/украинского/белорусского + стеммер для английского
 *  - Универсальное снятие диакритики для всех 110 языков (греческий, церковнославянский,
 *    европейские языки, арабские огласовки, еврейский никуд) + нормализация ё -> е
 *  - Поддержка: точных фраз в кавычках ("да будет свет"), префиксов (возлюб*),
 *    автоматического префикса и словоформ, оператора OR и исключения -слово
 *  - Поддержка CJK и языков без пробелов (zh, jap, th, lo, km, my)
 *  - Умная подсветка всех найденных словоформ в оригинальном тексте стиха
 */

const NO_SPACE_LANGS = new Set(["zh", "jap", "th", "lo", "km", "my"]);
const TRIGRAM_LANGS = new Set(["zh", "jap", "th", "lo", "km", "my", "ko"]);
const SLAVIC_CYR_LANGS = new Set(["ru", "uk", "be", "cu", "bg", "sr", "mk"]);
const SLAVIC_LAT_LANGS = new Set(["pl", "cs", "sk", "hr", "bs", "sl"]);
const GERMANIC_LANGS = new Set(["de", "du", "sv", "no", "da", "af", "is"]);
const ROMANCE_LANGS = new Set(["es", "pt", "fr", "it", "ro", "ca", "gl", "la"]);
const ARABIC_SCRIPT_LANGS = new Set(["ara", "fa", "ur", "ps", "sd", "ug"]);

const RU_VOWELS = new Set(["а", "е", "и", "о", "у", "ы", "э", "ю", "я"]);

const RU_PERFECTIVE_1 = ["вшись", "вши", "в"];
const RU_PERFECTIVE_2 = ["ившись", "ывшись", "ивши", "ывши", "ив", "ыв"];
const RU_ADJECTIVE = [
  "ими", "ыми", "его", "ого", "ему", "ому", "ее", "ие", "ые", "ое",
  "ей", "ий", "ый", "ой", "ем", "им", "ым", "ом", "их", "ых",
  "ую", "юю", "ая", "яя", "ою", "ею",
];
const RU_PARTICIPLE_1 = ["ем", "нн", "вш", "ющ", "щ"];
const RU_PARTICIPLE_2 = ["ивш", "ывш", "ующ"];
const RU_REFLEXIVE = ["ся", "сь"];
const RU_VERB_1 = [
  "ете", "йте", "ешь", "нно", "ла", "на", "ли", "ем", "ло", "но",
  "ет", "ют", "ны", "ть", "й", "л", "н",
];
const RU_VERB_2 = [
  "ейте", "уйте", "ила", "ыла", "ена", "ите", "или", "ыли", "ило", "ыло",
  "ено", "ует", "уют", "ены", "ить", "ыть", "ишь", "ей", "уй", "ил",
  "ыл", "им", "ым", "ен", "ят", "ит", "ыт", "ую", "ю",
];
const RU_NOUN = [
  "иями", "ями", "ами", "ией", "иям", "ием", "иях", "ев", "ов", "ие",
  "ье", "еи", "ии", "ей", "ой", "ий", "ям", "ем", "ам", "ом", "ах",
  "ях", "ию", "ью", "ия", "ья", "а", "е", "и", "й", "о", "у", "ы", "ь", "ю", "я",
];
const RU_SUPERLATIVE = ["ейше", "ейш"];
const RU_DERIVATIONAL = ["ость", "ост"];

function removeLongestSuffix(word, rv, suffixes) {
  const region = word.slice(rv);
  let best = 0;
  for (let i = 0; i < suffixes.length; i++) {
    const s = suffixes[i];
    if (s.length > best && region.endsWith(s)) best = s.length;
  }
  return best > 0 ? word.slice(0, word.length - best) : null;
}

function removeLongestAYa(word, rv, group1, group2) {
  const region = word.slice(rv);
  let best = 0;
  for (let i = 0; i < group1.length; i++) {
    const s = group1[i];
    if (s.length > best && region.length > s.length && region.endsWith(s)) {
      const before = region[region.length - s.length - 1];
      if (before === "а" || before === "я") best = s.length;
    }
  }
  for (let i = 0; i < group2.length; i++) {
    const s = group2[i];
    if (s.length > best && region.endsWith(s)) best = s.length;
  }
  return best > 0 ? word.slice(0, word.length - best) : null;
}

/** Snowball Russian stemmer (совместим с BibleFullSearch/src/search/ru_stemmer.cpp) */
export function stemRussian(rawWord) {
  let w = rawWord.replaceAll("ё", "е");
  if (w.length <= 3) return w;

  let rv = w.length;
  for (let i = 0; i < w.length; i++) {
    if (RU_VOWELS.has(w[i])) {
      rv = i + 1;
      break;
    }
  }
  if (rv >= w.length) return w;

  let r1 = w.length;
  for (let i = 0; i < w.length - 1; i++) {
    if (RU_VOWELS.has(w[i]) && !RU_VOWELS.has(w[i + 1])) {
      r1 = i + 2;
      break;
    }
  }
  let r2 = w.length;
  for (let i = r1; i < w.length - 1; i++) {
    if (RU_VOWELS.has(w[i]) && !RU_VOWELS.has(w[i + 1])) {
      r2 = i + 2;
      break;
    }
  }

  let next = removeLongestAYa(w, rv, RU_PERFECTIVE_1, RU_PERFECTIVE_2);
  if (next !== null) {
    w = next;
  } else {
    next = removeLongestSuffix(w, rv, RU_REFLEXIVE);
    if (next !== null) w = next;

    const adj = removeLongestSuffix(w, rv, RU_ADJECTIVE);
    if (adj !== null) {
      w = adj;
      const part = removeLongestAYa(w, rv, RU_PARTICIPLE_1, RU_PARTICIPLE_2);
      if (part !== null) w = part;
    } else {
      const verb = removeLongestAYa(w, rv, RU_VERB_1, RU_VERB_2);
      if (verb !== null) {
        w = verb;
      } else {
        const noun = removeLongestSuffix(w, rv, RU_NOUN);
        if (noun !== null) w = noun;
      }
    }
  }

  if (w.length > rv && w.endsWith("и")) {
    w = w.slice(0, -1);
  }
  if (r2 < w.length) {
    const der = removeLongestSuffix(w, r2, RU_DERIVATIONAL);
    if (der !== null) w = der;
  }

  if (w.length > rv && w.endsWith("нн")) {
    w = w.slice(0, -1);
  } else {
    const sup = removeLongestSuffix(w, rv, RU_SUPERLATIVE);
    if (sup !== null) {
      w = sup;
      if (w.length > rv && w.endsWith("нн")) w = w.slice(0, -1);
    } else if (w.length > rv && w.endsWith("ь")) {
      w = w.slice(0, -1);
    }
  }
  return w;
}

/** Лёгкий стеммер английского языка для естественных словоформ (love/loved/loves/loving) */
export function stemEnglish(word) {
  if (word.length <= 3) return word;
  let w = word;
  if (w.endsWith("ies") && w.length > 4) {
    w = w.slice(0, -3) + "y";
  } else if (w.endsWith("ves") && w.length > 4) {
    w = w.slice(0, -3) + "f";
  } else if (w.endsWith("es") && w.length > 4 && /(sh|ch|x|z|s)es$/.test(w)) {
    w = w.slice(0, -2);
  } else if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) {
    w = w.slice(0, -1);
  }

  if (w.endsWith("eth") && w.length > 5) {
    // KJV архаичные глаголы: loveth -> love, walketh -> walk, saith -> say
    w = w.slice(0, -3);
  } else if (w.endsWith("est") && w.length > 5) {
    w = w.slice(0, -3);
  } else if (w.endsWith("ing") && w.length > 5) {
    w = w.slice(0, -3);
    if (w.length > 3 && w[w.length - 1] === w[w.length - 2] && !/[lsz]$/.test(w)) {
      w = w.slice(0, -1);
    }
  } else if (w.endsWith("ed") && w.length > 4) {
    w = w.slice(0, -2);
    if (w.length > 3 && w[w.length - 1] === w[w.length - 2] && !/[lsz]$/.test(w)) {
      w = w.slice(0, -1);
    }
  } else if (w.endsWith("ly") && w.length > 5) {
    w = w.slice(0, -2);
  } else if (w.endsWith("ness") && w.length > 6) {
    w = w.slice(0, -4);
  }

  // Немая 'e' в конце (love/loved -> lov)
  if (w.length > 3 && w.endsWith("e") && !w.endsWith("ee")) {
    w = w.slice(0, -1);
  }
  return w;
}

function stemBySuffixList(word, suffixes, minRoot = 3) {
  for (let i = 0; i < suffixes.length; i++) {
    const s = suffixes[i];
    if (word.length - s.length >= minRoot && word.endsWith(s)) {
      return word.slice(0, word.length - s.length);
    }
  }
  return word;
}

const SLAVIC_LAT_SUFFIXES = [
  "ościami", "ościach", "eniem", "aniem", "ami", "ach", "owi", "ego", "emu",
  "ych", "ich", "ość", "osc", "nie", "ów", "ow", "om", "em", "am", "ie",
  "ej", "im", "ym", "ów", "a", "e", "i", "o", "u", "y",
];
const GERMANIC_SUFFIXES = [
  "ungen", "heiten", "keiten", "igkeit", "lich", "isch", "heit", "keit",
  "ung", "ern", "end", "est", "ten", "tet", "ede", "ene", "ing", "en",
  "er", "es", "te", "et", "st", "de", "e", "n", "s",
];
const ROMANCE_SUFFIXES = [
  "amiento", "imiento", "aciones", "iciones", "amento", "imento", "mente",
  "iendo", "ando", "endo", "ieron", "aron", "aban", "amos", "emos", "imos",
  "ation", "ition", "ions", "aient", "ais", "ait", "ent", "ons", "ez",
  "es", "os", "as", "is", "ar", "er", "ir", "o", "a", "e", "s",
];

function stemArabicScript(word) {
  let w = word;
  // Снятие частых арабских префиксов (артикль ال + союзы)
  for (const p of ["وال", "بال", "كال", "فال", "لل", "ال"]) {
    if (w.startsWith(p) && w.length - p.length >= 3) {
      w = w.slice(p.length);
      break;
    }
  }
  if ((w.startsWith("و") || w.startsWith("ف") || w.startsWith("ب") || w.startsWith("ل")) && w.length >= 5) {
    w = w.slice(1);
  }
  // Типовые суффиксы
  for (const s of ["ون", "ين", "ات", "ان", "هم", "كم", "ها", "نا", "يه", "ه", "ي", "ت"]) {
    if (w.endsWith(s) && w.length - s.length >= 3) {
      w = w.slice(0, w.length - s.length);
      break;
    }
  }
  return w;
}

function stemHebrew(word) {
  let w = word;
  for (const p of ["וה", "בה", "לה", "מה", "כה", "שה", "ה", "ו", "ב", "ל", "כ", "מ", "ש"]) {
    if (w.startsWith(p) && w.length - p.length >= 3) {
      w = w.slice(p.length);
      break;
    }
  }
  for (const s of ["ים", "ות", "יהם", "יכם", "הם", "כם", "נו", "ה", "י"]) {
    if (w.endsWith(s) && w.length - s.length >= 3) {
      w = w.slice(0, w.length - s.length);
      break;
    }
  }
  return w;
}

export function stemToken(token, langCode) {
  if (SLAVIC_CYR_LANGS.has(langCode)) return stemRussian(token);
  if (langCode === "en") return stemEnglish(token);
  if (SLAVIC_LAT_LANGS.has(langCode)) return stemBySuffixList(token, SLAVIC_LAT_SUFFIXES, 3);
  if (GERMANIC_LANGS.has(langCode)) return stemBySuffixList(token, GERMANIC_SUFFIXES, 3);
  if (ROMANCE_LANGS.has(langCode)) return stemBySuffixList(token, ROMANCE_SUFFIXES, 3);
  if (ARABIC_SCRIPT_LANGS.has(langCode)) return stemArabicScript(token);
  if (langCode === "heb") return stemHebrew(token);
  return token;
}

/**
 * Нормализация текста с универсальным снятием диакритики (как SQLite FTS5 remove_diacritics 2).
 */
export function normalizeText(text, { useYoNorm = false, isRtl = false } = {}) {
  let s = text.normalize("NFKC").toLowerCase();
  if (useYoNorm) {
    s = s.replaceAll("ё", "е");
  }
  // Снятие всех combining marks (ударения, огласовки, никуд, диакритика)
  s = s.normalize("NFD").replace(/[\u0300-\u036f\u0591-\u05c7\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0483-\u0489]/g, "");
  if (isRtl) {
    s = s
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه");
  }
  return s.normalize("NFC");
}

const WORD_RE = /[\p{L}\p{N}]+/gu;
const NO_SPACE_CHAR_RE = /[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f\u0e80-\u0eff\u1000-\u109f\u1780-\u17ff]/;

export function tokenizeNormalized(normText, isNoSpace) {
  const matches = normText.match(WORD_RE);
  if (!matches) return [];
  if (!isNoSpace) return matches;
  const out = [];
  for (const m of matches) {
    if (NO_SPACE_CHAR_RE.test(m)) {
      const chars = Array.from(m);
      // Для безпробельных письменностей (zh/jap/th/lo/km/my) индексируем символы и биграммы
      for (let i = 0; i < chars.length; i++) {
        out.push(chars[i]);
        if (i + 1 < chars.length) out.push(chars[i] + chars[i + 1]);
      }
    } else {
      out.push(m);
    }
  }
  return out;
}

function lowerBound(arr, target) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export class FullTextSearchIndex {
  constructor(langCode, meta, rawSearchData) {
    this.langCode = langCode;
    this.useYoNorm = Boolean(meta.useYoNorm);
    this.isRtl = Boolean(meta.isRtl);
    this.isCjk = NO_SPACE_LANGS.has(langCode);
    this.isTrigram = TRIGRAM_LANGS.has(langCode);

    const bookNames = new Map(meta.books.map((b) => [b.id, b.name]));
    const docs = [];
    const exactIndex = new Map();
    const stemIndex = new Map();

    let totalTokens = 0;

    for (const [bookId, chapters] of rawSearchData.b) {
      const bookName = bookNames.get(bookId) || `Book ${bookId}`;
      for (const [chNum, verses] of chapters) {
        for (const [vNum, text] of verses) {
          const docId = docs.length;
          const norm = normalizeText(text, this);
          const tokens = tokenizeNormalized(norm, this.isCjk);
          totalTokens += tokens.length;

          docs.push({
            id: docId,
            bookId,
            bookName,
            chapter: chNum,
            verse: vNum,
            text,
            norm,
            len: tokens.length || 1,
          });

          const exactTf = new Map();
          const stemTf = new Map();
          for (let i = 0; i < tokens.length; i++) {
            const tok = tokens[i];
            exactTf.set(tok, (exactTf.get(tok) || 0) + 1);
            const st = stemToken(tok, langCode);
            stemTf.set(st, (stemTf.get(st) || 0) + 1);
          }

          for (const [tok, tf] of exactTf) {
            let list = exactIndex.get(tok);
            if (!list) {
              list = [];
              exactIndex.set(tok, list);
            }
            list.push(docId, tf);
          }

          for (const [st, tf] of stemTf) {
            let list = stemIndex.get(st);
            if (!list) {
              list = [];
              stemIndex.set(st, list);
            }
            list.push(docId, tf);
          }
        }
      }
    }

    this.docs = docs;
    this.docCount = docs.length;
    this.avgDocLen = docs.length ? totalTokens / docs.length : 1;
    this.exactIndex = exactIndex;
    this.stemIndex = stemIndex;
    this.sortedVocab = Array.from(exactIndex.keys()).sort();
  }

  _bm25(tf, df, docLen) {
    const k1 = 1.5;
    const b = 0.75;
    const idf = Math.log(1 + (this.docCount - df + 0.5) / (df + 0.5));
    const denom = tf + k1 * (1 - b + (b * docLen) / this.avgDocLen);
    return idf * ((tf * (k1 + 1)) / denom);
  }

  /**
   * Парсит пользовательский запрос на:
   *  - clauses (группы через OR, внутри каждой группы — AND)
   *  - excludes (-слово)
   *  - phrases ("точная фраза")
   *  - terms (слова с поддержкой * префиксов и стемминга)
   */
  parseQuery(rawQuery) {
    const trimmed = rawQuery.trim();
    if (!trimmed) return null;

    // Разбиваем по явному оператору OR (верхним регистром или `|`)
    const orSegments = trimmed.split(/\s+(?:OR|\|)\s+/);
    const clauses = [];
    const allHighlightSpecs = [];

    for (const seg of orSegments) {
      const phrases = [];
      const terms = [];
      const excludes = [];

      const re = /(-?)"([^"]+)"|(\S+)/g;
      let m;
      const rawTokens = [];
      while ((m = re.exec(seg)) !== null) {
        if (m[2] !== undefined) {
          rawTokens.push({ kind: "phrase", neg: m[1] === "-", val: m[2] });
        } else if (m[3] !== undefined) {
          rawTokens.push({ kind: "word", neg: m[3].startsWith("-") && m[3].length > 1, val: m[3] });
        }
      }

      rawTokens.forEach((tk, idx) => {
        if (tk.kind === "phrase") {
          const normPhrase = normalizeText(tk.val, this).trim();
          if (!normPhrase) return;
          if (tk.neg) {
            excludes.push({ type: "phrase", norm: normPhrase });
          } else {
            phrases.push(normPhrase);
            allHighlightSpecs.push({ type: "phrase", norm: normPhrase });
          }
          return;
        }

        let raw = tk.neg ? tk.val.slice(1) : tk.val;
        const explicitPrefix = raw.endsWith("*") && raw.length > 1;
        if (explicitPrefix) raw = raw.slice(0, -1);

        const norm = normalizeText(raw, this);
        const subWords = tokenizeNormalized(norm, this.isCjk);
        const isLastToken = idx === rawTokens.length - 1;

        for (const w of subWords) {
          if (!w) continue;
          const stem = stemToken(w, this.langCode);
          if (tk.neg) {
            excludes.push({ type: "word", word: w, stem });
          } else {
            // Автопрефикс включаем для слов >= 3 букв (или если пользователь явно поставил *)
            const allowPrefix = explicitPrefix || (!this.isCjk && w.length >= 3 && (isLastToken || subWords.length === 1));
            const termObj = { word: w, stem, explicitPrefix, allowPrefix };
            terms.push(termObj);
            allHighlightSpecs.push({ type: "term", ...termObj });
          }
        }
      });

      if (phrases.length || terms.length) {
        clauses.push({ phrases, terms, excludes });
      }
    }

    if (!clauses.length) return null;
    return {
      clauses,
      highlightSpecs: allHighlightSpecs,
      fullNormQuery: normalizeText(trimmed.replace(/["*]/g, ""), this).trim(),
    };
  }

  _collectPostingsForTerm(term) {
    // Возвращает Map<docId, score>
    const scores = new Map();
    const docs = this.docs;

    const addPostingList = (list, weight) => {
      if (!list) return;
      const df = list.length >>> 1;
      for (let i = 0; i < list.length; i += 2) {
        const docId = list[i];
        const tf = list[i + 1];
        const s = this._bm25(tf, df, docs[docId].len) * weight;
        const prev = scores.get(docId);
        if (prev === undefined || s > prev) {
          scores.set(docId, s);
        }
      }
    };

    // 1. Точное совпадение слова (высший приоритет)
    addPostingList(this.exactIndex.get(term.word), 1.35);

    // 2. Совпадение по основе (стемму) — находит все падежи и словоформы!
    if (!term.explicitPrefix) {
      addPostingList(this.stemIndex.get(term.stem), 1.0);
    }

    // 3. Префиксный поиск по отсортированному словарю (явный * или на лету для слов >= 3 букв)
    if (term.allowPrefix || term.explicitPrefix) {
      const prefix = term.explicitPrefix ? term.word : (term.stem.length >= 3 ? term.stem : term.word);
      const vocab = this.sortedVocab;
      let pos = lowerBound(vocab, prefix);
      let matchedWords = 0;
      const maxPrefixTerms = 180;
      while (pos < vocab.length && vocab[pos].startsWith(prefix) && matchedWords < maxPrefixTerms) {
        const w = vocab[pos];
        if (w !== term.word) {
          addPostingList(this.exactIndex.get(w), term.explicitPrefix ? 1.1 : 0.82);
        }
        pos++;
        matchedWords++;
      }
    }

    // 4. Универсальный фоллбек для всех 110 языков:
    //    - для trigram/безпробельных языков (zh/jap/ko/th/lo/km/my) ищем подстроку напрямую
    //    - для редких/агглютинативных языков, если по точному/стемму ничего не нашлось — ищем по укороченному корню и подстроке
    if (this.isTrigram || (scores.size === 0 && term.word.length >= 3)) {
      const needle = this.isTrigram
        ? term.word
        : (term.stem.length >= 3 ? term.stem : term.word.slice(0, Math.max(3, term.word.length - 2)));
      for (let i = 0; i < docs.length; i++) {
        if (docs[i].norm.includes(needle)) {
          if (!scores.has(i)) scores.set(i, this.isTrigram ? 0.9 : 0.55);
        }
      }
    }

    return scores;
  }

  _matchScope(doc, scope, currentBookId) {
    if (scope === "book") return doc.bookId === currentBookId;
    if (scope === "ot") return doc.bookId <= 39;
    if (scope === "nt") return doc.bookId >= 40;
    return true;
  }

  search(rawQuery, { scope = "all", currentBookId = 1, limit = 300 } = {}) {
    const parsed = this.parseQuery(rawQuery);
    if (!parsed) return { total: 0, hits: [], highlightSpecs: [] };

    const docs = this.docs;
    const combinedScores = new Map();

    for (const clause of parsed.clauses) {
      let candidateScores = null;

      if (clause.terms.length > 0) {
        // Сортируем термы: сначала более длинные/точные, потом пересекаем (AND)
        const termMaps = clause.terms.map((t) => this._collectPostingsForTerm(t));
        termMaps.sort((a, b) => a.size - b.size);

        if (termMaps[0].size === 0) {
          candidateScores = new Map();
        } else {
          candidateScores = new Map();
          for (const [docId, s0] of termMaps[0]) {
            if (!this._matchScope(docs[docId], scope, currentBookId)) continue;
            let totalScore = s0;
            let ok = true;
            for (let k = 1; k < termMaps.length; k++) {
              const sk = termMaps[k].get(docId);
              if (sk === undefined) {
                ok = false;
                break;
              }
              totalScore += sk;
            }
            if (ok) candidateScores.set(docId, totalScore);
          }
        }
      } else if (clause.phrases.length > 0) {
        // Только точная фраза в кавычках
        candidateScores = new Map();
        const firstPhrase = clause.phrases[0];
        for (let i = 0; i < docs.length; i++) {
          if (!this._matchScope(docs[i], scope, currentBookId)) continue;
          if (docs[i].norm.includes(firstPhrase)) {
            candidateScores.set(i, 2.5);
          }
        }
      }

      if (!candidateScores || candidateScores.size === 0) continue;

      // Проверяем все обязательные точные фразы
      if (clause.phrases.length > 0) {
        for (const docId of Array.from(candidateScores.keys())) {
          const norm = docs[docId].norm;
          let ok = true;
          for (const ph of clause.phrases) {
            if (!norm.includes(ph)) {
              ok = false;
              break;
            }
          }
          if (!ok) {
            candidateScores.delete(docId);
          } else {
            candidateScores.set(docId, candidateScores.get(docId) + 2.0);
          }
        }
      }

      // Проверяем исключения (-слово)
      if (clause.excludes.length > 0) {
        for (const docId of Array.from(candidateScores.keys())) {
          const doc = docs[docId];
          let excluded = false;
          for (const ex of clause.excludes) {
            if (ex.type === "phrase") {
              if (doc.norm.includes(ex.norm)) { excluded = true; break; }
            } else {
              if (doc.norm.includes(ex.word) || (ex.stem.length >= 3 && doc.norm.includes(ex.stem))) {
                excluded = true;
                break;
              }
            }
          }
          if (excluded) candidateScores.delete(docId);
        }
      }

      // Буст за точное вхождение всей фразы целиком при многословном запросе
      if (parsed.fullNormQuery.includes(" ")) {
        for (const [docId, sc] of candidateScores) {
          if (docs[docId].norm.includes(parsed.fullNormQuery)) {
            candidateScores.set(docId, sc + 3.0);
          }
        }
      }

      for (const [docId, sc] of candidateScores) {
        const prev = combinedScores.get(docId);
        if (prev === undefined || sc > prev) {
          combinedScores.set(docId, sc);
        }
      }
    }

    const total = combinedScores.size;
    if (total === 0) {
      return { total: 0, hits: [], highlightSpecs: parsed.highlightSpecs };
    }

    // Сортировка по релевантности BM25 (убывание), при равенстве — канонический порядок Библии
    const rankedIds = Array.from(combinedScores.entries())
      .sort((a, b) => (b[1] - a[1]) || (a[0] - b[0]))
      .slice(0, limit);

    const hits = rankedIds.map(([docId]) => docs[docId]);
    return { total, hits, highlightSpecs: parsed.highlightSpecs };
  }

  /**
   * Подсвечивает все совпавшие словоформы и фразы в оригинальном тексте стиха.
   */
  highlightHtml(originalText, highlightSpecs, escapeHtmlFn) {
    if (!highlightSpecs || !highlightSpecs.length) return escapeHtmlFn(originalText);

    const spans = [];

    // 1. Подсветка точных фраз с маппингом индексов
    const phrases = highlightSpecs.filter((s) => s.type === "phrase");
    if (phrases.length) {
      const lowerOrig = originalText.toLowerCase().replaceAll("ё", "е");
      for (const ph of phrases) {
        let start = 0;
        while (start < lowerOrig.length) {
          const idx = lowerOrig.indexOf(ph.norm, start);
          if (idx === -1) break;
          spans.push([idx, idx + ph.norm.length]);
          start = idx + ph.norm.length;
        }
      }
    }

    // 2. Подсветка отдельных слов и словоформ (стемм / префикс / точное слово)
    const termSpecs = highlightSpecs.filter((s) => s.type === "term");
    if (termSpecs.length) {
      const tokenRe = /[\p{L}\p{N}]+/gu;
      let m;
      while ((m = tokenRe.exec(originalText)) !== null) {
        const rawTok = m[0];
        const normTok = normalizeText(rawTok, this);
        const tokStem = stemToken(normTok, this.langCode);

        let matched = false;
        for (const t of termSpecs) {
          if (normTok === t.word) { matched = true; break; }
          if (!t.explicitPrefix && tokStem === t.stem) { matched = true; break; }
          if ((t.allowPrefix || t.explicitPrefix) && normTok.startsWith(t.explicitPrefix ? t.word : (t.stem.length >= 3 ? t.stem : t.word))) {
            matched = true;
            break;
          }
          if (this.isTrigram && normTok.includes(t.word)) { matched = true; break; }
        }
        if (matched) {
          spans.push([m.index, m.index + rawTok.length]);
        }
      }
    }

    if (!spans.length) return escapeHtmlFn(originalText);

    // Слияние пересекающихся интервалов
    spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged = [spans[0]];
    for (let i = 1; i < spans.length; i++) {
      const cur = merged[merged.length - 1];
      if (spans[i][0] <= cur[1]) {
        cur[1] = Math.max(cur[1], spans[i][1]);
      } else {
        merged.push(spans[i]);
      }
    }

    let out = "";
    let cursor = 0;
    for (const [s, e] of merged) {
      if (s > cursor) out += escapeHtmlFn(originalText.slice(cursor, s));
      out += `<mark>${escapeHtmlFn(originalText.slice(s, e))}</mark>`;
      cursor = e;
    }
    if (cursor < originalText.length) out += escapeHtmlFn(originalText.slice(cursor));
    return out;
  }
}
