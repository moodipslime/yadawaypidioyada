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

    system_prompt = f"""Kamu adalah sutradara film animasi kartun/game 3D vertikal (9:16 TikTok/Reels/Shorts).
JANGAN membuat struktur video yang kaku atau berulang-ulang! Setiap video harus unik, sinematik, dan benar-benar sesuai alur cerita & lokasi spesifik dari input user.
Contoh: jika input tentang "Kampus UPI Bandung", kamu HARUS merakit bangunan ikonik **Villa Isola** (gedung putih Art Deco melengkung, kubah/rotunda tengah, sayap simetris, tangga depan, taman hijau) di `custom_objects` + latar `bg_prompt` yang sesuai, bukan kota generik!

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
      "gender": "male", "age": "teen", "outfit": "casual",
      "shirt": "#dc2626", "pants": "#1e293b", "skin": "#f3c9a6", "hair": "#3a2a26",
      "glasses": false, "beard": false, "hat": "none"
    }}
  }},
  "scenes": [
    {{
      "set": "park",
      "bg_prompt": "Cute 3D pastel clay-style Villa Isola UPI Bandung historic white art deco campus building with lush green garden and blue sky, soft cinematic lighting, vertical 9:16, empty foreground floor, no characters, no people, no text",
      "custom_objects": [
        {{"shape": "cylinder", "r": 2.4, "h": 3.4, "col": "#f8fafc", "x": 0, "y": 1.7, "z": -7.5}},
        {{"shape": "sphere", "r": 1.7, "col": "#e2e8f0", "x": 0, "y": 3.6, "z": -7.5}},
        {{"shape": "box", "w": 8.5, "h": 2.4, "d": 2.2, "col": "#f1f5f9", "x": 0, "y": 1.2, "z": -8.2}},
        {{"shape": "box", "w": 3.2, "h": 0.4, "d": 1.6, "col": "#cbd5e1", "x": 0, "y": 0.2, "z": -5.6}}
      ],
      "prop": "none",
      "fx": "none",
      "time_of_day": "day",
      "weather": "none",
      "bg_color": "",
      "camera": "orbit_left",
      "cam_from": [-1.8, 2.0, 10.5],
      "cam_to": [0.6, 1.6, 7.6],
      "fov_from": 40,
      "fov_to": 32,
      "actors": [
        {{
          "who": "tokoh1", "x": 0, "ry": 0.15,
          "beats": [
            {{"t": 0.0, "action": "walk_in", "expression": "excited"}},
            {{"t": 0.4, "action": "point", "expression": "happy"}}
          ]
        }}
      ],
      "overlay_type": "title",
      "title_text": "Selamat Datang\\ndi Kampus UPI!",
      "card_main": "", "card_sub": "", "card_meaning": "",
      "accent_color": "#dc2626",
      "speaker": "tokoh1",
      "speech": "Ini dia Villa Isola, ikon paling bersejarah di Kampus UPI Bandung!",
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
2. "custom_objects": WAJIB isi 4–12 objek 3D (`box`, `cylinder`, `sphere`, `cone`, `torus`, `glow: true` untuk lampu/api) untuk membangun **landmark, bangunan, atau dekorasi khas** sesuai topik (misal: Villa Isola UPI, Monas, Masjid, Kafe, Ruang Kelas, Panggung Konser, Pasar, dll) di z = -4 sampai -10!
3. "bg_prompt": deskripsi bahasa Inggris gaya 3D pastel clay / painted toon yang sangat spesifik dengan lokasi adegan (tanpa karakter/teks).
4. "characters": WAJIB pakai model 3D `.glb` hasil download (JANGAN pakai karakter manual polos!) dan buat BERBEDA di setiap video! Pilih `"glb"` dari:
   - Animasi tulang penuh (skeletal rigged): `"Soldier.glb"`, `"Michelle.glb"`, `"RobotExpressive.glb"`, `"Xbot.glb"`
   - Cowok Sloyd: `"sloyd:0d5pz78p"` (Boy), `"sloyd:wyqwqeu0"` (Adventure), `"sloyd:98qwjwad"` (Action Hero), `"sloyd:30pk5rmo"` (Adventurer Boy), `"sloyd:6ei8w3ie"` (Chibi), `"sloyd:8hddbgna"` (Roblox), `"sloyd:q2acw69n"` (Robot)
   - Cewek Sloyd: `"sloyd:lw9oz2u1"` (Girl), `"sloyd:k81l5ayt"` (Princess), `"sloyd:yjd3gt8y"` (Onesie)
   - WAJIB isi variasi `"build"` (`"normal"` | `"fat"` | `"chubby"` | `"slim"` | `"athletic"` | `"tall"`), `"shirt"` (hex), `"pants"` (hex), `"shoe"` (hex), `"hair"` (hex), dan `"gender"` (`"male"` | `"female"`)!
5. "prop": `piano`, `podium_mic`, `park_bench`, `dining_table`, `bed`, `prayer_mat`, `study_desk`, `campfire`, `rocket`, `gift_box`, `motorcycle`, `car`, `volcano`, `smartphone_giant`, `building`, `none`.
6. "prop_query": (OPSIONAL tapi SANGAT DIANJURKAN!) 1–2 kata bahasa Inggris untuk objek apa saja di dunia nyata (mesin akan otomatis mencocokkan ke **64 model 3D `.glb` Sloyd** seperti `Boy Character`, `Dinosaur`, `Robotic Wolf`, `Penguin Plush`, `Spiked Baseball Cap`, `Shop`, atau **200.000+ ilustrasi open-source Iconify** seperti `"hospital"`, `"airplane"`, `"pizza"`, `"money bag"`, `"police car"`, `"earth globe"`).
7. "infographic": (WAJIB pakai di 2–4 adegan jika materi berisi data/fakta/edukasi/berita/perbandingan/langkah!) Objek JSON untuk infografis animasi bergerak:
   - `{{"type": "stat_counter", "title": "...", "tag": "FAKTA", "value": 85, "unit": "%", "percent": 85, "subtitle": "..."}}`
   - `{{"type": "bar_chart", "title": "...", "tag": "DATA", "items": [{{"label": "A", "value": 80, "unit": "%"}}, {{"label": "B", "value": 45, "unit": "%"}}]}}`
   - `{{"type": "comparison", "title": "...", "tag": "VS", "left_title": "Cara Salah", "left_text": "...", "right_title": "Cara Benar", "right_text": "..."}}`
   - `{{"type": "step_list", "title": "...", "tag": "LANGKAH", "items": ["Langkah 1...", "Langkah 2...", "Langkah 3..."]}}`
8. "social_overlay", "keyword_pop", "split_screen", "shake", "lightning" (FITUR VIRAL!):
   - `"social_overlay"`: (opsional) `{{"type": "breaking_news"|"chat_wa"|"comment_pop", "author": "...", "text": "..."}}` untuk berita, chat masuk, atau komentar netizen.
   - `"keyword_pop"`: (opsional) 1–3 kata kunci paling mengejutkan (misal `"BAHAYA!"`, `"RP 100 JUTA"`, `"ILEGAL!"`) yang muncul besar di tengah layar!
   - `"split_screen"`: (opsional) `{{"top_label": "SEBELUM", "bottom_label": "SESUDAH", "top_color": "#ef4444", "bottom_color": "#10b981"}}` untuk perbandingan visual.
   - `"shake"`: `true` saat momen kaget/tabrakan/fakta ekstrem; `"lightning"`: `true` saat badai petir.
9. "fx": `none`, `fire`, `smoke`, `lava`, `rain`, `snow`, `bubbles` (tanpa partikel ornamen berlebih).
10. "actors[].beats": buat 2–3 transisi aksi & ekspresi di dalam satu adegan (`raise_hand`, `thumbs_up`, `peace`, `fist`, `ok_sign`, `palm_up`, `play_piano`, `type_laptop`, `walk_in`, `walk`, `run`, `jump`, `wave`, `point`, `think`, `pray`, `eat`, `sleep`, `read`, `speech_podium`, `debate`, `argue`, `heart_hands`, `sad_sit`, `dance`, `clap`, `laugh`, `shock`, `whisper`, `salute`, `hug`, `high_five`, `bow`, `cheer`, `float`, `talk`, `idle`).
11. **Dialog Multi-Karakter**: Jika topik cocok untuk dialog/debat, buat 2 karakter (`male` & `female`) di `characters`, lalu ganti `"speaker"` dan `"voice_gender"` (`"male"` / `"female"`) antar adegan agar suaranya gantian cewek-cowok!
12. "camera", "time_of_day", & "weather": WAJIB berubah mengikuti emosi cerita (misal pembukaan `day`/`morning` -> eskalasi `golden_hour` -> klimaks/penjelasan `night`/`dramatic`)! Pilih `"camera"` dari: `establishing_wide`, `zoom_in`, `zoom_out`, `orbit_left`, `orbit_right`, `orbit_360`, `top_down`, `piano_overhead`, `over_the_shoulder`, `macro_hands`, `low_angle`, `high_angle`, `dolly_zoom`, `dutch_dramatic`, `closeup`, `pan_left`, `pan_right`, `medium` (dan isi `"cam_from"`, `"cam_to"`, `"fov_from"`, `"fov_to"` untuk kamera *gliding* yang sinematik!). Pilih `"weather"` dari: `none`, `rainy` (musim hujan), `dry` (musim kemarau), `spring` (musim semi kelopak bunga), `snow` (musim salju).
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

    # On-demand Sloyd 372-model GLB downloader (keeps repo lightweight while unlocking all 372 models)
    try:
        cat_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sloyd_catalog.json")
        sloyd_cat = json.load(open(cat_path, encoding="utf-8")) if os.path.exists(cat_path) else []
        if sloyd_cat:
            male_ids = ["0d5pz78p", "wyqwqeu0", "98qwjwad", "30pk5rmo", "6ei8w3ie", "8hddbgna", "q2acw69n"]
            female_ids = ["lw9oz2u1", "k81l5ayt", "yjd3gt8y"]
            os.makedirs("models", exist_ok=True)
            for c_idx, (ck, cv) in enumerate((sb.get("characters") or {}).items()):
                g = str(cv.get("glb") or "")
                if not g:
                    pool = female_ids if cv.get("gender") == "female" else male_ids
                    pick = pool[(abs(hash(raw_input + ck)) + c_idx) % len(pool)]
                    g = f"sloyd:{pick}"
                if g in ("Soldier.glb", "Michelle.glb"):
                    fpath = os.path.join("models", g)
                    if not os.path.exists(fpath):
                        url = f"https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/{g}"
                        raw_glb = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=25).read()
                        if len(raw_glb) > 10000:
                            with open(fpath, "wb") as gf:
                                gf.write(raw_glb)
                    if os.path.exists(fpath):
                        print(f"Downloaded rigged 3D GLB for {ck} -> models/{g}")
                    continue
                if g.startswith("sloyd:"):
                    sid = g.split(":", 1)[1].strip()
                    entry = next((x for x in sloyd_cat if x["id"] == sid), sloyd_cat[abs(hash(raw_input + ck)) % len(sloyd_cat)])
                    fname = f"sloyd_{entry['id']}.glb"
                    fpath = os.path.join("models", fname)
                    if not os.path.exists(fpath):
                        raw_glb = urllib.request.urlopen(urllib.request.Request(entry["url"], headers={"User-Agent": "Mozilla/5.0"}), timeout=25).read()
                        if len(raw_glb) > 10000:
                            with open(fpath, "wb") as gf:
                                gf.write(raw_glb)
                    if os.path.exists(fpath):
                        cv["glb"] = fname
                        print(f"Downloaded Sloyd 3D GLB for {ck} -> models/{fname}")
                    else:
                        cv.pop("glb", None)
    except Exception as e:
        print("Warning Sloyd GLB fetch:", e)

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
