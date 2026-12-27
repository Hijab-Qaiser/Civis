"""Encodes the frames from readme-media.capture.ts as GIFs in docs/screenshots.

Needs ffmpeg: on PATH, or through `pip install imageio-ffmpeg`.
"""
import shutil
import subprocess
from pathlib import Path

WEB = Path(__file__).resolve().parents[1]
FRAMES = WEB / "node_modules" / ".cache" / "media-frames"
OUT = WEB.parents[1] / "docs" / "screenshots"
FPS = 12
# name: (width, frames per second, colours). The whole picture moves in the hero, so it is the
# only one that needs fewer frames and colours to stay a reasonable download.
SETTINGS = {"hero": (800, 8, 64), "build": (880, 12, 160), "workshop": (880, 12, 160), "overlays": (880, 12, 160)}

ffmpeg = shutil.which("ffmpeg")
if not ffmpeg:
    import imageio_ffmpeg

    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()

for name, (width, fps, colours) in SETTINGS.items():
    target = OUT / f"{name}.gif"
    graph = (
        f"fps={fps},scale={width}:-1:flags=lanczos,split[a][b];"
        f"[a]palettegen=max_colors={colours}:stats_mode=full[p];"
        "[b][p]paletteuse=dither=none:diff_mode=rectangle"
    )
    subprocess.run(
        [ffmpeg, "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(FRAMES / name / "%04d.png"),
         "-filter_complex", graph, "-loop", "0", str(target)],
        check=True,
    )
    print(f"{target.name}: {target.stat().st_size / 1e6:.1f} MB, {len(list((FRAMES / name).glob('*.png')))} frames")
