import json, subprocess, wave, os, re, base64, urllib.request, urllib.error
import numpy as np

D = os.path.dirname(os.path.abspath(__file__))
A = os.path.join(D, "audio")
os.makedirs(A, exist_ok=True)
FPS = 30
SR = 44100

sb = json.load(open(os.path.join(D, "storyboard.json"), encoding="utf-8"))
def _load_keys():
    raw = os.environ.get("GEMINI_API_KEY", "") + "\n" + os.environ.get("GEMINI_API_KEYS", "")
    keys, seen = [], set()
    for part in re.split(r"[,;\s]+", raw.strip()):
        k = part.strip()
        if k and k not in seen:
            seen.add(k)
            keys.append(k)
    return keys

GEMINI_KEYS = _load_keys()
_active_key_idx = 0

def gemini_tts(name, text, speaker_gender="female", style_hint="ceria, hangat, ekspresif, dan natural seperti manusia asli"):
    global _active_key_idx
    if not GEMINI_KEYS:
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

    n_keys = len(GEMINI_KEYS)
    for offset in range(n_keys):
        k_idx = (_active_key_idx + offset) % n_keys
        api_key = GEMINI_KEYS[k_idx]
        for model in ("gemini-2.5-flash-preview-tts", "gemini-3.1-flash-tts-preview"):
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            req = urllib.request.Request(
                url, data=payload,
                headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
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
                        _active_key_idx = k_idx
                        print(f"Gemini TTS (key#{k_idx+1}/{model}/{voice_name}): {name}")
                        return wav
            except urllib.error.HTTPError as e:
                print(f"Gemini TTS fallback (key#{k_idx+1}/{model}): HTTP {e.code}")
                if e.code in (401, 403, 429):
                    break  # Rotate to next key immediately on auth/quota error
                continue
            except Exception as e:
                print(f"Gemini TTS fallback (key#{k_idx+1}/{model}): {e}")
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

VOICE_SAMPLE = os.environ.get("VOICE_SAMPLE", "").strip()
_vc_model = None
_vc_failed = False
_user_f0 = None

def _estimate_f0_hz(wav_path):
    try:
        with wave.open(wav_path) as w:
            sr = w.getframerate()
            n = w.getnframes()
            ch = w.getnchannels()
            d = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768.0
            if ch > 1:
                d = d.reshape(-1, ch).mean(1)
        win = int(0.04 * sr)
        hop = int(0.02 * sr)
        min_lag = max(1, int(sr / 320.0))
        max_lag = min(win - 1, int(sr / 65.0))
        f0s = []
        for i in range(0, len(d) - win, hop):
            seg = d[i:i + win]
            if np.sqrt(np.mean(seg ** 2)) < 0.02:
                continue
            seg = seg - np.mean(seg)
            ac = np.correlate(seg, seg, mode="full")[win - 1:]
            if ac[0] <= 0:
                continue
            ac_slice = ac[min_lag:max_lag]
            if len(ac_slice) == 0:
                continue
            lag = int(np.argmax(ac_slice)) + min_lag
            if ac[lag] / ac[0] > 0.35:
                f0s.append(sr / lag)
        return float(np.median(f0s)) if len(f0s) >= 5 else None
    except Exception:
        return None

def _get_vc_model():
    global _vc_model, _vc_failed, _user_f0
    if _vc_failed or not VOICE_SAMPLE or not os.path.exists(VOICE_SAMPLE):
        return None
    if _vc_model is not None:
        return _vc_model
    try:
        os.environ.setdefault("COQUI_TOS_AGREED", "1")
        from TTS.api import TTS
        _user_f0 = _estimate_f0_hz(VOICE_SAMPLE)
        print(f"Estimated user voice F0: {_user_f0:.1f} Hz" if _user_f0 else "User F0: unknown")
        _vc_model = TTS(model_name="voice_conversion_models/multilingual/vctk/freevc24", progress_bar=False, gpu=False)
        return _vc_model
    except Exception as e:
        print(f"Voice clone model unavailable, using base TTS: {e}")
        _vc_failed = True
        return None

def apply_voice_clone(name, src_wav):
    vc = _get_vc_model()
    if not vc:
        return src_wav
    try:
        vc_input = src_wav
        if _user_f0:
            src_f0 = _estimate_f0_hz(src_wav)
            if src_f0 and 65.0 <= src_f0 <= 320.0:
                ratio = max(0.68, min(1.45, _user_f0 / src_f0))
                if abs(ratio - 1.0) > 0.04:
                    pitched = os.path.join(A, f"{name}.pitched.wav")
                    new_sr = int(SR * ratio)
                    tempo = 1.0 / ratio
                    subprocess.run([
                        "ffmpeg", "-y", "-loglevel", "error", "-i", src_wav,
                        "-af", f"asetrate={new_sr},aresample={SR},atempo={tempo:.4f}", pitched
                    ], check=True)
                    vc_input = pitched
                    print(f"Pitch-matched {name}: {src_f0:.1f}Hz -> {_user_f0:.1f}Hz (ratio {ratio:.2f})")
        raw_vc = os.path.join(A, f"{name}.vc.wav")
        out_wav = os.path.join(A, f"{name}.cloned.wav")
        vc.voice_conversion_to_file(source_wav=vc_input, target_wav=VOICE_SAMPLE, file_path=raw_vc)
        subprocess.run([
            "ffmpeg", "-y", "-loglevel", "error", "-i", raw_vc, "-ar", str(SR),
            "-af", "highpass=f=80,acompressor=threshold=-18dB:ratio=2.2", out_wav
        ], check=True)
        print(f"Voice cloned ({VOICE_SAMPLE}): {name}")
        return out_wav
    except Exception as e:
        print(f"Voice clone failed for {name}, keeping base TTS: {e}")
        return src_wav

def tts(name, voice, text, gender="female", style="ceria, hangat, ekspresif, dan natural seperti manusia asli"):
    if VOICE_SAMPLE and os.path.exists(VOICE_SAMPLE):
        _get_vc_model()
        if _user_f0:
            gender = "male" if _user_f0 < 165.0 else "female"
            voice = "id-ID-ArdiNeural" if gender == "male" else "id-ID-GadisNeural"
    wav = gemini_tts(name, text, gender, style)
    if not wav:
        wav = edge_tts_fallback(name, voice, text)
    return apply_voice_clone(name, wav)

def read_wav(p):
    with wave.open(p) as w:
        n = w.getnframes(); ch = w.getnchannels()
        d = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768
        if ch > 1: d = d.reshape(-1, ch).mean(1)
    return d

cast_defs = sb.get("characters", {})
default_char_id = next(iter(cast_defs.keys()), "narrator")
default_gender = cast_defs.get(default_char_id, {}).get("gender", "male")
t = 0.0
scenes_tl = []
chunks = []

for idx, sc in enumerate(sb.get("scenes", [])):
    lid = f"s{idx}"
    voice = sc.get("voice") or ("id-ID-ArdiNeural" if default_gender == "male" else "id-ID-GadisNeural")
    speech = (sc.get("speech") or "...").strip()
    sp = sc.get("speaker") or default_char_id
    sp_def = cast_defs.get(sp) or cast_defs.get(default_char_id) or {}
    if len(cast_defs) == 1:
        gender = default_gender
    else:
        gender = sc.get("voice_gender") or sp_def.get("gender") or default_gender
    if gender == "male" and "Gadis" in voice:
        voice = "id-ID-ArdiNeural"
    elif gender == "female" and "Ardi" in voice:
        voice = "id-ID-GadisNeural"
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
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * 24) * 0.32).astype(np.float32)

