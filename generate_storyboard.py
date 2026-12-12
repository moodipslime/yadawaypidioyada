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

def gen_bg_gemini(prompt, api_key, out_path):
    # Try Gemini native image generation (free tier supported models)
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
    try:
        q = urllib.parse.quote(prompt)
        url = f"https://image.pollinations.ai/prompt/{q}?width=720&height=1280&nologo=true&model=flux"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = resp.read()
        if len(data) > 5000:
            with open(out_path, "wb") as f:
                f.write(data)
            return True
    except Exception:
        pass
    return False

def main():
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY belum diset di GitHub Secrets!")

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

    system_prompt = f"""Kamu adalah sutradara video pendek animasi 3D pastel vertikal (9:16 TikTok/Reels/Shorts).
Gaya visual 3D pastel clay & karakter chibi sudah paten, TAPI ALUR CERITA DAN LOKASI BEBAS TANPA BATAS sesuai topik/berita dari user!

Buatlah JSON storyboard dengan struktur PERSIS seperti ini (hanya JSON valid, tanpa markdown):
{{
  "title": "Judul singkat video (maks 60 karakter)",
  "badge": "Label kategori atas (maks 24 karakter, misal: Berita Terkini / Fakta Alam / Belajar Bahasa)",
  "scenes": [
    {{
      "set": "studio",
      "bg_prompt": "Cute 3D pastel clay-style miniature scene of Borobudur temple at sunrise, soft studio lighting, smooth matte clay render, vertical 9:16, empty foreground floor, no characters, no people, no text",
      "fx": "sparkles",
      "bg_color": "",
      "camera": "medium",
      "actors": [
        {{ "who": "girl", "action": "wave", "x": 0, "ry": 0 }}
      ],
      "overlay_type": "title",
      "title_text": "Fakta Unik\\nBorobudur!",
      "card_main": "",
      "card_sub": "",
      "card_meaning": "",
      "accent_color": "#3f8cff",
      "speaker": "girl",
      "speech": "Kalimat narasi pembuka yang menarik perhatian (maks 15 kata)",
      "voice": "{v_id}"
    }}
  ]
}}

Aturan penting untuk setiap adegan (buat 4 sampai 8 adegan):
1. "bg_prompt": WAJIB diisi deskripsi bahasa Inggris untuk background 3D pastel clay-style yang sesuai 100% dengan lokasi cerita adegan tersebut (contoh: pasar tradisional Indonesia, rumah sakit, stasiun kereta, gunung meletus, dasar laut terumbu karang, luar angkasa, kantor modern, dll). Selalu akhiri dengan: "cute 3D pastel clay style, soft lighting, vertical 9:16, empty foreground floor, no characters, no people, no text".
2. "set": fallback set 3D jika gambar gagal ("volcano"|"forest"|"ocean"|"space"|"snow"|"desert"|"town"|"park"|"room"|"track"|"stage"|"studio").
3. "fx": "none" | "sparkles" | "confetti" | "fire" | "smoke" | "lava" | "rain" | "snow" | "bubbles"
4. "camera": "wide" | "medium" | "closeup" | "pan_left" | "pan_right" | "zoom_in"
5. "actors": 1 atau 2 karakter ("girl" dan/atau "boy").
   - "action": "idle" | "walk" | "jump" | "wave" | "point" | "think" | "bow" | "cheer" | "talk" | "float"
   - "x": -1.8 sampai 1.8 (1 karakter = 0; 2 karakter = -1.0 dan 1.0)
   - "ry": 0 (depan), 0.7 (serong kanan), -0.7 (serong kiri)
6. "overlay_type": "title" | "card" | "bubble" | "none"
7. "voice": Narator/Indo: "{v_id}", Target A: "{v_a}", Target B: "{v_b}".

Mode bahasa: {lang_mode}."""

    payload = json.dumps({
        "contents": [{"parts": [{"text": system_prompt + "\n\nMATERI INPUT:\n" + content}]}],
        "generationConfig": {"temperature": 0.75, "responseMimeType": "application/json"}
    }).encode("utf-8")

    models = ["gemini-flash-latest", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-3-flash-preview", "gemini-2.0-flash"]
    hosts = [
        "https://generativelanguage.googleapis.com/v1beta/models",
        "https://aiplatform.googleapis.com/v1/publishers/google/models",
    ]
    data = None
    last_err = None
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
                print(f"Used {host}/{model}")
                break
            except urllib.error.HTTPError as e:
                body = e.read().decode("utf-8", errors="ignore")
                last_err = f"{url} -> HTTP {e.code}: {body[:300]}"
                print("Skip:", last_err)
                if e.code in (401, 403):
                    break
        if data is not None:
            break
    if data is None:
        raise RuntimeError(f"Semua endpoint Gemini gagal. Error terakhir: {last_err}")

    raw_json = data["candidates"][0]["content"]["parts"][0]["text"].strip()
    raw_json = re.sub(r"^```json\s*|\s*```$", "", raw_json, flags=re.M)
    sb = json.loads(raw_json)

    # Generate unlimited custom 3D-styled background images per scene
    for idx, sc in enumerate(sb.get("scenes", [])):
        bp = (sc.get("bg_prompt") or "").strip()
        if bp:
            out_file = f"bg_s{idx}.jpg"
            ok = gen_bg_gemini(bp, api_key, out_file)
            if not ok:
                ok = gen_bg_pollinations(bp, out_file)
            sc["bg_image"] = out_file if ok else ""
            print(f"Scene {idx} bg_image:", sc["bg_image"] or f"fallback:{sc.get('set')}")

    with open("storyboard.json", "w", encoding="utf-8") as f:
        json.dump(sb, f, ensure_ascii=False, indent=2)
    print("Generated unlimited-location storyboard.json:", sb.get("title"), "scenes:", len(sb.get("scenes", [])))

if __name__ == "__main__":
    main()
