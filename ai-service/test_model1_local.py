"""Run a local SpecPilot consultation with a trained LoRA adapter."""

import argparse
import json
import re
from pathlib import Path


def question_key(question):
    return " ".join(re.findall(r"\w+", question.casefold()))


def question_topic(question):
    key = question_key(question)
    if re.search(
        r"\bwho (?:should|will|would|can)\b.*\b(?:use|access|see|log in to|sign in to) "
        r"(?:the |this |your )?(?:system|software|app|application|website|platform|tool|portal|it)(?: first)?$",
        key,
    ) or re.search(r"\bwho (?:are|will be) (?:the |your )?(?:users|main users)$", key):
        return "users"
    if re.search(
        r"\bwho\b.*\b(?:edit|update|modify|change|make changes to) "
        r"(?:the |this |your )?(?:system|software|app|website|platform|tool|portal|it)$",
        key,
    ):
        return "system_editors"
    if re.search(r"\b(?:first task|main task|main thing|main feature|able to do first|do first when|able to do with (?:the |this )?(?:system|app|software)(?: first)?$)\b", key):
        return "workflow"
    if re.search(r"\b(?:today|currently|right now)\b", key) and key.startswith("how"):
        return "current_process"
    if re.search(r"\b(?:phone|computer|desktop|mobile|device)\b", key):
        return "platform"
    if re.search(r"\b(?:first version|first release|at launch)\b", key):
        return "first_release"
    return None


def choose_question(candidates, previous_questions):
    keys = {question_key(question) for question in previous_questions}
    topics = {topic for question in previous_questions if (topic := question_topic(question))}
    for candidate in candidates:
        candidate = candidate.strip()
        if (
            question_key(candidate)
            and question_key(candidate) not in keys
            and question_topic(candidate) not in topics
        ):
            return candidate
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    default_adapter = Path(__file__).resolve().parents[1] / "model1-local" / "adapter"
    parser.add_argument("--adapter", type=Path, default=default_adapter)
    parser.add_argument("--raw", action="store_true", help="Show the first model reply without the repeat filter.")
    args = parser.parse_args()
    adapter = args.adapter.resolve()
    adapter_config = adapter / "adapter_config.json"
    if not adapter_config.is_file() or not any(
        (adapter / name).is_file() for name in ("adapter_model.safetensors", "adapter_model.bin")
    ):
        parser.error(f"Point --adapter to the extracted adapter folder: {adapter}")

    import torch
    from peft import PeftModel
    from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

    base_id = json.loads(
        adapter_config.read_text(encoding="utf-8")
    )["base_model_name_or_path"]
    run_config = adapter.parent / "training-config.json"
    metadata = json.loads(run_config.read_text(encoding="utf-8")) if run_config.is_file() else {}
    revision = metadata.get("base_revision")
    max_input = metadata.get("max_input", 512)
    max_output = metadata.get("max_output", 96)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Loading {base_id} on {device}. The first run may download the base model.", flush=True)

    tokenizer = AutoTokenizer.from_pretrained(str(adapter))
    base = AutoModelForSeq2SeqLM.from_pretrained(base_id, revision=revision, dtype=torch.float32)
    model = PeftModel.from_pretrained(base, str(adapter)).to(device).eval()
    model.config.use_cache = True
    prefix = "ask followup: "
    prefix_ids = tokenizer(prefix, add_special_tokens=False)["input_ids"]

    @torch.inference_mode()
    def generate_questions(history, alternatives=False):
        prompt = prefix + "\n".join(history)
        ids = tokenizer(prompt, add_special_tokens=False, verbose=False)["input_ids"]
        if len(ids) >= max_input:
            history_ids = tokenizer("\n".join(history), add_special_tokens=False, verbose=False)["input_ids"]
            budget = max_input - len(prefix_ids) - 1
            ids = prefix_ids + history_ids[-budget:]
        input_ids = torch.tensor([ids + [tokenizer.eos_token_id]], device=device)
        search = {"num_beams": 4, "num_return_sequences": 4} if alternatives else {}
        output = model.generate(
            input_ids=input_ids, attention_mask=torch.ones_like(input_ids),
            max_new_tokens=max_output, do_sample=False, **search,
        )
        return tokenizer.batch_decode(output, skip_special_tokens=True)

    def question_candidates(history):
        yield from generate_questions(history)
        yield from generate_questions(history, alternatives=True)

    print("Enter a project idea or answer. Use /reset for a new project or /quit to leave.")
    history = []
    previous_questions = []
    while True:
        try:
            answer = input("Client: ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            break
        if answer == "/quit":
            break
        if answer == "/reset":
            history.clear()
            previous_questions.clear()
            continue
        if answer:
            history.append(f"Client: {answer}")
            question = generate_questions(history)[0] if args.raw else choose_question(
                question_candidates(history), previous_questions
            )
            if question is None:
                print("[No new model response. You can add another detail or type /reset.]", flush=True)
                continue
            previous_questions.append(question)
            print(f"Assistant: {question}", flush=True)
            history.append(f"Assistant: {question}")


if __name__ == "__main__":
    main()
