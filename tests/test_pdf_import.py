import unittest
from unittest.mock import patch
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pdf_import import extract_pdf, fetch_pdf, validate_public_pdf_url


class PDFImportTests(unittest.TestCase):
    def test_rejects_private_and_non_https_urls(self):
        for url in ('http://example.org/a.pdf', 'https://127.0.0.1/a.pdf',
                    'https://localhost/a.pdf', 'https://user:pass@example.org/a.pdf',
                    'https://example.org:8443/a.pdf'):
            with self.assertRaises(ValueError, msg=url):
                validate_public_pdf_url(url)

    def test_rejects_hostnames_resolving_to_private_addresses(self):
        with patch('pdf_import.socket.getaddrinfo', return_value=[(2, 1, 6, '', ('10.0.0.8', 443))]):
            with self.assertRaisesRegex(ValueError, 'pública'):
                validate_public_pdf_url('https://internal.example/sample.pdf')

    def test_extract_real_pdf_complete_and_editable(self):
        pdf = Path('/tmp/study-11997D.pdf')
        if not pdf.exists():
            self.skipTest('Sample PDF not downloaded')
        text = extract_pdf(pdf.read_bytes())
        self.assertIn('Minimum', text)
        self.assertIn('Description', text)
        self.assertIn('Universal Coding', text)
        self.assertGreater(len(text), 100000)

    def test_small_pdf_is_extracted_without_fixture(self):
        stream = b'BT /F1 12 Tf 40 740 Td (Editable PDF example) Tj ET'
        parts = [b'<< /Type /Catalog /Pages 2 0 R >>',
                 b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
                 b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
                 b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
                 b'<< /Length %d >>\nstream\n' % len(stream) + stream + b'\nendstream']
        pdf = bytearray(b'%PDF-1.4\n')
        offsets = [0]
        for index, part in enumerate(parts, 1):
            offsets.append(len(pdf))
            pdf.extend(('%d 0 obj\n' % index).encode() + part + b'\nendobj\n')
        xref = len(pdf)
        pdf.extend(('xref\n0 %d\n0000000000 65535 f \n' % (len(parts) + 1)).encode())
        for offset in offsets[1:]:
            pdf.extend(('%010d 00000 n \n' % offset).encode())
        pdf.extend(('trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(parts) + 1, xref)).encode())
        self.assertIn('Editable PDF example', extract_pdf(bytes(pdf)))

    def test_invalid_pdf_rejected(self):
        with self.assertRaises(ValueError):
            extract_pdf(b'not a pdf')


if __name__ == '__main__':
    unittest.main()
