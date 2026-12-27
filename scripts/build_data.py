#!/usr/bin/env python3
"""
Генератор статических JSON-данных для сайта theholybible.site (все 110 языков из BibleXML).

Для каждого языка <lang> создаёт:
  - public/data/<lang>/meta.json        — метаданные перевода и список 66 книг
  - public/data/<lang>/books/<id>.json  — все главы и стихи одной книги (быстрая загрузка главы)
  - public/data/<lang>/search.json      — компактный корпус языка для мгновенного клиентского поиска
  - public/data/languages.json          — сводный каталог всех 110 языков

С флагом --gzip дополнительно создаёт .gz-копии рядом с JSON-файлами (для nginx gzip_static on).
"""
from __future__ import annotations

import argparse
import concurrent.futures
import gzip
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

BIBLEXML_RAW_BASE = "https://raw.githubusercontent.com/mkoldaev/BibleXML/main"

ENGLISH_NAMES_FALLBACK = {
    "as": "Assamese",
    "az": "Azerbaijani",
    "ba": "Bashkir",
    "bs": "Bosnian",
    "ca": "Catalan",
    "ce": "Chechen",
    "ceb": "Cebuano",
    "cu": "Church Slavonic",
    "cv": "Chuvash",
    "cy": "Welsh",
    "eo": "Esperanto",
    "eu": "Basque",
    "ga": "Irish",
    "gd": "Scottish Gaelic",
    "gl": "Galician",
    "gn": "Guarani",
    "gu": "Gujarati",
    "ha": "Hausa",
    "ht": "Haitian Creole",
    "id": "Indonesian",
    "ig": "Igbo",
    "jv": "Javanese",
    "km": "Khmer",
    "kn": "Kannada",
    "ku": "Kurdish",
    "ky": "Kyrgyz",
    "ln": "Lingala",
    "lo": "Lao",
    "mg": "Malagasy",
    "mi": "Maori",
    "ml": "Malayalam",
    "mn": "Mongolian",
    "mr": "Marathi",
    "ms": "Malay",
    "mt": "Maltese",
    "my": "Burmese",
    "ne": "Nepali",
    "om": "Oromo",
    "or": "Odia",
    "pa": "Punjabi",
    "ps": "Pashto",
    "qu": "Quechua",
    "rw": "Kinyarwanda",
    "sd": "Sindhi",
    "si": "Sinhala",
    "sl": "Slovenian",
    "sn": "Shona",
    "so": "Somali",
    "su": "Sundanese",
    "syr": "Syriac",
    "te": "Telugu",
    "tg": "Tajik",
    "ti": "Tigrinya",
    "tk": "Turkmen",
    "tt": "Tatar",
    "ug": "Uyghur",
    "uz": "Uzbek",
    "xh": "Xhosa",
    "yo": "Yoruba",
    "zu": "Zulu",
}

POPULAR_ORDER = [
    "en", "ru", "es", "pt", "fr", "de", "it", "uk", "zh", "ara",
    "hin", "ko", "jap", "pl", "tr", "vi", "id", "du", "heb", "gr",
]


def find_or_download_xml(entry: dict, xml_dir: Path | None, cache_dir: Path) -> Path:
    rel = entry["xmlFile"]
    if xml_dir:
        cand = xml_dir / rel
        if cand.is_file():
            return cand
    cached = cache_dir / rel
    if cached.is_file() and cached.stat().st_size > 1000:
        return cached
    cached.parent.mkdir(parents=True, exist_ok=True)
    url = f"{BIBLEXML_RAW_BASE}/{rel}"
    if shutil.which("curl"):
        subprocess.run(["curl", "-fsSL", "--retry", "3", url, "-o", str(cached)], check=True)
    else:
        urllib.request.urlretrieve(url, cached)
    return cached


def write_json(path: Path, payload: object, make_gzip: bool = False) -> int:
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw)
    if make_gzip and len(raw) >= 1024:
        gz_path = Path(str(path) + ".gz")
        with gzip.open(gz_path, "wb", compresslevel=6) as f:
            f.write(raw)
    return len(raw)