def whoosh():
    L = int(0.26 * SR); x = np.arange(L) / SR
    rng_w = np.random.default_rng(123)
    noise = rng_w.normal(0, 1, L).astype(np.float32)
    env_w = np.sin(np.pi * x / 0.26) ** 1.5
    # Smooth low-pass sweep feel using moving average + soft sub
    k = np.ones(18, dtype=np.float32) / 18.0
    filtered = np.convolve(noise, k, mode="same")
    sub = np.sin(2 * np.pi * np.cumsum(140 * np.exp(-x * 6) + 55) / SR) * 0.35
    return ((filtered * 0.28 + sub * 0.18) * env_w).astype(np.float32)

def sparkle_ding():
    L = int(0.45 * SR); x = np.arange(L) / SR
    sig = (np.sin(2 * np.pi * 1046.5 * x) * 0.4 + np.sin(2 * np.pi * 1567.98 * x) * 0.3 + np.sin(2 * np.pi * 2093.0 * x) * 0.2)
    return (sig * np.exp(-x * 9) * (1 - np.exp(-x * 200)) * 0.25).astype(np.float32)

def add_sfx(buf, clip, t_sec):
    s = int(t_sec * SR)
    if s < 0 or s >= len(buf): return
    e = min(len(buf), s + len(clip))
    buf[s:e] += clip[:e - s]

sfx = np.zeros(n, dtype=np.float32)
rng_env = np.random.default_rng(77)
for i, sc in enumerate(sb.get("scenes", [])):
    s0 = int(scenes_tl[i]["start"] * SR)
    s1 = min(n, int(scenes_tl[i]["end"] * SR))
    L = s1 - s0
    if L <= 0:
        continue
    wth = sc.get("weather", "none")
    fxn = sc.get("fx", "none")
    prp = sc.get("prop", "none")
    if wth in ("rainy", "hujan"):
        rain = rng_env.normal(0, 1, L).astype(np.float32)
        rain = np.convolve(rain, np.ones(14, dtype=np.float32) / 14.0, mode="same")
        sfx[s0:s1] += rain * 0.045
    if fxn in ("fire", "lava"):
        x_f = np.arange(L) / SR
        rumble = (np.sin(2 * np.pi * 62 * x_f) + 0.6 * np.sin(2 * np.pi * 93 * x_f)).astype(np.float32)
        crackle = (rng_env.random(L) > 0.997).astype(np.float32) * 0.25
        sfx[s0:s1] += (rumble * 0.04 + crackle)
    if prp in ("motorcycle", "car"):
        x_e = np.arange(L) / SR
        eng = (np.sin(2 * np.pi * 78 * x_e) + 0.5 * np.sin(2 * np.pi * 156 * x_e)).astype(np.float32)
        sfx[s0:s1] += eng * 0.025

