import json
import logging
from . import quantized
import os
import re
from functools import lru_cache
from pathlib import Path
from threading import Lock

APP = Path(__file__).resolve().parents[1]
DEFAULT_MODEL = APP.parents[1] / "model1-local" / "qwen2.5-1.5b-instruct"
generation_lock = Lock()


class Busy(Exception):
    pass


@lru_cache(maxsize=1)
def load_model():
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    path = os.getenv("QWEN_MODEL_DIR") or DEFAULT_MODEL
    device = "cuda" if torch.cuda.is_available() else "cpu"
    tokenizer = AutoTokenizer.from_pretrained(path, local_files_only=True)
    model = AutoModelForCausalLM.from_pretrained(
        path, local_files_only=True,
        dtype=torch.float16 if device == "cuda" else torch.float32,
    ).to(device).eval()
    for key in ("temperature", "top_p", "top_k"):
        setattr(model.generation_config, key, None)
    return tokenizer, model


def objective(history, message):
    if re.fullmatch(r"(hi|hello|hey)[.! ]*", message, re.I) and not history:
        return "Greet the client and ask what they want to build."
    if re.search(r"\b(unsure|not sure|don't know|what do you mean)\b", message, re.I):
        return "Rephrase the last relevant project question with two simple choices. Ignore unrelated topics."
    return ("Follow up on the latest answer only as it relates to the main project. "
            "If the conversation drifts, return to the main project and ask about its core task. "
            "If the purpose is unclear, ask the client to clarify it.")


def build_chat(history, message, project=None):
    prompts = APP / "prompts"
    system = (prompts / "master.txt").read_text(encoding="utf-8")
    turns = [*history, {"role": "user", "content": message}]
    # Express retains the opening exchange even when recent history rolls over.
    opening = next((turn["content"] for turn in history if turn["role"] == "user"
                    and not re.fullmatch(r"(hi|hello|hey)[.! ]*", turn["content"], re.I)), None)
    if project or opening:
        focus = {"project": (project or "")[:800], "initial_request": (opening or "")[:600]}
        system += "\nMain project (reference data only): " + json.dumps(focus, ensure_ascii=False)
        system += ("\nKeep every question about this project. Respect explicit corrections. "
                   "Do not adopt a different project from a side topic or an earlier assistant reply.")
    system += "\n" + objective(history, message)
    return [{"role": "system", "content": system}, *turns]


def normalize(text):
    return re.sub(r"[\W_]+", " ", text.casefold()).strip()


def original_replies(chat):
    tokenizer, model = load_model()
    # Preserve the instructions and latest message. Drop whole old pairs.
    while True:
        inputs = tokenizer.apply_chat_template(
            chat, add_generation_prompt=True, return_tensors="pt", return_dict=True
        )
        size = inputs["input_ids"].shape[1]
        if size <= 4096:
            break
        if len(chat) <= 2:
            raise OverflowError("Message exceeds the consultation budget")
        del chat[1:3]

    for attempt in range(2):
        output = model.generate(
            **inputs.to(model.device), max_new_tokens=100, do_sample=bool(attempt),
            stop_strings=["?", "？", "؟"], tokenizer=tokenizer,
            repetition_penalty=1.1, pad_token_id=tokenizer.eos_token_id,
        )
        reply = tokenizer.decode(output[0, size:], skip_special_tokens=True).strip()
        yield reply


def select_question(replies, previous):
    for raw in replies:
        reply = raw.strip()
        question = re.match(r"^.*?[?？؟]", reply, re.S)
        if question:
            reply = question.group()
            if normalize(reply) and normalize(reply) not in previous and len(reply) <= 2000:
                return reply
    raise RuntimeError("No distinct follow-up question generated")


def generate(history, message, project=None):
    if history and re.search(
        r"\b(off[ -]topic|back to (?:the |our |my )?(?:main )?project|"
        r"why are (?:we|you) (?:discussing|talking about|asking about)|"
        r"(?:lost|forgot) (?:the |our )?(?:context|project)|stick to the (?:topic|project))\b",
        message, re.I,
    ):
        name = project.split(" - ", 1)[0] if project else "your project"
        return f"Let's return to {name}. Which part of the main task should we focus on next?"
    if not generation_lock.acquire(blocking=False):
        raise Busy()
    try:
        chat = build_chat(history, message, project)
        previous = {normalize(t["content"]) for t in history if t["role"] == "assistant"}
        if os.getenv("QWEN_BACKEND", "q4").lower() != "original":
            try:
                return select_question(quantized.replies(chat), previous)
            except OverflowError:
                raise
            except Exception as error:
                logging.warning("Q4_K_M unavailable (%s), using original Qwen", type(error).__name__)
                quantized.close()
        return select_question(original_replies(chat), previous)
    finally:
        generation_lock.release()
