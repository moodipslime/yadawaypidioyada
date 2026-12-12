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

    system_prompt = f"""Kamu adalah sutradara film animasi kartun 3D pastel vertikal (9:16 TikTok/Reels/Shorts).
Gaya visual 3D pastel clay & desain karakter chibi-kartun sudah paten, TAPI KARAKTER (umur, gender, baju, jas, jubah, kacamata, jenggot, topi), LOKASI, PROPERTI, KAMERA, DAN KOREOGRAFI GERAKAN 100% BEBAS & FLEKSIBEL mengikuti topik apa pun (politik, agama, budaya, sosial, pendidikan, percintaan, berita, dll)!

Buatlah JSON storyboard dengan struktur PERSIS seperti ini (hanya JSON valid, tanpa markdown):
{{
  "title": "Judul singkat video (maks 60 karakter)",
  "badge": "Label kategori atas (maks 24 karakter)",
  "characters": {{
    "tokoh1": {{
      "gender": "male",
      "age": "adult",
      "outfit": "formal_suit",
      "shirt": "#1e293b",
      "pants": "#0f172a",
      "tie": "#dc2626",
      "skin": "#f3c9a6",
      "hair": "#3a2a26",
      "glasses": true,
      "beard": false,
      "hat": "none"
    }},
    "tokoh2": {{
      "gender": "female",
      "age": "adult",
      "outfit": "casual",
      "shirt": "#f472b6",
      "pants": "#334155",
      "skin": "#ffd9bd",
      "hair": "#5a3a2e",
      "glasses": false,
      "beard": false,
      "hat": "hijab"
    }}
  }},
  "scenes": [
    {{
      "set": "town",
      "bg_prompt": "Cute 3D pastel clay-style Indonesian parliament building or city hall hall with soft lighting, vertical 9:16, empty foreground floor, no characters, no people, no text",
      "prop": "podium_mic",
      "prop_x": 0,
      "prop_z": 0.45,
      "fx": "none",
      "bg_color": "",
      "camera": "medium",
      "cam_from": [-1.2, 1.8, 9.2],
      "cam_to": [0.8, 1.6, 7.4],
      "actors": [
        {{
          "who": "tokoh1",
          "x": 0,
          "ry": 0.1,
          "beats": [
            {{ "t": 0.0, "action": "walk_in", "expression": "curious" }},
            {{ "t": 0.35, "action": "speech_podium", "expression": "excited" }}
          ]
        }}
      ],
      "overlay_type": "title",
      "title_text": "Berita Politik\\nHari Ini!",
      "card_main": "",
      "card_sub": "",
      "card_meaning": "",
      "accent_color": "#3f8cff",
      "speaker": "tokoh1",
      "speech": "Kalimat narasi yang sesuai topik...",
      "voice": "{v_id}"
    }}
  ]
}}

Panduan Fleksibel (JANGAN monoton atau kaku):
1. "characters": bebas buat 1–3 karakter sesuai cerita!
   - "age": "kid" | "teen" | "adult" | "elder"
   - "outfit": "casual" | "formal_suit" (jas+dasi, cocok politik/bisnis/berita) | "robe" (jubah/gamis, cocok agama/budaya)
   - "hat": "none" | "kopiah" | "hijab" | "cap" | "astronaut" | "crown"
   - "hair_style": "short" | "long" | "bald"
2. "prop": "podium_mic" (pidato/politik/edukasi), "park_bench" (percintaan/sosial/santai), "dining_table" (makan/keluarga), "bed" (tidur), "prayer_mat" (sholat/doa), "study_desk" (pendidikan/kerja), "campfire" (alam/malam), "rocket" (antariksa/tekno), "gift_box" (hadiah/kejutan), "none".
3. "fx": "none" | "sparkles" | "confetti" | "hearts" (untuk percintaan!) | "fire" | "smoke" | "lava" | "rain" | "snow" | "bubbles".
4. "actors[].beats": buat 2–3 perubahan gerakan & ekspresi di DALAM satu adegan agar terasa hidup seperti film kartun!
   - "action": "walk_in" | "walk" | "run" | "jump" | "wave" | "point" | "think" | "pray" | "eat" | "sleep" | "read" | "speech_podium" | "debate" | "argue" | "heart_hands" | "sad_sit" | "dance" | "clap" | "laugh" | "shock" | "whisper" | "salute" | "hug" | "high_five" | "bow" | "cheer" | "float" | "talk" | "idle"
   - "expression": "happy" | "excited" | "surprised" | "sleepy" | "curious" | "sad" | "angry"
5. "cam_from" & "cam_to": `[x, y, z]` gerak kamera halus di setiap adegan (contoh `[-1.5, 1.8, 9.5]` ke `[0.5, 1.6, 7.2]`).
6. "overlay_type": "title" | "card" | "bubble" | "none". Teks card_main maks 22 char, card_sub maks 26 char, card_meaning maks 26 char.
7. "voice": Narator/Indo: "{v_id}", Target A: "{v_a}", Target B: "{v_b}". Mode bahasa: {lang_mode}."""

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
