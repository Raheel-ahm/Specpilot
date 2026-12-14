import unittest
from unittest.mock import MagicMock, patch

from app.ml import qwen


class ConsultationTests(unittest.TestCase):
    def test_opening_and_uncertainty(self):
        history = [{"role": "user", "content": "Hi"},
                   {"role": "assistant", "content": "What do you want to build?"}]
        self.assertIn("Greet", qwen.objective([], "Hello!"))
        self.assertIn("purpose", qwen.objective(history, "A library app"))
        self.assertIn("Rephrase", qwen.objective(history, "I'm not sure"))

    @patch("app.ml.qwen.load_model")
    def test_repetition_retry_and_single_question(self, load):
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