def parse_xml(xml_path: Path) -> dict:
    tree = ET.parse(xml_path)
    root = tree.getroot()

    version_el = root.find(".//version")
    version_title = (version_el.text or "").strip() if version_el is not None else ""

    ch_el = root.find(".//chapterviews/chapter")
    ps_el = root.find(".//chapterviews/psalom")
    chapter_label = (ch_el.attrib.get("name") or "Chapter").strip() if ch_el is not None else "Chapter"
    psalm_label = (ps_el.attrib.get("name") or chapter_label).strip() if ps_el is not None else chapter_label

    book_names_map: dict[int, str] = {}
    for idx, b_el in enumerate(root.findall("./booknames/book"), start=1):
        idbook = b_el.attrib.get("idbook", f"book{idx}")
        m = re.search(r"(\d+)$", idbook)
        book_id = int(m.group(1)) if m else idx
        book_names_map[book_id] = (b_el.attrib.get("name") or f"Book {book_id}").strip()

    books_data: dict[int, dict[int, list[list]]] = {}
    total_verses = 0
    total_chapters = 0

    for bt in root.findall("./booktext"):
        bid_str = bt.attrib.get("id", "")
        m = re.search(r"(\d+)$", bid_str)
        if not m:
            continue
        book_id = int(m.group(1))
        ch_map: dict[int, list[list]] = {}
        ch_fallback = 0
        for c_el in bt.findall("./chapter"):
            cid_str = c_el.attrib.get("id", "")
            cm = re.search(r"\.(\d+)$", cid_str)
            ch_num = int(cm.group(1)) if cm else (ch_fallback + 1)
            ch_fallback = max(ch_fallback, ch_num)
            v_list: list[list] = []
            v_fallback = 0
            for v_el in c_el.findall("./verse"):
                v_fallback += 1
                vid_str = v_el.attrib.get("id", "")
                vm = re.search(r"\.(\d+)$", vid_str)
                v_num = int(vm.group(1)) if vm else v_fallback
                text = (v_el.text or "").strip()
                if not text:
                    continue
                v_list.append([v_num, text])
                total_verses += 1
            if v_list:
                ch_map[ch_num] = v_list
                total_chapters += 1
        books_data[book_id] = ch_map

    books_meta = []
    for bid in sorted(books_data.keys()):
        chapters_nums = sorted(books_data[bid].keys())
        books_meta.append({
            "id": bid,
            "name": book_names_map.get(bid, f"Book {bid}"),
            "chapters": chapters_nums[-1] if chapters_nums else 1,
        })

    return {
        "versionTitle": version_title,
        "chapterLabel": chapter_label,
        "psalmLabel": psalm_label,
        "booksMeta": books_meta,
        "booksData": books_data,
        "chaptersCount": total_chapters,
        "versesCount": total_verses,
    }


