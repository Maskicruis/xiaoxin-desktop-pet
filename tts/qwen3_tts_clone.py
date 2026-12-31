"""Local Qwen3-TTS voice-clone bridge for AnimeDesktopPet.

The Electron app writes a JSON request and invokes this script. Keep the
interface small so the desktop pet can swap to another local TTS model later.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def language_name(value: str) -> str:
    raw = (value or "zh-CN").strip().lower()
    if raw in {"zh", "zh-cn", "chinese", "中文"}:
        return "Chinese"
    if raw in {"en", "en-us", "english"}:
        return "English"
    return value or "Chinese"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--request", required=True, help="Path to request JSON")
    args = parser.parse_args()

    request_path = Path(args.request)
    data = json.loads(request_path.read_text(encoding="utf-8-sig"))

    text = str(data.get("text") or "").strip()
    output_path = Path(data["outputPath"]).expanduser().resolve()
    model_name = str(data.get("model") or "Qwen/Qwen3-TTS-12Hz-0.6B-Base")
    ref_audio = str(data.get("referenceAudioPath") or "").strip()
    ref_text = str(data.get("referenceText") or "").strip()
    lang = language_name(str(data.get("language") or "zh-CN"))

    if not text:
        raise ValueError("TTS text is empty")
    if not ref_audio:
        raise ValueError("Reference audio path is empty")

    try:
        import soundfile as sf
        import torch
        from qwen_tts import Qwen3TTSModel
    except Exception as exc:  # pragma: no cover - depends on user environment
        raise RuntimeError(
            "Missing Qwen3-TTS dependencies. Install them in Python first, for example: "
            "pip install qwen-tts soundfile torch"
        ) from exc

    device = str(data.get("device") or "auto").strip().lower()
    if device == "auto":
        device = "cuda:0" if torch.cuda.is_available() else "cpu"

    model_kwargs = {"device_map": device}
    if torch.cuda.is_available() and device != "cpu":
        model_kwargs["dtype"] = torch.bfloat16

    model = Qwen3TTSModel.from_pretrained(model_name, **model_kwargs)

    if ref_text:
        wavs, sampling_rate = model.generate_voice_clone(
            text=text,
            language=lang,
            ref_audio=ref_audio,
            ref_text=ref_text,
        )
    else:
        prompt = model.create_voice_clone_prompt(
            ref_audio=ref_audio,
            ref_text="",
            x_vector_only_mode=True,
        )
        wavs, sampling_rate = model.generate_voice_clone(
            text=text,
            language=lang,
            voice_clone_prompt=prompt,
        )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(output_path), wavs[0], sampling_rate)
    print(json.dumps({"ok": True, "outputPath": str(output_path)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
