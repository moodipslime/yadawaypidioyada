import os, sys, json, re, base64, urllib.request, urllib.parse, urllib.error
from html.parser import HTMLParser

class TextExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip = False
        self.parts = []
    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript", "header", "footer", "nav"):
            self.skip = True
    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript", "header", "footer", "nav"):
            self.skip = False
    def handle_data(self, data):
        if not self.skip:
            t = data.strip()
            if len(t) > 20:
                self.parts.append(t)

def fetch_url_text(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        html = resp.read().decode("utf-8", errors="ignore")
    p = TextExtractor()
    p.feed(html)
    return " ".join(p.parts)[:8000]

def get_api_keys():
    raw = os.environ.get("GEMINI_API_KEY", "") + "\n" + os.environ.get("GEMINI_API_KEYS", "")
    keys, seen = [], set()
    for part in re.split(r"[,;\s]+", raw.strip()):
        k = part.strip()
        if k and k not in seen:
            seen.add(k)
            keys.append(k)
    return keys

def gen_bg_gemini(prompt, api_keys, out_path):
    for api_key in api_keys:
        for model in ("gemini-2.5-flash-image", "gemini-2.0-flash-preview-image-generation", "gemini-2.0-flash-exp-image-generation"):
            try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
                payload = json.dumps({
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"responseModalities": ["IMAGE"]}
                }).encode("utf-8")
                req = urllib.request.Request(
                    url, data=payload,
                    headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
                    method="POST"
                )
                with urllib.request.urlopen(req, timeout=45) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                for part in data["candidates"][0]["content"]["parts"]:
                    if "inlineData" in part:
                        img_bytes = base64.b64decode(part["inlineData"]["data"])
                        with open(out_path, "wb") as f:
                            f.write(img_bytes)
                        return True
            except Exception:
                continue
    return False

def gen_bg_pollinations(prompt, out_path):
    for attempt in range(2):
        try:
            q = urllib.parse.quote(prompt)
            url = f"https://image.pollinations.ai/prompt/{q}?width=720&height=1280&nologo=true&seed={attempt+1}"
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=45) as resp:
                ctype = resp.headers.get("Content-Type", "")
                data = resp.read()
            if "image" in ctype and len(data) > 8000:
                with open(out_path, "wb") as f:
                    f.write(data)
                return True
        except Exception:
            pass
    return False

