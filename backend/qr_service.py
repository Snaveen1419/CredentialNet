import base64
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from io import BytesIO

import qrcode
from qrcode.constants import ERROR_CORRECT_M


def generate_qr_token():
    """Generate a cryptographically secure, URL-safe token."""
    return secrets.token_urlsafe(32)


def hash_qr_token(token: str) -> str:
    """Return the SHA-256 digest. Never store the raw token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_qr_png_base64(verification_url: str) -> str:
    """Generate a PNG QR code and return its base64 representation."""
    qr = qrcode.QRCode(
        version=None,
        error_correction=ERROR_CORRECT_M,
        box_size=10,
        border=4,
    )

    qr.add_data(verification_url)
    qr.make(fit=True)

    image = qr.make_image(
        fill_color="black",
        back_color="white"
    )

    buffer = BytesIO()
    image.save(buffer, format="PNG")

    return base64.b64encode(buffer.getvalue()).decode("ascii")


def token_expiry(days: int = 365):
    return datetime.now(timezone.utc) + timedelta(days=days)
