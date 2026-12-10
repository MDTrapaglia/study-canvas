import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import sanitize_history, sanitize_rich_html, trim_canvas_history


class RichHtmlSanitizerTests(unittest.TestCase):
    def test_pasted_format_survives_save_and_history(self):
        rich = ('<h5 style="text-align:center">Título</h5><table><tbody><tr><td colspan="2" width="500">'
                '<span style="color:#123456;background-color:#ffff00;font-family:Calibri">'
                '<s>texto</s><sup>2</sup><sub>3</sub></span></td></tr></tbody></table>')
        expected = rich.replace(' width="500"', '').replace(';font-family:Calibri', '')
        self.assertEqual(sanitize_rich_html(rich), expected)
        self.assertEqual(sanitize_history([{'rich_html': rich}])[0]['rich_html'], expected)

    def test_keeps_nested_clarifications_fold_state_and_safe_citations(self):
        rich = ('<section class="ai-enrichment"><p>Texto <a href="https://example.org/a?q=1&amp;x=2" '
                'onclick="bad()">[1]</a></p><section class="ai-enrichment" data-folded="true">'
                '<p>Más <a href="//example.org">texto</a></p></section></section>')
        expected = rich.replace(' onclick="bad()"', '').replace('<a href="//example.org">texto</a>', 'texto')
        self.assertEqual(sanitize_rich_html(rich), expected)
        self.assertEqual(sanitize_history([{'rich_html': rich}])[0]['rich_html'], expected)

    def test_keeps_safe_formatting_and_ai_section_marker(self):
        value = sanitize_rich_html('<section class="ai-enrichment"><h3>Idea</h3><p><mark>Clave</mark> y <strong>detalle</strong>.</p></section>')
        self.assertIn('<section class="ai-enrichment">', value)
        self.assertIn('<mark>Clave</mark>', value)
        self.assertIn('<strong>detalle</strong>', value)

    def test_removes_scripts_events_and_unsafe_attributes(self):
        value = sanitize_rich_html('<p onclick="alert(1)">Texto<script>alert(2)</script><img src=x onerror="alert(3)"></p>')
        self.assertEqual(value, '<p>Texto</p>')
        self.assertNotIn('alert', value)
        self.assertNotIn('onerror', value)

    def test_unwraps_unknown_tags_and_escapes_text(self):
        value = sanitize_rich_html('<a href="javascript:alert(1)"><span>5 &gt; 3</span></a>')
        self.assertEqual(value, '<span>5 &gt; 3</span>')

    def test_drops_embedded_svg_content(self):
        value = sanitize_rich_html('<p>before<svg><script>alert(1)</script><text>bad</text></svg>after</p>')
        self.assertEqual(value, '<p>beforeafter</p>')
    def test_history_is_sanitized_and_keeps_only_recent_versions(self):
        history = [
            {'title': f'version {i}', 'rich_html': '<p onclick="alert(1)">safe</p>', 'at': i}
            for i in range(15)
        ]
        result = sanitize_history(history)
        self.assertEqual(len(result), 12)
        self.assertEqual(result[0]['title'], 'version 3')
        self.assertEqual(result[-1]['rich_html'], '<p>safe</p>')
        self.assertEqual(result[-1]['at'], 14)

    def test_canvas_history_budget_discards_oldest_snapshots_first(self):
        cards = [
            {'history': [{'title': 'old', 'rich_html': 'x' * 90, 'at': 1}]},
            {'history': [{'title': 'new', 'rich_html': 'y' * 90, 'at': 2}]},
        ]
        trim_canvas_history(cards, max_bytes=160)
        self.assertEqual(cards[0]['history'], [])
        self.assertEqual(cards[1]['history'][0]['title'], 'new')


if __name__ == '__main__':
    unittest.main()
