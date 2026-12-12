import json, subprocess, wave, os, base64, urllib.request, urllib.error
import numpy as np

D = os.path.dirname(os.path.abspath(__file__))
A = os.path.join(D, "audio")
os.makedirs(A, exist_ok=True)
FPS = 30
SR = 44100

sb = json.load(open(os.path.join(D, "storyboard.json"), encoding="utf-8"))
GEMINI_KEY = os.environ.get("GEMINI_API_KEY", "").strip()

def gemini_tts(name, text, speaker_gender="female", style_hint="ceria, hangat, ekspresif, dan natural seperti manusia asli"):
    if not GEMINI_KEY:
        return None
    voice_name = "Leda" if speaker_gender == "female" else "Puck"
    prompt = f"Bacakan kalimat berikut dengan gaya {style_hint} (jangan seperti robot): {text}"
    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": voice_name}
                }
            }
        }
    }).encode("utf-8")

    for model in ("gemini-2.5-flash-preview-tts", "gemini-3.1-flash-tts-preview"):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        req = urllib.request.Request(
            url, data=payload,
            headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY},
            method="POST"
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            for part in data["candidates"][0]["content"]["parts"]:
                if "inlineData" in part:
                    pcm_bytes = base64.b64decode(part["inlineData"]["data"])
                    raw_pcm = os.path.join(A, f"{name}.pcm")
                    wav = os.path.join(A, f"{name}.wav")
                    with open(raw_pcm, "wb") as f:
                        f.write(pcm_bytes)
                    subprocess.run([
                        "ffmpeg", "-y", "-loglevel", "error",
                        "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", raw_pcm,
                        "-ar", str(SR), "-af", "highpass=f=80,acompressor=threshold=-18dB:ratio=2.2", wav
                    ], check=True)
                    print(f"Gemini TTS ({model}/{voice_name}): {name}")
                    return wav
        except Exception as e:
            print(f"Gemini TTS fallback ({model}): {e}")
            continue
    return None

def edge_tts_fallback(name, voice, text):
    raw = os.path.join(A, f"{name}.raw.mp3")
    wav = os.path.join(A, f"{name}.wav")
    subprocess.run([
        "edge-tts", "--voice", voice, "--rate=+8%", "--text", text, "--write-media", raw
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-ar", str(SR),
        "-af", "highpass=f=100,acompressor=threshold=-18dB:ratio=2.5", wav
    ], check=True)
    return wav

def tts(name, voice, text, gender="female", style="ceria, hangat, ekspresif, dan natural seperti manusia asli"):
    wav = gemini_tts(name, text, gender, style)
    if wav:
        return wav
    return edge_tts_fallback(name, voice, text)

def read_wav(p):
    with wave.open(p) as w:
        n = w.getnframes(); ch = w.getnchannels()
        d = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768
        if ch > 1: d = d.reshape(-1, ch).mean(1)
    return d

cast_defs = sb.get("characters", {})
t = 0.0
scenes_tl = []
chunks = []

for idx, sc in enumerate(sb.get("scenes", [])):
    lid = f"s{idx}"
    voice = sc.get("voice") or "id-ID-GadisNeural"
    speech = (sc.get("speech") or "...").strip()
    sp = sc.get("speaker", "girl")
    gender = cast_defs.get(sp, {}).get("gender", "male" if "Ardi" in voice or "Guy" in voice or "Sardor" in voice or "boy" in sp else "female")
    expr = sc.get("expression", "happy")
    style_map = {
        "excited": "bersemangat, ceria, dan penuh energi",
        "sad": "lembut, sedih, dan penuh empati",
        "angry": "tegas, serius, dan berwibawa",
        "sleepy": "lembut, tenang, dan mengantuk",
        "surprised": "kaget dan antusias",
        "curious": "penasaran dan ramah",
    }
    style = style_map.get(expr, "hangat, ekspresif, santai, dan natural seperti manusia asli")
    wav_path = tts(lid, voice, speech, gender, style)
    d = read_wav(wav_path)
    dur = len(d) / SR

    gap_before = 0.25 if idx == 0 else 0.35
    gap_after = 0.35 if idx < len(sb["scenes"]) - 1 else 0.8
    speech_start = t + gap_before

    nf = int(np.ceil(dur * FPS)) + 1
    env = []
    hop = SR / FPS
    for i in range(nf):
        seg = d[int(i * hop): int((i + 1) * hop)]
        env.append(float(np.sqrt(np.mean(seg ** 2))) if len(seg) else 0.0)
    m = max(env) or 1
    env = [round(min(1.0, (e / m) ** 0.7), 3) for e in env]

    scene_end = speech_start + dur + gap_after
    scenes_tl.append({
        "idx": idx,
        "start": round(t, 3),
        "end": round(scene_end, 3),
        "speech_start": round(speech_start, 3),
        "speech_dur": round(dur, 3),
        "speaker": sp,
        "env": env,
    })
    chunks.append((d, speech_start))
    t = scene_end

total = round(t, 3)
json.dump({"fps": FPS, "total": total, "scenes": scenes_tl}, open(os.path.join(D, "timeline.json"), "w"))
print("total", total, "scenes", len(scenes_tl))

n = int(total * SR) + 1
voice_track = np.zeros(n, dtype=np.float32)
for d, st in chunks:
    s = int(st * SR)
    end_s = min(n, s + len(d))
    voice_track[s:end_s] += d[:end_s - s]

def pop(freq=520):
    L = int(0.16 * SR); x = np.arange(L) / SR
    f = freq * (1 + 1.2 * np.exp(-x * 40))
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * 24) * 0.35).astype(np.float32)

sfx = np.zeros(n, dtype=np.float32)
for i, sc in enumerate(sb.get("scenes", [])):
    if sc.get("overlay_type") in ("card", "bubble") or sc.get("fx") in ("sparkles", "confetti"):
        st = scenes_tl[i]["start"] + 0.1
        p = pop()
        s = int(st * SR)
        if s >= 0 and s + len(p) <= n:
            sfx[s:s + len(p)] += p

bgm = np.zeros(n, dtype=np.float32)
chords = [[261.63, 329.63, 392.00, 493.88], [220.0, 261.63, 329.63, 392.0],
          [174.61, 220.0, 261.63, 329.63], [196.0, 246.94, 293.66, 392.0]]
step = 0.25
for i in range(int(total / step)):
    ch = chords[(i // 16) % 4]
    f = ch[[0, 1, 2, 3, 2, 1][i % 6]] * (2 if i % 8 == 7 else 1)
    s = int(i * step * SR); L = min(int(0.5 * SR), n - s)
    if L <= 0: continue
    x = np.arange(L) / SR
    note = (np.sin(2 * np.pi * f * x) + 0.25 * np.sin(4 * np.pi * f * x)) * np.exp(-x * 7) * (1 - np.exp(-x * 150))
    bgm[s:s + L] += note.astype(np.float32) * 0.06
fade = min(int(1.2 * SR), n)
if fade > 0:
    bgm[-fade:] *= np.linspace(1, 0, fade)

mix = voice_track + sfx + bgm
mix = np.clip(mix / max(1.0, np.abs(mix).max() / 0.95), -1, 1)
with wave.open(os.path.join(D, "mix.wav"), "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix * 32767).astype(np.int16).tobytes())
print("ok")
