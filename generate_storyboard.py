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
    voiceover_block = ""
    if source_type == "article" and re.match(r"^https?://", raw_input, re.I):
        try:
            content = f"Ringkas dan jadikan video cerita/edukasi menarik dari artikel berikut:\n{fetch_url_text(raw_input)}"
        except Exception as e:
            content = f"Topik artikel dari URL ({raw_input}): {e}"
    elif source_type == "voiceover":
        voiceover_block = """
MODE KHUSUS YANG DIPILIH USER: **NASKAH VOICE OVER SIAP BACA (EXACT SCRIPT)**!
- User sudah menulis naskah Voice Over lengkap di MATERI INPUT!
- DILARANG mengubah, memotong, meringkas, atau mengarang ulang narasi user!
- Pecah kalimat-kalimat naskah Voice Over user secara BERURUTAN dan PERSIS KATA DEMI KATA ke dalam field `"speech"` tiap adegan (semua kata dari awal sampai akhir naskah WAJIB terpakai utuh!).
- Tugasmu adalah merancang visual 2D yang paling kaya & cocok untuk tiap kalimat `"speech"` tersebut (latar, `scene_anim` timelapse, `viz_3d`, karakter Chibi atau `actors: []` tanpa karakter, properti, dan teknik kamera sinematografi!)."""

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
    extra_style_block = "" if source_type == "voiceover" else style_directives.get(video_style, "")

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
2. "set", "scene_anim", "bg_prompt" & "custom_objects" (WAJIB UNIK SESUAI PROMPT — OTOMATIS ADAPTIF & BISA TIMELAPSE TANPA KARAKTER!):
   - Pilih `"set"` paling cocok dari: `"lab"`, `"classroom"`, `"hospital"`, `"park"`, `"town"`, `"city"`, `"room"`, `"studio"`, `"tech_hub"`, `"volcano"`, `"forest"`, `"ocean"`, `"underwater"`, `"space"`, `"snow"`, `"desert"`, `"stage"`, `"history"`, `"track"`.
   - **ANIMASI LATAR PENUH / TIMELAPSE (`"scene_anim"` & `"actors": []`)**: Jika adegan menjelaskan pertumbuhan/pembangunan/fenomena alam (misal pembangunan gedung, pertumbuhan tumbuhan dari biji ke pohon, dll), isi `"scene_anim"`: `"timelapse_building"` | `"timelapse_plant"` | `"none"` dan BOLEH kosongkan `"actors": []` (tanpa karakter!) agar latar beranimasi penuh dari awal hingga akhir adegan!
   - JIKA prompt menyebut dunia/lokasi/objek khusus yang tidak persis sama dengan `"set"` bawaan (misal: dasar laut dalam, pasar tradisional, masjid, warung, dapur, sawah, pabrik, bandara, pengadilan, kampus UPI Isola, dll), WAJIB isi `"bg_prompt"` dalam bahasa Inggris bergaya ilustrasi 2D vektor: `"2D flat vector illustration of <lokasi & objek spesifik dari prompt>, Kurzgesagt style, rich foreground and background, vibrant lighting, no text, no people"` agar sistem otomatis membuatkan latar & objek custom-nya tanpa perlu ubah kode!
   - Isi juga 3–6 `"custom_objects"` (`type`: `box`|`sphere`|`cone`|`torus`, `x`: -2..2, `y`: 0.2..2.5, `w`, `h`, `color`, `glow`) dan `"prop_query"` (1–3 kata bahasa Inggris, misal `"submarine"`, `"coral reef"`, `"mosque"`, `"tractor"`) untuk objek pendukung otomatis!
3. "characters" (WAJIB SESUAIKAN PAKAIAN, USIA, & ATRIBUT DENGAN PROMPT!):
   - Buat 1–3 karakter di `"characters"` yang benar-benar mencerminkan tokoh dalam prompt (misal jika tentang sekolah pakai `role: "school"`, jika tentang dokter/kesehatan pakai `"doctor"`, jika tentang doa/religi pakai `hat: "kopiah"` / `"hijab"`, jika tentang proyek pakai `"engineer"` + `hat: "hardhat"`, jika tentang olahraga pakai `"sport"`, jika tentang kantor/berita pakai `"formal_suit"`).
   - Variasikan `"gender"`, `"age"` (`"baby"` | `"kid"` | `"teen"` | `"adult"` | `"elder"`), `"build"` (`"normal"` | `"slim"` | `"chubby"`), `"hair_style"` (`"conan"` | `"nobita"` | `"upin_ipin"` | `"masha"` | `"short_parted"` | `"bob"` | `"ponytail"` | `"wavy"` | `"twin_buns"` | `"bun"` | `"spiky"` | `"slick_back"`), warna `"shirt"` & `"pants"` (hex), `"glasses"`, `"beard"`, `"hat"` (`"none"` | `"kopiah"` | `"hijab"` | `"cap"` | `"hardhat"` | `"crown"` | `"astronaut"`), dan `"hijab_color"`! Jangan pakai karakter yang itu-itu saja!