def build_language(
    entry: dict,
    xml_dir: Path | None,
    cache_dir: Path,
    out_data_dir: Path,
    make_gzip: bool,
) -> dict:
    code = entry["code"]
    xml_path = find_or_download_xml(entry, xml_dir, cache_dir)
    parsed = parse_xml(xml_path)

    lang_dir = out_data_dir / code
    books_dir = lang_dir / "books"
    books_dir.mkdir(parents=True, exist_ok=True)

    english_name = entry.get("englishName") or ENGLISH_NAMES_FALLBACK.get(code) or entry["nativeName"]
    translation_name = parsed["versionTitle"] or entry["translationName"]

    meta_payload = {
        "code": code,
        "nativeName": entry["nativeName"],
        "englishName": english_name,
        "russianName": entry.get("russianName", ""),
        "iconLabel": entry.get("iconLabel", "Bible"),
        "translationName": translation_name,
        "chapterLabel": parsed["chapterLabel"],
        "psalmLabel": parsed["psalmLabel"],
        "isRtl": bool(entry.get("isRtl", False)),
        "useYoNorm": bool(entry.get("useYoNorm", False)),
        "books": parsed["booksMeta"],
    }
    write_json(lang_dir / "meta.json", meta_payload, make_gzip=make_gzip)

    search_books = []
    for book_meta in parsed["booksMeta"]:
        bid = book_meta["id"]
        ch_map = parsed["booksData"][bid]
        chapters_obj = {str(ch_num): ch_map[ch_num] for ch_num in sorted(ch_map.keys())}
        book_payload = {
            "id": bid,
            "name": book_meta["name"],
            "chapters": chapters_obj,
        }
        write_json(books_dir / f"{bid}.json", book_payload, make_gzip=make_gzip)

        # Компактный формат для поиска: [bookId, [[chNum, [[vNum, text], ...]], ...]]
        search_chapters = [[ch_num, ch_map[ch_num]] for ch_num in sorted(ch_map.keys())]
        search_books.append([bid, search_chapters])

    # search.json всегда выгодно иметь в .gz при деплое
    write_json(lang_dir / "search.json", {"b": search_books}, make_gzip=make_gzip)

    return {
        "code": code,
        "nativeName": entry["nativeName"],
        "englishName": english_name,
        "russianName": entry.get("russianName", ""),
        "countryRu": entry.get("countryRu", ""),
        "translationName": entry.get("translationName", translation_name),
        "iconLabel": entry.get("iconLabel", "Bible"),
        "isRtl": bool(entry.get("isRtl", False)),
        "useYoNorm": bool(entry.get("useYoNorm", False)),
        "booksCount": len(parsed["booksMeta"]),
        "chaptersCount": parsed["chaptersCount"],
        "versesCount": parsed["versesCount"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build static JSON Bible data for theholybible.site")
    parser.add_argument("--xml-dir", default="", help="Path to local BibleXML clone (defaults to ../BibleXML if exists)")
    parser.add_argument("--langs", default="", help="Comma-separated subset of language codes (default: all 110)")
    parser.add_argument("--gzip", action="store_true", help="Also write .gz files for nginx gzip_static")
    parser.add_argument("--workers", type=int, default=min(8, os.cpu_count() or 4), help="Parallel workers")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    config_path = repo_root / "config" / "languages.json"
    out_data_dir = repo_root / "public" / "data"
    cache_dir = repo_root / ".cache" / "biblexml"

    if args.xml_dir:
        xml_dir: Path | None = Path(args.xml_dir).resolve()
    else:
        default_sibling = repo_root.parent / "BibleXML"
        xml_dir = default_sibling if default_sibling.is_dir() else None

    all_entries = json.loads(config_path.read_text(encoding="utf-8"))
    if args.langs:
        wanted = {x.strip() for x in args.langs.split(",") if x.strip()}
        entries = [e for e in all_entries if e["code"] in wanted]
    else:
        entries = all_entries

    t0 = time.time()
    print(f"Сборка данных для {len(entries)} языков (xml_dir={xml_dir}, gzip={args.gzip}, workers={args.workers})...")

    summaries: list[dict] = []
    with concurrent.futures.ProcessPoolExecutor(max_workers=args.workers) as pool:
        futs = {
            pool.submit(build_language, entry, xml_dir, cache_dir, out_data_dir, args.gzip): entry["code"]
            for entry in entries
        }
        done = 0
        for fut in concurrent.futures.as_completed(futs):
            code = futs[fut]
            res = fut.result()
            summaries.append(res)
            done += 1
            if done % 15 == 0 or done == len(entries):
                print(f"  [{done}/{len(entries)}] обработан {code} ({res['versesCount']} стихов)")

    # Сортировка: сначала популярные, затем по englishName
    pop_rank = {c: i for i, c in enumerate(POPULAR_ORDER)}
    summaries.sort(key=lambda x: (0 if x["code"] in pop_rank else 1, pop_rank.get(x["code"], 999), x["englishName"].lower()))

    # Если собирали подмножество, не затираем полный каталог, если он уже есть
    langs_out = out_data_dir / "languages.json"
    if not args.langs or not langs_out.exists():
        write_json(langs_out, summaries, make_gzip=args.gzip)

    elapsed = time.time() - t0
    print(f"Готово! {len(summaries)} языков собрано за {elapsed:.1f} с.")


if __name__ == "__main__":
    main()
