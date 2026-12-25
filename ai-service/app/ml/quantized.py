"""Private llama.cpp worker. Calls are serialized by qwen.generation_lock."""
import atexit
import json
import logging
import os
from pathlib import Path
import secrets
import socket
import subprocess
import time
from urllib.request import build_opener, ProxyHandler, Request

ROOT = Path(__file__).resolve().parents[3] / ".qwen-local"
_http = build_opener(ProxyHandler({}))
_process = None
_url = _key = ""


def close():
    global _process
    if _process is not None:
        if _process.poll() is None:
            _process.terminate()
        _process.wait()
        _process = None


atexit.register(close)


def request(path, body=None, timeout=5):
    data = json.dumps(body).encode() if body is not None else None
    req = Request(_url + path, data, headers={
        "Content-Type": "application/json", "Authorization": "Bearer " + _key,
    })
    with _http.open(req, timeout=timeout) as response:
        return json.load(response)


def start():
    global _process, _url, _key
    if _process is not None and _process.poll() is None:
        return
    exe = ROOT / "runtime" / ("llama-server.exe" if os.name == "nt" else "llama-server")
    model = ROOT / "model.gguf"
    if not exe.is_file() or not model.is_file():
        raise FileNotFoundError("Missing llama-server or model.gguf in .qwen-local")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    _url = f"http://127.0.0.1:{port}"
    _key = secrets.token_urlsafe(32)
    _process = subprocess.Popen(
        [str(exe), "-m", str(model), "-t", "4", "-c", "4352", "-np", "1",
         "--host", "127.0.0.1", "--port", str(port), "--no-webui", "--api-key", _key],
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        if _process.poll() is not None:
            raise RuntimeError(f"llama-server exited with code {_process.returncode}")
        try:
            if request("/health", timeout=1).get("status") == "ok":
                logging.info("Consultation model ready: Qwen Q4_K_M")
                return
        except OSError:
            pass
        time.sleep(.15)
    raise TimeoutError("llama-server startup timed out")


def replies(chat):
    start()
    turns = chat.copy()
    while True:
        prompt = "".join(f"<|im_start|>{t['role']}\n{t['content']}<|im_end|>\n"
                         for t in turns) + "<|im_start|>assistant\n"
        tokens = request("/tokenize", {"content": prompt, "parse_special": True})["tokens"]
        if len(tokens) <= 4096:
            break
        if len(turns) <= 2:
            raise OverflowError("Message exceeds the consultation budget")
        del turns[1:3]

    for temperature in (0, .65):
        result = request("/completion", {
            "prompt": prompt, "temperature": temperature, "repeat_penalty": 1.1,
            "repeat_last_n": 4352, "n_predict": 100, "stop": ["?", "？", "؟"],
            "cache_prompt": False,
        }, timeout=55)
        yield result["content"] + (result.get("stopping_word") or "")
