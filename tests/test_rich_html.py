import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import sanitize_rich_html


class RichHtmlSanitizerTests(unittest.TestCase):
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


if __name__ == '__main__':
    unittest.main()
