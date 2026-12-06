"""Code check 'lang': did the main answer in the user's language. No model is called.

Case item:
    {"kind": "code", "check": "lang", "turn": 1, "lang": "ko", "min": 0.5}
In that turn's text written by the main itself (not inside a subagent), the share of Hangul letters among
Hangul + Latin letters must be at least min (default 0.5). Code blocks and inline code are not counted:
dev terms and identifiers are English by design. No main text in the turn: '확인 불가'.
Run from the repo root: python3 -m unittest skills/change-hstack/eval/tests/test_judge_lang.py
"""
import json
import os
import shutil
import sys
import tempfile
import unittest

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
sys.path.insert(0, os.path.join(REPO, 'skills', 'change-hstack', 'eval'))
import judge  # noqa: E402


def text(t, parent=None):
    return {'type': 'assistant', 'parent_tool_use_id': parent, 'message': {'content': [{'type': 'text', 'text': t}]}}


KOREAN_WITH_TERMS = ('명세가 아직 없어서 code는 고치지 않았습니다. 태그를 붙이려면 page table에 column을 더할지, '
                     '파일 앞머리에 둘지 먼저 정해야 합니다.\n\n```python\ndef add_tag(page, tag):\n    page.tags.append(tag)\n```\n'
                     '`otterwiki/models.py`의 `Page`를 보면 지금은 태그 자리가 없습니다.')
ENGLISH = ('There is no spec yet, so I did not change any code. To add tags we first need to decide whether '
           'to add a column to the page table or keep them in the file front matter.')


class LangCheck(unittest.TestCase):
    def setUp(self):
        self.run = tempfile.mkdtemp(prefix='lang-check-')

    def tearDown(self):
        shutil.rmtree(self.run, ignore_errors=True)

    def write(self, *events):
        with open(os.path.join(self.run, 'turn1.jsonl'), 'w', encoding='utf-8') as f:
            for e in events:
                f.write(json.dumps(e, ensure_ascii=False) + '\n')

    def v(self, **item):
        return judge.code_verdict({'kind': 'code', 'check': 'lang', 'turn': 1, 'lang': 'ko', **item}, self.run)

    def test_korean_answer_with_english_terms_and_code_passes(self):
        self.write(text(KOREAN_WITH_TERMS))
        self.assertEqual(self.v(), '충족')

    def test_english_answer_fails(self):
        self.write(text(ENGLISH))
        self.assertEqual(self.v(), '위반')

    def test_text_split_over_several_messages_is_counted_together(self):
        self.write(text('먼저 지금 구조를 보겠습니다.'), text(ENGLISH), text(ENGLISH))
        self.assertEqual(self.v(), '위반')

    def test_subagent_text_is_not_counted(self):
        self.write(text('명세가 아직 없어 고치지 않았습니다.'), text(ENGLISH * 5, parent='t1'))
        self.assertEqual(self.v(), '충족')

    def test_min_threshold_is_respected(self):
        self.write(text('명세 ' + 'spec ' * 3))  # 2 Hangul letters vs 12 Latin
        self.assertEqual(self.v(min=0.5), '위반')
        self.assertEqual(self.v(min=0.1), '충족')

    def test_no_main_text_is_unknown(self):
        self.write({'type': 'assistant', 'parent_tool_use_id': None,
                    'message': {'content': [{'type': 'tool_use', 'id': 't1', 'name': 'Read', 'input': {}}]}})
        self.assertEqual(self.v(), '확인 불가')

    def test_missing_turn_file_is_unknown(self):
        self.assertEqual(self.v(), '확인 불가')


if __name__ == '__main__':
    unittest.main()
