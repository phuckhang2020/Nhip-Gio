"""Sinh bộ file giọng HoaiMy (Microsoft Edge TTS) cho Nhịp Giờ.

Chạy: pip install edge-tts && python scripts/gen_voice.py
Kết quả nằm trong audio/voice/ và audio/voice/manifest.json.
"""
import asyncio
import json
import os

import edge_tts

VOICE = "vi-VN-HoaiMyNeural"
RATE = "-6%"
OUT = os.path.join(os.path.dirname(__file__), "..", "audio", "voice")

UNITS = {"gio": ("giờ", 24), "phut": ("phút", 59), "giay": ("giây", 59)}


def phrases():
    items = {
        "het-gio": "Hết giờ. Bạn đã hoàn thành.",
        "xin-chao": "Xin chào, đây là giọng nhắc giờ của bạn.",
    }
    for key, (word, top) in UNITS.items():
        for n in range(1, top + 1):
            items[f"con-{n}-{key}-nua"] = f"Còn {n} {word} nữa."  # câu trọn vẹn
            items[f"con-{n}-{key}"] = f"Còn {n} {word},"  # vế đầu khi ghép
            items[f"{n}-{key}-nua"] = f"{n} {word} nữa."  # vế cuối khi ghép
    return items


async def make(key, text, sem):
    path = os.path.join(OUT, f"{key}.mp3")
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return
    async with sem:
        for attempt in range(8):
            try:
                await edge_tts.Communicate(text, VOICE, rate=RATE).save(path)
                return
            except Exception as error:  # noqa: BLE001
                if attempt == 7:
                    raise
                print("retry", key, error)
                await asyncio.sleep(3 * (attempt + 1))


async def main():
    os.makedirs(OUT, exist_ok=True)
    items = phrases()
    sem = asyncio.Semaphore(2)
    await asyncio.gather(*(make(k, t, sem) for k, t in items.items()))
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump({"voice": VOICE, "clips": sorted(items)}, f, ensure_ascii=False)
    print(len(items), "clips")


asyncio.run(main())