bgm = np.zeros(n, dtype=np.float32)
mood = (sb.get("mood") or "upbeat").lower()
mood_presets = {
    "tense": ([[220.0, 261.63, 329.63, 392.0], [174.61, 220.0, 261.63, 329.63], [146.83, 174.61, 220.0, 261.63], [164.81, 207.65, 246.94, 329.63]], 0.28, 6.5, 0.085),
    "comedy": ([[261.63, 329.63, 392.0, 523.25], [293.66, 369.99, 440.0, 587.33], [196.0, 246.94, 293.66, 392.0], [261.63, 329.63, 392.0, 523.25]], 0.20, 10.5, 0.095),
    "warm": ([[174.61, 220.0, 261.63, 329.63], [196.0, 246.94, 293.66, 392.0], [164.81, 196.0, 246.94, 293.66], [220.0, 261.63, 329.63, 392.0]], 0.34, 4.2, 0.08),
    "lofi": ([[220.0, 261.63, 329.63, 392.0], [196.0, 246.94, 293.66, 349.23], [174.61, 220.0, 261.63, 329.63], [164.81, 196.0, 246.94, 329.63]], 0.30, 5.5, 0.08),
    "upbeat": ([[261.63, 329.63, 392.0, 493.88], [220.0, 261.63, 329.63, 392.0], [174.61, 220.0, 261.63, 329.63], [196.0, 246.94, 293.66, 392.0]], 0.24, 7.0, 0.088),
}
chords, step, decay, amp = mood_presets.get(mood, mood_presets["upbeat"])
has_piano = any(
    sc.get("prop") == "piano" or any(a.get("action") == "play_piano" or any(b.get("action") == "play_piano" for b in a.get("beats", [])) for a in sc.get("actors", []))
    for sc in sb.get("scenes", [])
)
if has_piano:
    step, decay, amp = 0.20, 4.5, 0.12
for i in range(int(total / step)):
    ch = chords[(i // 16) % 4]
    f = ch[[0, 1, 2, 3, 2, 1][i % 6]] * (2 if i % 8 == 7 else 1)
    s = int(i * step * SR); L = min(int((0.75 if has_piano else 0.55) * SR), n - s)
    if L <= 0: continue
    x = np.arange(L) / SR
    note = (np.sin(2 * np.pi * f * x) + 0.35 * np.sin(4 * np.pi * f * x) + 0.12 * np.sin(6 * np.pi * f * x)) * np.exp(-x * decay) * (1 - np.exp(-x * 180))
    bgm[s:s + L] += note.astype(np.float32) * amp
    # Warm bass root on every 4th beat (adopted from claude-animated-shorts music bed)
    if i % 4 == 0:
        Lb = min(int(0.95 * SR), n - s)
        xb = np.arange(Lb) / SR
        bass_f = ch[0] * 0.5
        bass = np.sin(2 * np.pi * bass_f * xb) * np.exp(-xb * 3.2) * (1 - np.exp(-xb * 80))
        bgm[s:s + Lb] += bass.astype(np.float32) * 0.09

# Automatic BGM ducking under voiceover (adopted from claude-animated-shorts mix.py)
duck_target = np.ones(n, dtype=np.float32)
pre_s, post_s = int(0.08 * SR), int(0.14 * SR)
for d, st in chunks:
    s0 = max(0, int(st * SR) - pre_s)
    e0 = min(n, int(st * SR) + len(d) + post_s)
    duck_target[s0:e0] = 0.45  # ~ -7 dB while narrator speaks, blooms back up in gaps

# Smooth gain envelope (exponential attack/release)
win = max(1, int(0.09 * SR))
kernel = np.ones(win, dtype=np.float32) / win
duck_env = np.convolve(duck_target, kernel, mode="same")
bgm *= duck_env

fade = min(int(1.2 * SR), n)
if fade > 0:
    bgm[-fade:] *= np.linspace(1, 0, fade)

mix = voice_track + sfx * 0.95 + bgm
# Soft-knee limiter + -1.2 dBTP ceiling
peak = max(1e-6, float(np.abs(mix).max()))
if peak > 0.87:
    mix = np.tanh(mix / (peak * 0.95)) * 0.87
raw_mix = os.path.join(D, "mix_raw.wav")
final_mix = os.path.join(D, "mix.wav")
with wave.open(raw_mix, "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix * 32767).astype(np.int16).tobytes())
try:
    subprocess.run([
        "ffmpeg", "-y", "-loglevel", "error", "-i", raw_mix,
        "-af", "loudnorm=I=-15:TP=-1.2:LRA=4", final_mix
    ], check=True)
    os.remove(raw_mix)
except Exception:
    os.replace(raw_mix, final_mix)
print("ok")
