import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import parse_document_edits


class DocumentEditsTests(unittest.TestCase):
    def setUp(self):
        self.blocks = {1: 'Una oración. Otra oración.', 2: 'Texto intacto.'}

    def parse(self, *edits):
        return parse_document_edits(json.dumps({'edits': edits}), self.blocks)

    def test_keeps_only_targeted_exact_edits(self):
        edit = {'block': 1, 'before': 'Una oración.', 'after': 'Una frase.'}
        self.assertEqual(self.parse(edit), [edit])
        self.assertEqual(self.parse(), [])

    def test_rejects_unknown_ambiguous_and_overlapping_edits(self):
        for block, quote in [(3, 'Texto'), (1, 'oración'), (2, 'texto')]:
            with self.subTest(block=block, quote=quote), self.assertRaises(ValueError):
                self.parse({'block': block, 'before': quote, 'after': 'Cambio'})
        with self.assertRaises(ValueError):
            self.parse({'block': 1, 'before': 'Una oración', 'after': 'Algo'},
                       {'block': 1, 'before': 'Una', 'after': 'La'})

    def test_rejects_a_document_instead_of_a_patch(self):
        with self.assertRaises(ValueError):
            parse_document_edits('{"document":"Una versión nueva"}', self.blocks)

    def test_citations_are_limited_to_retrieved_source_ids(self):
        edit = {'block': 2, 'before': 'intacto', 'after': 'revisado'}
        answer = json.dumps({'edits': [{**edit, 'citations': [9, True, '1', 1, 1]}]})
        self.assertEqual(parse_document_edits(answer, self.blocks, {1}), [{**edit, 'citations': [1]}])
        self.assertEqual(parse_document_edits(answer, self.blocks), [edit])


if __name__ == '__main__':
    unittest.main()
