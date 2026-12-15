"""Generate offline Turkish prompts using ema-lightning==1.1.2 and FFmpeg."""
import json
import sys
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from ema_lightning import EMA


def main():
    scripts = Path(__file__).resolve().parent
    phrases = json.loads((scripts / "ema-phrases.json").read_text(encoding="utf-8"))
    output = scripts.parent / "assets" / "navigation" / "ema"
    output.mkdir(parents=True, exist_ok=True)
    model = EMA()
    with TemporaryDirectory(dir=output.parent) as temporary:
        wav = Path(temporary) / "voice.wav"
        for key, phrase in phrases.items():
            if "--missing" in sys.argv and (output / (key + ".mp3")).exists():
                continue
            model.say(phrase, seed=42, path=str(wav))
            mp3 = Path(temporary) / (key + ".mp3")
            subprocess.run([
                "ffmpeg", "-v", "error", "-y", "-i", str(wav), "-af",
                "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.018,"
                "areverse,silenceremove=start_periods=1:start_threshold=-52dB:start_silence=0.055,"
                "areverse,alimiter=limit=0.93:level=false",
                "-ar", "24000", "-ac", "1", "-b:a", "80k", str(mp3),
            ], check=True)
            if mp3.stat().st_size < 1800:
                raise ValueError(f"Empty speech for {key}")
            mp3.replace(output / mp3.name)
    print(f"{len(phrases)} EMA Lightning clips generated")


if __name__ == "__main__":
    main()
