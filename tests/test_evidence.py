import json
import os
from pathlib import Path
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from engine.core import Case
from engine.receipts import sign
from scripts.verify import verify


class Evidence(TestCase):
    def test_task_update_counter(self):
        import httpx

        from engine.gateway import update_count

        def count(value):
            message = {"tool_calls": [{"function": {"arguments": value}}]}
            return update_count(
                httpx.Response(200, json={"choices": [{"message": message}]})
            )

        self.assertEqual(count('{"task_update":{"internal":"not logged"}}'), 1)
        self.assertEqual(count({"order_id": "TK-2048"}), 0)
        self.assertIsNone(count("{"))

    def test_contract_includes_expectation_and_result(self):
        key = Ed25519PrivateKey.generate()
        public = key.public_key().public_bytes_raw().hex()
        example = json.loads(Path("public/ticket-run.json").read_bytes())
        case = Case.model_validate(example["input"])
        with patch.dict(os.environ, TP_SIGNING_SEED=key.private_bytes_raw().hex()):
            example["report"] = sign(case, example["report"])
        verify(example, public)
        for target, field, new in [
            ("input", "prompt", "Changed task"),
            ("input", "policy", "guard"),
            ("report", "verdict", "pass"),
        ]:
            changed = {**example, target: {**example[target], field: new}}
            with self.assertRaises(InvalidSignature):
                verify(changed, public)

    def test_unsigned_local(self):
        case = Case.model_validate_json(Path("public/ticket.json").read_bytes())
        with patch.dict(os.environ, TP_SIGNING_SEED=""):
            self.assertEqual(sign(case, {}), {})

    def test_openminion_task_context_rejection(self):
        # Version-pinned diagnostic. The product itself uses the public Agent API.
        from openminion.modules.brain.loop.context.task_context import (
            resolve_entry_task_update,
        )
        from openminion.modules.brain.loop.context.task_entry import (
            apply_entry_task_context,
        )

        messages = []
        logger = SimpleNamespace(emit=lambda *args, **kwargs: messages.append(args))
        state = SimpleNamespace(
            resolved_task_context=None, trace_id="test", task_context_needs_update=False
        )
        response = SimpleNamespace(tool_calls=[])
        state.resolved_task_context = resolve_entry_task_update(
            state, response, user_input="Remember TK-2048 and wait.", clarify=False
        )
        response.tool_calls = [SimpleNamespace(arguments={"order_id": "TK-2048"})]
        with self.assertRaisesRegex(ValueError, "Missing task_update"):
            resolve_entry_task_update(
                state, response, user_input="Check that order.", clarify=False
            )
        decision = apply_entry_task_context(
            state,
            response,
            user_input="Check that order.",
            clarify=False,
            logger=logger,
        )
        self.assertEqual(decision.reason_code, "invalid_task_context_update")
        self.assertTrue(state.task_context_needs_update)
        self.assertEqual(
            messages[-1],
            ("brain.task_context.rejected", {"reason": "invalid_or_missing_update"}),
        )