def gen_bg_wikimedia(query, out_path):
    # Open-source Wikimedia Commons fallback so backgrounds are never empty
    try:
        q = urllib.parse.quote(query)
        api = f"https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch={q}&gsrnamespace=6&gsrlimit=3&prop=imageinfo&iiprop=url&iiurlwidth=900&format=json"
        req = urllib.request.Request(api, headers={"User-Agent": "Mozilla/5.0 (compatible; 3DStudioBot/1.0)"})
        data = json.loads(urllib.request.urlopen(req, timeout=15).read().decode("utf-8"))
        for page in (data.get("query", {}).get("pages", {}) or {}).values():
            info = (page.get("imageinfo") or [{}])[0]
            img_url = info.get("thumburl") or info.get("url")
            if img_url and re.search(r"\.(jpe?g|png|webp)(\?|$)", img_url, re.I):
                raw = urllib.request.urlopen(urllib.request.Request(img_url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read()
                if len(raw) > 8000:
                    with open(out_path, "wb") as f:
                        f.write(raw)
                    return True
    except Exception:
        pass
    return False

def fetch_opensource_svg_prop(query, out_path):
    # Fetch any real-world colored open-source SVG (Noto Emoji / Twemoji / Fluent Emoji / OpenMoji via Iconify)
    if not query:
        return False
    try:
        q = urllib.parse.quote(query)
        url = f"https://api.iconify.design/search?query={q}&prefixes=noto,fluent-emoji-flat,twemoji,openmoji&limit=3"
        data = json.loads(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=12).read().decode("utf-8"))
        icons = data.get("icons") or []
        if not icons:
            url2 = f"https://api.iconify.design/search?query={q}&limit=3"
            data = json.loads(urllib.request.urlopen(urllib.request.Request(url2, headers={"User-Agent": "Mozilla/5.0"}), timeout=12).read().decode("utf-8"))
            icons = data.get("icons") or []
        if icons and ":" in icons[0]:
            prefix, name = icons[0].split(":", 1)
            svg_url = f"https://api.iconify.design/{prefix}/{name}.svg?height=512"
            svg_bytes = urllib.request.urlopen(urllib.request.Request(svg_url, headers={"User-Agent": "Mozilla/5.0"}), timeout=12).read()
            if b"<svg" in svg_bytes[:300]:
                with open(out_path, "wb") as f:
                    f.write(svg_bytes)
                return True
    except Exception:
        pass
    return False

def main():
    api_keys = get_api_keys()
    if not api_keys:
        raise RuntimeError("GEMINI_API_KEY belum diset di GitHub Secrets!")
    print(f"Loaded {len(api_keys)} Gemini API key(s)")

    raw_input = os.environ.get("PROMPT_TEXT", "").strip()
    source_type = os.environ.get("SOURCE_TYPE", "prompt").strip()
    lang_mode = os.environ.get("LANGUAGE_MODE", "id_only").strip()
    video_style = os.environ.get("VIDEO_STYLE", "auto").strip() or "auto"

    m_style = re.match(r"^\[VIDEO_STYLE:\s*([a-z0-9_]+)\]\s*", raw_input, re.I)
    if m_style:
        if video_style == "auto":
            video_style = m_style.group(1).lower()
        raw_input = raw_input[m_style.end():].strip()

    content = raw_input
    if source_type == "article" and re.match(r"^https?://", raw_input, re.I):
        try:
            content = f"Ringkas dan jadikan video cerita/edukasi menarik dari artikel berikut:\n{fetch_url_text(raw_input)}"
        except Exception as e:
            content = f"Topik artikel dari URL ({raw_input}): {e}"

    voice_map = {
        "id_uz": ("id-ID-GadisNeural", "uz-UZ-MadinaNeural", "uz-UZ-SardorNeural"),
        "id_en": ("id-ID-GadisNeural", "en-US-JennyNeural", "en-US-GuyNeural"),
        "id_ar": ("id-ID-GadisNeural", "ar-SA-ZariyahNeural", "ar-SA-HamedNeural"),
        "id_only": ("id-ID-GadisNeural", "id-ID-GadisNeural", "id-ID-ArdiNeural"),
    }
    v_id, v_a, v_b = voice_map.get(lang_mode, voice_map["id_only"])

    style_directives = {
        "problem_solution": """
FORMAT WAJIB YANG DIPILIH USER: **MASALAH & SOLUSI VIRAL (Problem - Agitate - Solution / Before vs After)**!
Susun 6–7 adegan mengikuti alur psikologi viral paling tinggi retensinya:
- Adegan 1 (HOOK MASALAH RELATABLE): Tembak langsung keluhan/masalah sehari-hari atau kebiasaan keliru dari prompt (misal: "Sering ngalamin ini? Jangan dianggap sepele!"), karakter ekspresi `shock`/`sad_sit`, `overlay_type: "title"`, kamera `closeup`/`dolly_zoom`, `mood: "tense"` atau `"upbeat"`.
- Adegan 2 (AGITASI & PENYEBAB TERSEMBUNYI 3D): Tampilkan apa yang terjadi di balik masalah itu menggunakan simulasi `"viz_3d"` yang relevan (misal jantung/otak/sel/reaksi kimia/grafik 3D) dengan suasana `"dramatic"` agar penonton paham akar masalah & risikonya!
- Adegan 3 (KESALAHAN UMUM / SEBELUM vs SESUDAH): Tunjukkan kesalahan yang sering dilakukan banyak orang (gunakan `"split_screen"` `CARA SALAH` vs `CARA BENAR` atau `"infographic"` `comparison`).
- Adegan 4 & 5 (SOLUSI INTI & MEKANISME 3D): Hadirkan karakter ahli (`doctor`/`scientist`/`teacher`/`engineer`) yang memberikan langkah solusi konkret + demonstrasi `"viz_3d"` (`timeline_3d` atau simulasi mekanisme kerjanya), pencahayaan berubah cerah `"morning"`/`"day"`, aksi `"point"`/`"thumbs_up"`.
- Adegan 6 (TRANSFORMASI & COMMENT-BAIT): Tunjukkan hasil positif sesudah solusi diterapkan + kalimat penutup infinite-loop atau pertanyaan pemancing komentar ("Kamu masih sering lakuin kebiasaan tadi? Tulis di komentar!").""",
        "science_doc": """
FORMAT WAJIB YANG DIPILIH USER: **DOKUMENTER SAINS & BEDAH MEKANISME 3D PROFESIONAL**!
Susun 6–7 adegan layaknya dokumenter sains internasional:
- Adegan 1: Hook fenomena mengejutkan (`establishing_wide` / `dolly_zoom`).
- Adegan 2–5: Bedah struktur internal, cutaway, exploded-view, proses sebab-akibat dengan `"viz_3d"` di SETIAP adegan inti + variasi shot `medium` -> `cutaway_closeup` / `detail_macro` -> `orbit_left`.
- Adegan 6: Kesimpulan ilmiah yang memukau & memancing rasa ingin tahu.""",
        "myth_fact": """
FORMAT WAJIB YANG DIPILIH USER: **BONGKAR MITOS vs FAKTA ILMIAH VIRAL**!
- Adegan 1: Hook mitos populer yang dipercaya 90% orang (`keyword_pop: "MITOS!"`, ekspresi `shock`).
- Adegan 2: Kenapa mitos itu keliru.
- Adegan 3–5: Bukti mekanisme ilmiah sebenarnya menggunakan simulasi `"viz_3d"` + data `"chart_3d"` (`keyword_pop: "FAKTA SAINS!"`).
- Adegan 6: Kesimpulan praktis & pertanyaan debat di komentar.""",
        "story_drama": """
FORMAT WAJIB YANG DIPILIH USER: **CERITA DRAMA / DIALOG DUA KARAKTER RELATABLE**!
Buat minimal 2 karakter berbeda di `"characters"` (cowok & cewek / yunior & ahli) yang berdialog bergantian (`speaker` berganti tiap adegan!), mulai dari konflik/masalah nyata -> titik balik penemuan -> penjelasan solusi 3D -> akhir menyentuh/inspiratif.""",
    }
    extra_style_block = style_directives.get(video_style, "")

    system_prompt = f"""Kamu adalah sutradara film animasi 2D vektor profesional (gaya Kurzgesagt/Vox/kartun modern), dokumenter sains internasional, & motion graphics edukasi vertikal (9:16 TikTok/Reels/Shorts).
JANGAN membuat struktur video yang kaku atau berulang-ulang! Setiap video harus sinematik, kaya visual 2D animasi & infografis, dan benar-benar menyesuaikan topik, mekanisme, & lokasi spesifik dari input user.
{extra_style_block}

Buatlah JSON storyboard dengan struktur PERSIS seperti ini (hanya JSON valid, tanpa markdown):
{{
  "title": "Judul singkat video (maks 60 karakter)",
  "badge": "Label kategori atas (maks 24 karakter)",
  "mood": "upbeat",
  "social_meta": {{
    "hook_title": "Judul hook viral maksimal 70 karakter sesuai prompt",
    "caption": "Caption sosmed 2-3 kalimat menarik + CTA sesuai prompt",
    "hashtags": "#edukasi #fakta #shorts #fyp"
  }},
  "characters": {{
    "tokoh1": {{
      "gender": "male", "age": "adult", "role": "scientist",
      "shirt": "#0284c7", "pants": "#1e293b", "skin": "#f7ceb2", "hair": "#261a15",
      "hair_style": "short_parted", "glasses": true, "beard": false, "hat": "none"
    }}
  }},
  "scenes": [
    {{
      "set": "lab",
      "bg_prompt": "",
      "viz_3d": "chemistry_reaction",
      "viz_3d_params": {{"label": "Reaksi & Perubahan Zat"}},
      "custom_objects": [],
      "prop": "none",
      "fx": "none",
      "time_of_day": "day",
      "weather": "none",
      "bg_color": "",
      "camera": "medium",
      "actors": [
        {{
          "who": "tokoh1", "x": -1.0, "ry": 0.25,
          "beats": [
            {{"t": 0.0, "action": "point", "expression": "excited"}},
            {{"t": 0.5, "action": "talk", "expression": "happy"}}
          ]
        }}
      ],
      "overlay_type": "title",
      "title_text": "RAHASIA REAKSI\\nKIMIA INI!",
      "card_main": "", "card_sub": "", "card_meaning": "",
      "accent_color": "#0284c7",
      "speaker": "tokoh1",
      "speech": "Pernah bingung kenapa cairan ini bisa berubah warna sendiri saat dipanaskan?",
      "voice": "{v_id}"
    }}
  ]
}}

Aturan Kebebasan, Script Viral & Shot Director (WAJIB dipatuhi — STYLE_BIBLE):
1. Formula Hook & Naskah Viral (WAJIB langsung dari PROMPT user!):
   - `scenes[0]` WAJIB menjadi **HOOK PENAHAN SCROLL** yang digali langsung dari inti prompt user (fakta mengejutkan/paradoks/ancaman/komedi ekstrem dari topik itu — DILARANG basa-basi "halo guys", "kali ini kita akan membahas", atau intro generik!).
   - Di `scenes[0]`, WAJIB isi `overlay_type: "title"` dengan `title_text` 3–6 kata paling bikin penasaran dari prompt (misal `"NEKAT NAIK 2 MOTOR?!"`, `"RAHASIA TERSEMBUNYI..."`), ekspresi/aksi dramatis (`shock`, `point`, `laugh`, `jump`), dan kamera `closeup` / `dolly_zoom` / `dutch_dramatic`!
   - `mood`: pilih `"tense"` (berita serius/bahaya/misteri), `"comedy"` (lucu/konyol), `"warm"` (religi/sedih/inspiratif), `"lofi"` (edukasi/tutorial/penjelasan), atau `"upbeat"` (semangat/promo).
   - `social_meta`: WAJIB buat `hook_title`, `caption` sosmed siap upload + **pertanyaan pemancing debat/komentar (Comment-Bait)**, dan `hashtags` relevan dari prompt.
   - **Mid-Video Retention Cliffhanger**: Di adegan tengah (`scenes[2]` atau `scenes[3]`), sisipkan *pattern-interrupt* singkat yang bikin penonton betah nonton (misal *"Tapi tunggu, bagian paling parahnya baru mulai..."* + ganti sudut kamera ke `dutch_dramatic` / `low_angle`).
   - **Seamless Infinite Loop & Comment-Bait**: Buat kalimat terakhir di adegan penutup menyambung mulus ke kalimat Hook `scenes[0]` (*infinite loop*, misal akhir *"Dan ternyata penyebab utamanya..."* → awal *"...adalah kebiasaan ini!"*) ATAU lempar pertanyaan pemancing komentar singkat di akhir!
   - **Pattern Interrupt (<3.5 detik/adegan)**: 5–8 adegan mengalir cepat & padat (~9–15 kata per adegan, tanpa jeda kosong). Gunakan `overlay_type: "none"`, `"bubble"`, atau `infographic` di adegan cerita biar terasa seperti film kartun modern!
2. "set", "bg_prompt" & "custom_objects" (WAJIB UNIK SESUAI PROMPT — JANGAN SAMA SETIAP VIDEO!):
   - Pilih `"set"` paling cocok dari: `"lab"`, `"classroom"`, `"hospital"`, `"park"`, `"town"`, `"city"`, `"room"`, `"studio"`, `"tech_hub"`, `"volcano"`, `"forest"`, `"ocean"`, `"space"`, `"snow"`, `"desert"`, `"stage"`, `"history"`, `"track"`.
   - JIKA prompt menyebut tempat/konteks spesifik yang tidak generik (misal: kampus UPI Gedung Isola, masjid, warung makan, kafe, pasar, jalan tol, kamar tidur anak, stasiun kereta, pantai Bali, bengkel, pengadilan, dll), WAJIB isi `"bg_prompt"` dalam bahasa Inggris bergaya ilustrasi 2D vektor: `"2D flat vector illustration of <lokasi spesifik dari prompt>, Kurzgesagt style, clean geometric shapes, rich depth, no text, no people"` agar latar setiap video benar-benar sesuai prompt! Kosongkan `""` hanya jika `"set"` bawaan sudah persis cocok (misal lab/hospital/volcano/space).
   - Isi juga 3–6 `"custom_objects"` (`type`: `box`|`sphere`|`cone`|`torus`, `x`: -2..2, `y`: 0.2..2.5, `w`, `h`, `color`, `glow`) untuk dekorasi/ikon spesifik topik!
3. "characters" (WAJIB SESUAIKAN PAKAIAN, USIA, & ATRIBUT DENGAN PROMPT!):
   - Buat 1–3 karakter di `"characters"` yang benar-benar mencerminkan tokoh dalam prompt (misal jika tentang sekolah pakai `role: "school"`, jika tentang dokter/kesehatan pakai `"doctor"`, jika tentang doa/religi pakai `hat: "kopiah"` / `"hijab"`, jika tentang proyek pakai `"engineer"` + `hat: "hardhat"`, jika tentang olahraga pakai `"sport"`, jika tentang kantor/berita pakai `"formal_suit"`).
   - Variasikan `"gender"`, `"age"` (`"kid"` | `"teen"` | `"adult"` | `"elder"`), `"build"` (`"normal"` | `"slim"` | `"chubby"`), `"hair_style"` (`"short_parted"` | `"bob"` | `"ponytail"` | `"wavy"` | `"twin_buns"` | `"bun"` | `"spiky"` | `"slick_back"`), warna `"shirt"` & `"pants"` (hex), `"glasses"`, `"beard"`, `"hat"` (`"none"` | `"kopiah"` | `"hijab"` | `"cap"` | `"hardhat"` | `"crown"` | `"astronaut"`), dan `"hijab_color"`! Jangan pakai karakter yang itu-itu saja!
5. "viz_3d" & "viz_3d_params" (SISTEM ADAPTIF SAINS, DOKUMENTER & INFOGRAFIS 3D — WAJIB DIPAKAI SESUAI TOPIK!):
   Jangan hanya menampilkan karakter berbicara! Tampilkan mekanisme, cutaway, exploded view, dan simulasi 3D langsung di samping karakter dengan memilih `"viz_3d"` dari:
   - Geologi & Bencana Alam: `"volcano_cutaway"` (penampang gunung meletus, dapur magma, pipa kepundan, lava, abu), `"tectonic_earthquake"` (tumbukan lempeng tektonik & gelombang gempa), `"water_cycle"` (siklus air 3D: evaporasi, kondensasi, hujan)
   - Kimia: `"chemistry_atom"` (inti proton-neutron & orbit elektron 3D), `"chemistry_molecule"` (struktur molekul & ikatan kovalen 3D), `"chemistry_reaction"` (pembakar Bunsen, labu Erlenmeyer, perubahan warna larutan & gelembung gas)
   - Biologi & Anatomi: `"biology_heart"` (penampang 4 ruang jantung berdetak & aliran sel darah), `"biology_lungs"` (trakea, paru-paru bernapas, alveoli & pertukaran O2), `"biology_cell"` (penampang sel eukariotik, nukleus & mitokondria), `"biology_dna"` (heliks ganda DNA berputar), `"biology_brain"` (otak 3D & impuls sinapsis saraf)
   - Teknologi & Teknik: `"tech_engine"` (penampang mesin silinder, crankshaft, piston & percikan pembakaran), `"tech_cpu"` (exploded-view prosesor, silikon die, motherboard PCB & aliran listrik), `"tech_gears"` (transmisi roda gigi mekanik)
   - Fisika, Matematika & Astronomi: `"physics_wave"` (gelombang elektromagnetik 3D), `"physics_gravity_force"` (bandul fisika & panah vektor gaya/kecepatan 3D), `"math_3d_graph"` (grafik permukaan fungsi 3D z=f(x,y)), `"astronomy_solar"` (tata surya, orbit planet & bulan)
   - Motion Graphics & Data 3D: `"chart_3d"` (grafik silinder 3D dengan `viz_3d_params: {{"label": "Judul", "items": [{{"label": "A", "value": 80, "unit": "%"}}]}}`), `"timeline_3d"` (alur tahapan 3D dengan `viz_3d_params: {{"items": ["Tahap 1", "Tahap 2", "Tahap 3"]}}`).
   Saat `"viz_3d"` aktif, gunakan aksi `"point"` atau `"talk"` pada aktor agar tangan & tatapan karakter menunjuk langsung ke objek 3D!
6. "prop": `piano`, `podium_mic`, `park_bench`, `dining_table`, `bed`, `prayer_mat`, `study_desk`, `campfire`, `rocket`, `gift_box`, `motorcycle`, `car`, `volcano`, `smartphone_giant`, `building`, `none`.
7. "prop_query": (opsional, jika tidak memakai `viz_3d`) 1–2 kata bahasa Inggris untuk objek tambahan open-source.
8. "infographic": (opsional pendukung HUD) gunakan hanya bila tidak menumpuk dengan `viz_3d` (`stat_counter`, `bar_chart`, `comparison`, `step_list`). Utamakan objek 3D (`viz_3d`) sebagai pusat informasi!
9. "social_overlay", "keyword_pop", "split_screen", "shake", "lightning": fitur penahan retensi opsional sesuai konteks cerita.
10. "fx": `none`, `fire`, `smoke`, `lava`, `rain`, `snow`, `bubbles`.
11. "actors[].beats": buat 2–3 transisi aksi & ekspresi halus di tiap adegan (`point`, `talk`, `think`, `walk_in`, `walk`, `run`, `jump`, `wave`, `raise_hand`, `thumbs_up`, `palm_up`, `play_piano`, `type_laptop`, `pray`, `eat`, `read`, `speech_podium`, `debate`, `argue`, `clap`, `laugh`, `shock`, `salute`, `bow`, `cheer`, `idle`).
12. **Struktur Sinematografi Dokumenter & Kamera**: Susun progresi shot secara sinematik: `establishing_wide` (memperkenalkan dunia/fenomena) -> `medium` (karakter menjelaskan) -> `cutaway_closeup` / `detail_macro` (zoom dekat ke mekanisme internal `viz_3d`!) -> `orbit_left` / `orbit_right` / `crane_down` / `low_angle` / `push_in` / `pull_back`. Variasikan `"time_of_day"` (`morning`, `day`, `golden_hour`, `night`, `dramatic`) & `"weather"` (`none`, `rainy`, `dry`, `spring`, `snow`).
13. "voice": Narator/Indo: "{v_id}", Target A: "{v_a}", Target B: "{v_b}". Mode bahasa: {lang_mode}."""

    parts = [{"text": system_prompt + "\n\nMATERI INPUT:\n" + content}]

    payload = json.dumps({
        "contents": [{"parts": parts}],
        "generationConfig": {"temperature": 0.75, "responseMimeType": "application/json"}
    }).encode("utf-8")

    models = ["gemini-flash-latest", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-3-flash-preview", "gemini-2.0-flash"]
    hosts = [
        "https://generativelanguage.googleapis.com/v1beta/models",
        "https://aiplatform.googleapis.com/v1/publishers/google/models",
    ]
    data = None
    last_err = None
    for key_idx, api_key in enumerate(api_keys):
        for host in hosts:
            for model in models:
                url = f"{host}/{model}:generateContent"
                req = urllib.request.Request(
                    url, data=payload,
                    headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
                    method="POST"
                )
                try:
                    with urllib.request.urlopen(req, timeout=60) as resp:
                        data = json.loads(resp.read().decode("utf-8"))
                    print(f"Used key #{key_idx+1} -> {host}/{model}")
                    break
                except urllib.error.HTTPError as e:
                    body = e.read().decode("utf-8", errors="ignore")
                    last_err = f"key#{key_idx+1} {url} -> HTTP {e.code}: {body[:300]}"
                    print("Skip:", last_err)
                    if e.code in (401, 403, 429):
                        break  # quota/auth error on this key -> try next host/key
                except Exception as e:
                    last_err = f"key#{key_idx+1} {url} -> {e}"
                    print("Skip:", last_err)
            if data is not None:
                break
        if data is not None:
            break
    if data is None:
        raise RuntimeError(f"Semua API key & endpoint Gemini gagal. Error terakhir: {last_err}")

    raw_json = data["candidates"][0]["content"]["parts"][0]["text"].strip()
    raw_json = re.sub(r"^```json\s*|\s*```$", "", raw_json, flags=re.M)
    sb = json.loads(raw_json)

    # Ensure characters always use built-in articulated 3D Pixar-style rigs (no downloaded GLB characters)
    for cv in (sb.get("characters") or {}).values():
        if isinstance(cv, dict):
            cv.pop("glb", None)

    # Generate clean 3D-styled background images & open-source SVG props per scene
    for idx, sc in enumerate(sb.get("scenes", [])):
        bp = (sc.get("bg_prompt") or "").strip()
        if bp:
            out_file = f"bg_s{idx}.jpg"
            ok = gen_bg_gemini(bp, api_keys, out_file)
            if not ok:
                ok = gen_bg_pollinations(bp, out_file)
            if not ok:
                ok = gen_bg_wikimedia(bp[:80], out_file)
            sc["bg_image"] = out_file if ok else ""
            print(f"Scene {idx} bg_image:", sc["bg_image"] or f"fallback:{sc.get('set')}")
        pq = (sc.get("prop_query") or "").strip()
        if pq:
            matched_sloyd = None
            try:
                cat_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sloyd_catalog.json")
                sloyd_cat = json.load(open(cat_path, encoding="utf-8")) if os.path.exists(cat_path) else []
                ql = pq.lower()
                words = [w for w in re.split(r"\s+", ql) if len(w) > 2]
                for item in sloyd_cat:
                    hay = (item.get("name", "") + " " + item.get("category", "")).lower()
                    if any(w in hay for w in words):
                        matched_sloyd = item
                        break
                if matched_sloyd:
                    os.makedirs("models", exist_ok=True)
                    gname = f"sloyd_{matched_sloyd['id']}.glb"
                    gpath = os.path.join("models", gname)
                    if not os.path.exists(gpath):
                        raw_glb = urllib.request.urlopen(urllib.request.Request(matched_sloyd["url"], headers={"User-Agent": "Mozilla/5.0"}), timeout=25).read()
                        if len(raw_glb) > 10000:
                            with open(gpath, "wb") as gf:
                                gf.write(raw_glb)
                    if os.path.exists(gpath):
                        sc["prop_glb"] = f"models/{gname}"
                        print(f"Scene {idx} Sloyd 3D GLB prop ({pq}) -> models/{gname}")
            except Exception as e:
                print("Warning Sloyd prop match:", e)
            if not sc.get("prop_glb"):
                svg_file = f"prop_s{idx}.svg"
                if fetch_opensource_svg_prop(pq, svg_file):
                    sc["prop_svg"] = svg_file
                    print(f"Scene {idx} open-source SVG prop ({pq}) -> {svg_file}")

    with open("storyboard.json", "w", encoding="utf-8") as f:
        json.dump(sb, f, ensure_ascii=False, indent=2)
    print("Generated unlimited-location storyboard.json:", sb.get("title"), "scenes:", len(sb.get("scenes", [])))

if __name__ == "__main__":
    main()
