import unittest
from unittest.mock import MagicMock, patch

from app.ml import qwen


class ConsultationTests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(qwen.os.environ)
        env.start()
        self.addCleanup(env.stop)
        qwen.os.environ.pop("QWEN_BACKEND", None)

    @patch.object(qwen, "original_replies")
    @patch.object(qwen.quantized, "request")
    @patch.object(qwen.quantized, "start")
    def test_default_q4_prunes_history_and_retries(self, start, request, original):
        request.side_effect = [
            {"tokens": [0] * 4097}, {"tokens": [0] * 200},
            {"content": "Who approves loans", "stopping_word": "?"},
            {"content": "How long is a loan", "stopping_word": "?"},
        ]
        history = [{"role": "user", "content": "Borrow books"},
                   {"role": "assistant", "content": "Who approves loans?"}]
        self.assertEqual(qwen.generate(history, "Teachers", "Library"), "How long is a loan?")
        prompt = request.call_args.args[1]["prompt"]
        self.assertIn("Borrow books", prompt)
        self.assertIn("Teachers", prompt)
        self.assertNotIn("Who approves loans?", prompt)
        original.assert_not_called()

    @patch.object(qwen, "original_replies")
    @patch.object(qwen.quantized, "replies", side_effect=OverflowError)
    def test_oversize_does_not_load_fallback(self, replies, original):
        with self.assertRaises(OverflowError):
            qwen.generate([], "Hello")
        original.assert_not_called()
        self.assertFalse(qwen.generation_lock.locked())

    @patch.dict(qwen.os.environ, QWEN_BACKEND="original")
    @patch.object(qwen.quantized, "replies")
    @patch.object(qwen, "original_replies", return_value=["Which books?"])
    def test_manual_original(self, original, replies):
        self.assertEqual(qwen.generate([], "Library"), "Which books?")
        replies.assert_not_called()

    def test_explicit_detour_returns_to_project_without_inference(self):
        history = [{"role": "user", "content": "Students borrow books."},
                   {"role": "assistant", "content": "What pizza toppings?"}]
        with patch.object(qwen, "load_model") as load:
            reply = qwen.generate(history, "I don't know, why are we discussing pizza?",
                                  "Campus Library - manage book loans")
            load.assert_not_called()
            self.assertIn("Campus Library", reply)

    def test_project_survives_history_pruning(self):
        history = [{"role": "user", "content": "Students need to borrow books."},
                   {"role": "assistant", "content": "What toppings?"}]
        chat = qwen.build_chat(history, "Why pizza?", "Campus Library")
        del chat[1:3]
        self.assertIn("Campus Library", chat[0]["content"])
        self.assertIn("borrow books", chat[0]["content"])
        self.assertNotIn("toppings", chat[0]["content"])

    def test_opening_and_uncertainty(self):
        history = [{"role": "user", "content": "Hi"},
                   {"role": "assistant", "content": "What do you want to build?"}]
        self.assertIn("Greet", qwen.objective([], "Hello!"))
        self.assertIn("purpose", qwen.objective(history, "A library app"))
        self.assertIn("Rephrase", qwen.objective(history, "I'm not sure"))

    @patch.object(qwen.quantized, "replies", side_effect=FileNotFoundError)
    @patch("app.ml.qwen.load_model")
    def test_fallback_repetition_retry_and_single_question(self, load, replies):
        tokenizer, model = MagicMock(), MagicMock()
        load.return_value = tokenizer, model
        inputs = tokenizer.apply_chat_template.return_value
        inputs.__getitem__.return_value.shape = (1, 120)
        inputs.to.return_value = {}
        tokenizer.decode.side_effect = ["WHO will use it?", "Which task matters most? Why?"]
        history = [{"role": "user", "content": "A library app"},
                   {"role": "assistant", "content": "Who will use it?"}]
        self.assertEqual(qwen.generate(history, "Students"), "Which task matters most?")
        self.assertEqual(model.generate.call_count, 2)
        self.assertFalse(qwen.generation_lock.locked())

    def test_busy_request_does_not_unlock_active_generation(self):
        with qwen.generation_lock:
            with self.assertRaises(qwen.Busy):
                qwen.generate([], "Hello")
            self.assertTrue(qwen.generation_lock.locked())