5. "viz_3d" & "viz_3d_params" (SISTEM ADAPTIF UNIVERSAL UNTUK SEMUA BIDANG APAPUN!):
   Jangan hanya menampilkan karakter berbicara! Tampilkan mekanisme, proses, siklus, cutaway, atau diagram langsung di atas karakter dengan memilih `"viz_3d"` dari:
   - **UNIVERSAL (untuk topik APAPUN yang tidak ada di daftar khusus — misal siklus hidup manusia lahir-mati, pertumbuhan tumbuhan, pembuatan bangunan, edukasi kesehatan/reproduksi, resep, bisnis, hukum, sejarah, dll)**:
     Gunakan `"universal_diagram"` / `"lifecycle"` / `"process_flow"` dengan `"viz_3d_params"`:
     `{{"title": "Judul Diagram", "stages": [{{"label": "Tahap 1", "sublabel": "Detail", "icon": "baby|kid|teen|adult|elder|seed|sprout|tree|foundation|frame|building|heart|cell|egg|gear|coin", "color": "#38bdf8"}}]}}`
     ATAU `"cutaway_layers"` dengan `"viz_3d_params": {{"title": "Struktur", "layers": [{{"label": "Lapisan 1", "color": "#38bdf8"}}]}}`!
   - Geologi & Bencana Alam: `"volcano_cutaway"`, `"tectonic_earthquake"`, `"water_cycle"`
   - Kimia: `"chemistry_atom"`, `"chemistry_molecule"`, `"chemistry_reaction"`
   - Biologi & Anatomi: `"biology_heart"`, `"biology_lungs"`, `"biology_cell"`, `"biology_dna"`, `"biology_brain"`
   - Teknologi & Teknik: `"tech_engine"`, `"tech_cpu"`, `"tech_gears"`
   - Fisika, Matematika & Astronomi: `"physics_wave"`, `"physics_gravity_force"`, `"math_3d_graph"`, `"astronomy_solar"`
   - Motion Graphics & Data: `"chart_3d"` (`bars: [{{"label": "A", "value": 80}}]`), `"timeline_3d"` (`steps: ["Tahap 1", "Tahap 2"]`).
   Saat `"viz_3d"` aktif, gunakan aksi `"point"` atau `"talk"` pada aktor agar tangan & tatapan karakter menunjuk ke diagram!
6. "prop": `piano`, `podium_mic`, `park_bench`, `dining_table`, `bed`, `prayer_mat`, `study_desk`, `campfire`, `rocket`, `gift_box`, `motorcycle`, `car`, `volcano`, `smartphone_giant`, `building`, `none`.
7. "prop_query": WAJIB diisi 1–3 kata bahasa Inggris di setiap adegan (misal `"microscope"`, `"rocket"`, `"volcano"`, `"money bag"`, `"stethoscope"`, `"books"`) agar sistem selalu mengunduh ikon/objek SVG berwarna yang sesuai topik adegan tersebut!
8. "infographic": `none` (utamakan `"viz_3d"` holografis gaya Jarvis agar tidak bertumpuk).
9. "social_overlay", "keyword_pop", "split_screen", "shake", "lightning": fitur penahan retensi opsional sesuai konteks cerita.
10. "fx": `none`, `fire`, `smoke`, `lava`, `rain`, `snow`, `bubbles`.
11. "actors[].beats": buat 2–3 transisi aksi & ekspresi halus di tiap adegan (`point`, `talk`, `think`, `walk_in`, `walk`, `run`, `jump`, `wave`, `raise_hand`, `thumbs_up`, `palm_up`, `play_piano`, `type_laptop`, `pray`, `eat`, `read`, `speech_podium`, `debate`, `argue`, `clap`, `laugh`, `shock`, `salute`, `bow`, `cheer`, `idle`).
12. **Sinematografi & Teknik Videografi Profesional (`"camera"`)**: Pilih teknik kamera paling pas untuk tiap adegan agar video dinamis:
   - **Ukuran Shot**: `extreme_wide`, `establishing_wide`, `wide`, `medium_wide`, `medium`, `medium_closeup`, `closeup`, `extreme_closeup`, `over_the_shoulder`
   - **Gerakan Kamera**: `dolly_in`, `dolly_out`, `dolly_zoom` (efek Vertigo), `truck_left`, `truck_right`, `pan_left`, `pan_right`, `tilt_up`, `tilt_down`, `crane_up`, `crane_down`, `orbit_left`, `orbit_right`, `push_in`, `pull_back`, `whip_pan`, `handheld`, `rack_focus`
   - **Sudut Kamera (Angle)**: `eye_level`, `low_angle`, `high_angle`, `birds_eye`, `worms_eye`, `dutch_dramatic`, `dutch_subtle`
   Variasikan `"time_of_day"` (`morning`, `day`, `golden_hour`, `night`, `dramatic`) & `"weather"` (`none`, `rainy`, `dry`, `spring`, `snow`).
13. "voice": Narator/Indo: "{v_id}", Target A: "{v_a}", Target B: "{v_b}". Mode bahasa: {lang_mode}.{voiceover_block}"""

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

    # Non-empty scene safety net & custom background/SVG prop generation
    set_default_props = {
        "room": "bed", "classroom": "study_desk", "park": "park_bench",
        "city": "car", "town": "motorcycle", "ocean": "campfire",
        "stage": "podium_mic", "history": "podium_mic", "space": "rocket",
    }
    for idx, sc in enumerate(sb.get("scenes", [])):
        if (sc.get("prop") in (None, "", "none")) and (sc.get("viz_3d") in (None, "", "none")) and not sc.get("custom_objects"):
            sc["prop"] = set_default_props.get(str(sc.get("set", "")).lower(), "smartphone_giant")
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
