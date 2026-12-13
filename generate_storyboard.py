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
    # Try Gemini native image generation across all available API keys
    for key_idx, api_key in enumerate(api_keys):
        for model in ("gemini-2.5-flash-image", "gemini-2.0-flash-exp-image-generation"):
            try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
                payload = json.dumps({
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"responseModalities": ["IMAGE"]}
                }).encode("utf-8")
                req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"}, method="POST")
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

def crop_panel_9x16(src_path, box_pct, out_path, fallback_idx=0, total_scenes=1):
    from PIL import Image, ImageFilter
    img = Image.open(src_path).convert("RGB")
    W, H = img.size
    if isinstance(box_pct, (list, tuple)) and len(box_pct) == 4:
        x1, y1, x2, y2 = [float(v) for v in box_pct]
    else:
        cols = 5 if total_scenes >= 8 else (3 if total_scenes >= 5 else max(1, total_scenes))
        rows = max(1, (total_scenes + cols - 1) // cols)
        r, c = divmod(fallback_idx, cols)
        x1, x2 = (c / cols) * 100.0, ((c + 1) / cols) * 100.0
        y1, y2 = (r / rows) * 100.0, ((r + 1) / rows) * 100.0

    # Trim 1.2% inner margin to strip white/black grid lines
    pw, ph = max(1.0, x2 - x1), max(1.0, y2 - y1)
    mx, my = pw * 0.015, ph * 0.015
    left = max(0, int((x1 + mx) / 100.0 * W))
    top = max(0, int((y1 + my) / 100.0 * H))
    right = min(W, int((x2 - mx) / 100.0 * W))
    bottom = min(H, int((y2 - my) / 100.0 * H))
    if right <= left + 10 or bottom <= top + 10:
        left, top, right, bottom = 0, 0, W, H
    crop = img.crop((left, top, right, bottom))

    # Fit cleanly to 720x1280 (9:16) with blurred edge fill if aspect ratio differs
    TW, TH = 720, 1280
    cw, ch = crop.size
    if abs((cw / ch) - (TW / TH)) < 0.18:
        scale = max(TW / cw, TH / ch)
        resized = crop.resize((int(cw * scale), int(ch * scale)), Image.LANCZOS)
        ox = (resized.width - TW) // 2
        oy = (resized.height - TH) // 2
        final_img = resized.crop((ox, oy, ox + TW, oy + TH))
    else:
        bg_scale = max(TW / cw, TH / ch)
        bg = crop.resize((int(cw * bg_scale), int(ch * bg_scale)), Image.BILINEAR)
        ox, oy = (bg.width - TW) // 2, (bg.height - TH) // 2
        bg = bg.crop((ox, oy, ox + TW, oy + TH)).filter(ImageFilter.GaussianBlur(18))
        fg_scale = min(TW / cw, TH / ch)
        fg = crop.resize((int(cw * fg_scale), int(ch * fg_scale)), Image.LANCZOS)
        bg.paste(fg, ((TW - fg.width) // 2, (TH - fg.height) // 2))
        final_img = bg

    final_img.save(out_path, "JPEG", quality=92)
    return True

def main():
    api_keys = get_api_keys()
    if not api_keys:
        raise RuntimeError("GEMINI_API_KEY belum diset di GitHub Secrets!")
    print(f"Loaded {len(api_keys)} Gemini API key(s)")

    raw_input = os.environ.get("PROMPT_TEXT", "").strip()
    source_type = os.environ.get("SOURCE_TYPE", "prompt").strip()
    lang_mode = os.environ.get("LANGUAGE_MODE", "id_only").strip()
    sb_image_url = os.environ.get("STORYBOARD_IMAGE_URL", "").strip()
    sb_mode = os.environ.get("STORYBOARD_MODE", "3d_recreate").strip()

    sb_ref_path = None
    sb_ref_b64 = None
    sb_ref_mime = "image/jpeg"
    if sb_image_url:
        import io, subprocess
        from PIL import Image
        img_bytes = b""
        for attempt in range(2):
            try:
                if attempt == 0:
                    req = urllib.request.Request(sb_image_url, headers={
                        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                        "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                    })
                    with urllib.request.urlopen(req, timeout=30) as resp:
                        img_bytes = resp.read()
                else:
                    img_bytes = subprocess.check_output(["curl", "-sSL", "-A", "curl/8.5.0", sb_image_url], timeout=30)
                im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
                sb_ref_path = "storyboard_ref.img"
                with open(sb_ref_path, "wb") as f:
                    f.write(img_bytes)
                # Re-encode clean JPEG (max 1600px) for Gemini Vision to avoid C2PA/huge-PNG 400 errors
                im_gem = im.copy()
                im_gem.thumbnail((1600, 1600), Image.LANCZOS)
                buf = io.BytesIO()
                im_gem.save(buf, "JPEG", quality=90)
                sb_ref_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
                print(f"Downloaded valid storyboard image ({len(img_bytes)} bytes -> {im.size[0]}x{im.size[1]}, mode={sb_mode})")
                break
            except Exception as e:
                print(f"Download/decode attempt {attempt+1} failed ({len(img_bytes)} bytes):", e)
                sb_ref_path = None
                sb_ref_b64 = None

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
      "fx": "sparkles",
      "time_of_day": "day",
      "weather": "none",
      "bg_color": "",
      "camera": "orbit_left",
      "transition": "match_cut",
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
1. Formula Naskah Viral:
   - Kalimat 1 = **HOOK langsung** (paradox/fakta mengejutkan/situasi kocak berisiko, TANPA basa-basi "halo guys" atau intro logo!).
   - Lanjut **Setting konkret** -> **Eskalasi 2-4 beat** (aksi makin kacau/menegangkan + properti visual yang harfiah menggambarkan kalimat) -> **Momen Misteri / Pivot** -> **Payoff/Punchline singkat** tepat di kalimat terakhir.
   - Durasi & Tempo: 5–8 adegan mengalir cepat & padat (~10–16 kata per adegan, tanpa jeda kosong). Gunakan `overlay_type: "none"` atau `"bubble"` di adegan cerita biar terasa seperti film kartun, bukan slide presentasi!
2. "custom_objects": WAJIB isi 4–12 objek 3D (`box`, `cylinder`, `sphere`, `cone`, `torus`, `glow: true` untuk lampu/api) untuk membangun **landmark, bangunan, atau dekorasi khas** sesuai topik (misal: Villa Isola UPI, Monas, Masjid, Kafe, Ruang Kelas, Panggung Konser, Pasar, dll) di z = -4 sampai -10!
3. "bg_prompt": deskripsi bahasa Inggris gaya 3D pastel clay / painted toon yang sangat spesifik dengan lokasi adegan (tanpa karakter/teks).
4. "characters": WAJIB buat karakter yang UNIK dan BERBEDA di setiap video (jangan itu-itu saja!). Pilih `age`: `kid`|`teen`|`adult`|`elder`, `hair_style`: `short_parted`|`spiky`|`bob`|`ponytail`|`twin_buns`|`slick_back`|`bald`, `outfit`: `casual`|`hoodie`|`jacket`|`sport`|`formal_suit`|`robe`, `hat`: `none`|`kopiah`|`hijab`|`cap`|`astronaut`|`crown`, `glasses`, `beard`, warna kulit/rambut/baju bervariasi (atau `"glb": "RobotExpressive.glb"` / `"Xbot.glb"`).
5. "prop": `piano`, `podium_mic`, `park_bench`, `dining_table`, `bed`, `prayer_mat`, `study_desk`, `campfire`, `rocket`, `gift_box`, `none`.
6. "fx": `none`, `sparkles`, `confetti`, `hearts`, `fire`, `smoke`, `lava`, `rain`, `snow`, `bubbles`.
7. "actors[].beats": buat 2–3 transisi aksi & ekspresi di dalam satu adegan (`raise_hand`, `thumbs_up`, `peace`, `fist`, `ok_sign`, `palm_up`, `play_piano`, `type_laptop`, `walk_in`, `walk`, `run`, `jump`, `wave`, `point`, `think`, `pray`, `eat`, `sleep`, `read`, `speech_podium`, `debate`, `argue`, `heart_hands`, `sad_sit`, `dance`, `clap`, `laugh`, `shock`, `whisper`, `salute`, `hug`, `high_five`, `bow`, `cheer`, `float`, `talk`, `idle`).
8. "camera", "transition", "time_of_day", & "weather": WAJIB berubah mengikuti emosi cerita (misal pembukaan `day`/`morning` -> eskalasi `golden_hour` -> klimaks/penjelasan `night`/`dramatic`)! Pilih `"camera"` dari: `establishing_wide`, `zoom_in`, `zoom_out`, `orbit_left`, `orbit_right`, `orbit_360`, `top_down`, `piano_overhead`, `over_the_shoulder`, `macro_hands`, `low_angle`, `high_angle`, `dolly_zoom`, `dutch_dramatic`, `closeup`, `pan_left`, `pan_right`, `medium` (dan isi `"cam_from"`, `"cam_to"`, `"fov_from"`, `"fov_to"` untuk kamera *gliding* yang sinematik!). Pilih `"transition"` dari: `match_cut`, `whip`, `dip_black`, `flash`. Pilih `"weather"` dari: `none`, `rainy` (musim hujan), `dry` (musim kemarau), `spring` (musim semi kelopak bunga), `snow` (musim salju).
9. "voice": Narator/Indo: "{v_id}", Target A: "{v_a}", Target B: "{v_b}". Mode bahasa: {lang_mode}."""

    if sb_ref_b64:
        system_prompt += f"""

INSTRUKSI KHUSUS GAMBAR STORYBOARD TERLAMPIR (WAJIB DIPATUHI):
User melampirkan 1 gambar storyboard yang berisi beberapa panel/adegan bernomor atau berurutan!
1. BACA setiap panel secara berurutan (1, 2, 3...) dari kiri ke kanan, atas ke bawah. Buat jumlah `scenes` PERSIS sesuai jumlah panel yang ada di gambar (misal jika ada 10 panel, buat 10 scenes!).
2. Di setiap scene, WAJIB tambahkan `"panel_box": [x1_pct, y1_pct, x2_pct, y2_pct]` (persentase 0 sampai 100 posisi kotak panel tersebut pada gambar, misal panel kiri atas dari 5 kolom x 2 baris adalah `[0, 0, 20, 50]`).
3. Ekstrak desain karakter (warna baju/hoodie/seragam, rambut, aksesoris/topi) dan latar dari gambar tersebut ke `characters` dan `bg_prompt` (latar bersih tanpa karakter jika mode 3d_recreate).
4. Gabungkan kejadian di setiap panel dengan MATERI INPUT user menjadi `speech` narasi/dialog yang hidup, mengalir, dan nyambung antar panel!"""

    parts = [{"text": system_prompt + "\n\nMATERI INPUT:\n" + content}]
    if sb_ref_b64:
        parts.append({"inlineData": {"mimeType": sb_ref_mime, "data": sb_ref_b64}})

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

    # Crop storyboard panels directly OR generate clean 3D-styled background images per scene
    scenes_list = sb.get("scenes", [])
    n_scenes = len(scenes_list)
    for idx, sc in enumerate(scenes_list):
        if sb_ref_path and sb_mode == "panel_direct":
            out_file = f"panel_s{idx}.jpg"
            crop_panel_9x16(sb_ref_path, sc.get("panel_box"), out_file, idx, n_scenes)
            sc["bg_image"] = out_file
            sc["panel_direct"] = True
            print(f"Scene {idx} cropped storyboard panel -> {out_file}")
        else:
            bp = (sc.get("bg_prompt") or "").strip()
            if bp:
                out_file = f"bg_s{idx}.jpg"
                ok = gen_bg_gemini(bp, api_keys, out_file)
                if not ok:
                    ok = gen_bg_pollinations(bp, out_file)
                sc["bg_image"] = out_file if ok else ""
                print(f"Scene {idx} bg_image:", sc["bg_image"] or f"fallback:{sc.get('set')}")

    with open("storyboard.json", "w", encoding="utf-8") as f:
        json.dump(sb, f, ensure_ascii=False, indent=2)
    print("Generated unlimited-location storyboard.json:", sb.get("title"), "scenes:", len(sb.get("scenes", [])))

if __name__ == "__main__":
    main()
