"""Persistent local Qwen3-TTS HTTP server for AnimeDesktopPet.

The Electron app starts this process once and sends localhost requests to it.
The model stays loaded, avoiding the large startup cost on every reply.
"""

from __future__ import annotations

import argparse
import json
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any


SERVICE_NAME = "anime-desktop-pet-qwen3-tts"
MODEL = None
MODEL_KEY = None
MODEL_LOCK = threading.Lock()
PROMPT_CACHE: dict[tuple[Any, ...], Any] = {}


def language_name(value: str) -> str:
    raw = (value or "zh-CN").strip().lower()
    if raw in {"zh", "zh-cn", "chinese"}:
        return "Chinese"
    if raw in {"en", "en-us", "english"}:
        return "English"
    return value or "Chinese"


def resolve_device(value: str) -> tuple[str, Any, Any, Any]:
    import soundfile as sf
    import torch
    from qwen_tts import Qwen3TTSModel

    device = (value or "auto").strip().lower()
    if device == "auto":
        device = "cuda:0" if torch.cuda.is_available() else "cpu"
    return device, torch, sf, Qwen3TTSModel


def get_model(model_name: str, device_value: str):
    global MODEL, MODEL_KEY

    device, torch, sf, model_cls = resolve_device(device_value)
    next_key = (model_name, device)

    if MODEL is not None and MODEL_KEY == next_key:
        return MODEL, device, torch, sf

    model_kwargs: dict[str, Any] = {"device_map": device}
    if torch.cuda.is_available() and device != "cpu":
        model_kwargs["dtype"] = torch.bfloat16

    MODEL = model_cls.from_pretrained(model_name, **model_kwargs)
    MODEL_KEY = next_key
    PROMPT_CACHE.clear()
    return MODEL, device, torch, sf


def generate_tts(data: dict[str, Any]) -> dict[str, Any]:
    text = str(data.get("text") or "").strip()
    output_path = Path(data["outputPath"]).expanduser().resolve()
    model_name = str(data.get("model") or "Qwen/Qwen3-TTS-12Hz-0.6B-Base")
    ref_audio = str(data.get("referenceAudioPath") or "").strip()
    ref_text = str(data.get("referenceText") or "").strip()
    lang = language_name(str(data.get("language") or "zh-CN"))
    device = str(data.get("device") or "auto")

    if not text:
        raise ValueError("TTS text is empty")
    if not ref_audio:
        raise ValueError("Reference audio path is empty")
    if not Path(ref_audio).exists():
        raise FileNotFoundError(f"Reference audio not found: {ref_audio}")

    with MODEL_LOCK:
        model, resolved_device, _torch, sf = get_model(model_name, device)

        if ref_text:
            wavs, sampling_rate = model.generate_voice_clone(
                text=text,
                language=lang,
                ref_audio=ref_audio,
                ref_text=ref_text,
            )
        else:
            ref_stat = Path(ref_audio).stat()
            prompt_key = (str(Path(ref_audio).resolve()), ref_stat.st_mtime_ns, ref_stat.st_size, MODEL_KEY)
            prompt = PROMPT_CACHE.get(prompt_key)
            if prompt is None:
                prompt = model.create_voice_clone_prompt(
                    ref_audio=ref_audio,
                    ref_text="",
                    x_vector_only_mode=True,
                )
                PROMPT_CACHE[prompt_key] = prompt

            wavs, sampling_rate = model.generate_voice_clone(
                text=text,
                language=lang,
                voice_clone_prompt=prompt,
            )

        output_path.parent.mkdir(parents=True, exist_ok=True)
        sf.write(str(output_path), wavs[0], sampling_rate)

    return {
        "ok": True,
        "service": SERVICE_NAME,
        "outputPath": str(output_path),
        "samplingRate": sampling_rate,
        "device": resolved_device,
    }


def prewarm_tts(data: dict[str, Any]) -> dict[str, Any]:
    model_name = str(data.get("model") or "Qwen/Qwen3-TTS-12Hz-0.6B-Base")
    ref_audio = str(data.get("referenceAudioPath") or "").strip()
    ref_text = str(data.get("referenceText") or "").strip()
    device = str(data.get("device") or "auto")

    if not ref_audio:
        raise ValueError("Reference audio path is empty")
    if not Path(ref_audio).exists():
        raise FileNotFoundError(f"Reference audio not found: {ref_audio}")

    with MODEL_LOCK:
        model, resolved_device, _torch, _sf = get_model(model_name, device)

        if not ref_text:
            ref_stat = Path(ref_audio).stat()
            prompt_key = (str(Path(ref_audio).resolve()), ref_stat.st_mtime_ns, ref_stat.st_size, MODEL_KEY)
            if prompt_key not in PROMPT_CACHE:
                PROMPT_CACHE[prompt_key] = model.create_voice_clone_prompt(
                    ref_audio=ref_audio,
                    ref_text="",
                    x_vector_only_mode=True,
                )

    return {
        "ok": True,
        "service": SERVICE_NAME,
        "modelLoaded": MODEL is not None,
        "modelKey": list(MODEL_KEY) if MODEL_KEY else None,
        "promptCached": bool(PROMPT_CACHE),
        "device": resolved_device,
    }


class TtsHandler(BaseHTTPRequestHandler):
    server_version = "AnimeDesktopPetQwen3TTS/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        return

    def send_json(self, status: int, payload: dict[str, Any]) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        if self.path.split("?", 1)[0] != "/health":
            self.send_json(404, {"ok": False, "service": SERVICE_NAME, "error": "Not found"})
            return

        self.send_json(
            200,
            {
                "ok": True,
                "service": SERVICE_NAME,
                "modelLoaded": MODEL is not None,
                "modelKey": list(MODEL_KEY) if MODEL_KEY else None,
                "time": time.time(),
            },
        )

    def do_POST(self) -> None:
        route = self.path.split("?", 1)[0]
        if route not in {"/tts", "/prewarm"}:
            self.send_json(404, {"ok": False, "service": SERVICE_NAME, "error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length") or "0")
            body = self.rfile.read(length).decode("utf-8-sig")
            data = json.loads(body or "{}")
            self.send_json(200, prewarm_tts(data) if route == "/prewarm" else generate_tts(data))
        except Exception as exc:  # pragma: no cover - depends on local model runtime
            self.send_json(
                500,
                {
                    "ok": False,
                    "service": SERVICE_NAME,
                    "error": str(exc),
                    "traceback": traceback.format_exc(limit=4),
                },
            )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18765)
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), TtsHandler)
    print(
        json.dumps(
            {
                "ok": True,
                "service": SERVICE_NAME,
                "url": f"http://{args.host}:{args.port}",
            },
            ensure_ascii=False,
        ),
        flush=True,
    )
    server.serve_forever(poll_interval=0.2)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
