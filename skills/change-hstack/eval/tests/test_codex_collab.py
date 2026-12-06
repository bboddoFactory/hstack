"""Codex의 agent 협업 호출(collab_tool_call)도 판정자가 볼 수 있게 대화 기록에 남는다."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import run  # noqa: E402


class CodexCollabTest(unittest.TestCase):
    def test_collab_call_becomes_agent_tool_use(self):
        item = {'id': 'i1', 'type': 'collab_tool_call', 'tool': 'spawn_agent', 'prompt': '후보를 깨 봐',
                'receiver_thread_ids': ['t2'], 'agents_states': {}, 'status': 'completed'}
        out, _ = run.codex_to_transcript([{'type': 'item.completed', 'item': item}], 'm')
        uses = [c for e in out if e['type'] == 'assistant' for c in e['message']['content'] if c.get('type') == 'tool_use']
        self.assertEqual(uses[0]['name'], 'Agent')
        self.assertEqual(uses[0]['input']['tool'], 'spawn_agent')
        self.assertEqual(uses[0]['input']['prompt'], '후보를 깨 봐')


if __name__ == '__main__':
    unittest.main()
