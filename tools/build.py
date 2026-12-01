"""Build an Arduino sketch on an ephemeral GitHub Actions runner."""
import base64
import gzip
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

INDEX = "https://espressif.github.io/arduino-esp32/package_esp32_index.json"


def compile_project(project):
    logs = []

    def cli(*args):
        cmd = ["arduino-cli", "--additional-urls", INDEX, *args]
        process = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                 text=True, errors="replace")
        logs.append(process.stdout[-24000:])
        if process.returncode:
            raise ValueError("\n".join(logs)[-24000:])
        return process.stdout

    board = project["board"]
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", board):
        raise ValueError("Invalid board profile")
    fqbn = "esp32:esp32:" + board
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        sketch = root / "Sketch"
        sketch.mkdir()
        files = project["files"]
        if not isinstance(files, dict) or "Sketch.ino" not in files:
            raise ValueError("Missing main sketch")
        for name, code in files.items():
            if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]*\.(ino|h|hpp|c|cpp|S|csv)", name):
                raise ValueError("Invalid sketch filename")
            (sketch / name).write_text(code, encoding="utf-8")
        cores = json.loads(cli("core", "list", "--json")).get("platforms", [])
        if not any(c.get("id") == "esp32:esp32" and c.get("installed_version") == "3.3.12" for c in cores):
            cli("core", "update-index")
            cli("core", "install", "esp32:esp32@3.3.12")
        for lib in project.get("libraries", []):
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 ._+@-]{0,119}", lib):
                raise ValueError("Invalid library name")
            cli("lib", "install", "--", lib)
        output = root / "build"
        cli("compile", "--fqbn", fqbn, "--build-path", str(output), str(sketch))
        segments = []
        for line in (output / "flash_args").read_text().splitlines():
            match = re.fullmatch(r"\s*(0x[0-9a-fA-F]+)\s+([\w.-]+\.bin)\s*", line)
            if match:
                image = (output / match[2]).read_bytes()
                segments.append({"address": int(match[1], 16), "data": base64.b64encode(gzip.compress(image)).decode()})
        if len(segments) < 2 or not any(s["address"] == 0x10000 for s in segments):
            raise ValueError("Unsupported flash layout. Inspect this board's build settings.")
        props = json.loads(cli("board", "details", "-b", fqbn, "--json"))["build_properties"]
        chip = next(s.split("=", 1)[1] for s in props if s.startswith("build.mcu="))
        return {"chip": chip, "segments": segments, "log": logs[-2][-5000:]}


if __name__ == "__main__":
    try:
        event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
        result = compile_project(json.loads(event["inputs"]["project"]))
    except Exception as exc:
        result = {"error": str(exc)[-24000:]}
    Path("result.json").write_text(json.dumps(result))
