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
        return "Rephrase your last question with two simple choices the client might consider."
    topics = [
        "the main purpose and who will use it",
        "the most important task a user wants to complete",
        "what happens next in that task",
        "who can view or change information",
        "how the client handles exceptions or mistakes",
        "how many people might use it at once",
        "an unanswered business rule or expectation for speed or reliability",
    ]
    count = sum(t["role"] == "assistant" for t in history)
    if history and re.fullmatch(r"(hi|hello|hey)[.! ]*", history[0]["content"], re.I):
        count = max(0, count - 1)
    topic = topics[min(count, len(topics) - 1)]
    return (f"Explore {topic} if relevant and unanswered. "
            "Otherwise choose a missing detail from the latest answer.")


def build_chat(history, message):
    prompts = APP / "prompts"
    system = (prompts / "master.txt").read_text(encoding="utf-8")
    turns = [*history, {"role": "user", "content": message}]
    system += "\n" + objective(history, message)
    return [{"role": "system", "content": system}, *turns]


def normalize(text):
    return re.sub(r"[\W_]+", " ", text.casefold()).strip()


def generate(history, message):
    if not generation_lock.acquire(blocking=False):
        raise Busy()
    try:
        tokenizer, model = load_model()
        chat = build_chat(history, message)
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

        previous = {normalize(t["content"]) for t in history if t["role"] == "assistant"}
        for attempt in range(2):
            output = model.generate(
                **inputs.to(model.device), max_new_tokens=100, do_sample=bool(attempt),
                stop_strings=["?", "？", "؟"], tokenizer=tokenizer,
                repetition_penalty=1.1, pad_token_id=tokenizer.eos_token_id,
            )
            reply = tokenizer.decode(output[0, size:], skip_special_tokens=True).strip()
            question = re.match(r"^.*?[?？؟]", reply, re.S)
            if question:
                reply = question.group()
                if normalize(reply) and normalize(reply) not in previous and len(reply) <= 2000:
                    return reply
        raise RuntimeError("No distinct follow-up question generated")
    finally:
        generation_lock.release()
