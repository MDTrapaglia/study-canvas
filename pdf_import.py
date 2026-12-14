"""Convert uploaded/public PDFs to editable plain text; never execute PDF content."""
import ipaddress
import http.client
import socket
import subprocess
import urllib.request
from urllib.parse import urlsplit

MAX_PDF_BYTES = 8_000_000
MAX_PDF_TEXT = 500_000


def validate_public_pdf_url(url):
    try:
        parsed = urlsplit(url)
        if (parsed.scheme != 'https' or not parsed.hostname or parsed.username or
                parsed.password or parsed.port not in (None, 443) or
                not parsed.path.lower().endswith('.pdf')):
            raise ValueError('Usá una URL pública HTTPS que termine en .pdf.')
        addresses = socket.getaddrinfo(parsed.hostname, 443, type=socket.SOCK_STREAM)
        if not addresses or any(not ipaddress.ip_address(item[4][0]).is_global for item in addresses):
            raise ValueError('La URL debe apuntar a una dirección pública.')
        return parsed, addresses[0][4][0]
    except (OSError, UnicodeError, ValueError) as exc:
        if isinstance(exc, ValueError):
            raise
        raise ValueError('No se pudo validar la dirección del PDF.') from exc


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        raise ValueError('El enlace redirige; usá la URL final del PDF.')


class PinnedHTTPSHandler(urllib.request.HTTPSHandler):
    """Connect to the validated IP while retaining the hostname for TLS/SNI."""
    def __init__(self, ip):
        super().__init__()
        self.ip = ip

    def https_open(self, request):
        def connection(host, **kwargs):
            conn = http.client.HTTPSConnection(host, **kwargs)
            original = conn._create_connection
            conn._create_connection = lambda address, timeout, source_address=None: original(
                (self.ip, address[1]), timeout, source_address)
            return conn
        return self.do_open(connection, request)


def fetch_pdf(url):
    _, ip = validate_public_pdf_url(url)
    request = urllib.request.Request(url, headers={'User-Agent': 'StudyCanvas/1.0', 'Accept': 'application/pdf'})
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({}), PinnedHTTPSHandler(ip), NoRedirect()).open(request, timeout=25) as response:
            if int(response.headers.get('Content-Length', '0')) > MAX_PDF_BYTES:
                raise ValueError('El PDF supera el límite de 8 MB.')
            data = response.read(MAX_PDF_BYTES + 1)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError('No se pudo descargar el PDF. Revisá la URL.') from exc
    if len(data) > MAX_PDF_BYTES:
        raise ValueError('El PDF supera el límite de 8 MB.')
    return data


def extract_pdf(data):
    if not data.startswith(b'%PDF-'):
        raise ValueError('El archivo no es un PDF válido.')
    if len(data) > MAX_PDF_BYTES:
        raise ValueError('El PDF supera el límite de 8 MB.')
    try:
        proc = subprocess.run(['pdftotext', '-layout', '-enc', 'UTF-8', '-', '-'], input=data,
                              capture_output=True, timeout=35, check=True)
    except (subprocess.SubprocessError, OSError) as exc:
        raise ValueError('No se pudo extraer el texto de este PDF.') from exc
    text = proc.stdout.decode('utf-8', errors='replace').replace('\f', '\n\n').strip()
    if not text:
        raise ValueError('El PDF no contiene texto seleccionable; necesita OCR.')
    if len(text) > MAX_PDF_TEXT:
        raise ValueError('El texto supera el límite de 500.000 caracteres; dividí el PDF.')
    return text
