"""Rules for a wallpaper imported by its owner.

The image is decoded and saved again as WebP: whatever it carried besides
pixels (GPS position, camera, comments, hidden payload) is dropped.
"""

import io
import uuid

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework.exceptions import ValidationError

MAX_BYTES = 5 * 1024 * 1024
MIN_WIDTH, MIN_HEIGHT = 1280, 720
MAX_PIXELS = 40_000_000
MAX_WIDTH = 2560
FORMATS = {"JPEG", "PNG", "WEBP"}


def clean_wallpaper(upload) -> ContentFile:
    """Checks an uploaded image and returns it as a fresh WebP file."""
    if upload.size > MAX_BYTES:
        raise ValidationError({"image": "L'image dépasse 5 Mo."})
    try:
        image = Image.open(upload)
        kind = image.format
        width, height = image.size
    except (UnidentifiedImageError, OSError) as error:
        raise ValidationError({"image": "Le fichier n'est pas une image lisible."}) from error
    if kind not in FORMATS:
        raise ValidationError({"image": "Formats acceptés : JPG, PNG ou WebP."})
    if width * height > MAX_PIXELS:
        raise ValidationError({"image": "L'image est trop grande (40 millions de pixels max)."})
    if width < MIN_WIDTH or height < MIN_HEIGHT:
        raise ValidationError({"image": "L'image doit faire au moins 1280 x 720 pixels."})

    try:
        image = ImageOps.exif_transpose(image)
        image = image.convert("RGB")
    except OSError as error:
        raise ValidationError({"image": "Le fichier n'est pas une image lisible."}) from error
    if image.width > MAX_WIDTH:
        image.thumbnail((MAX_WIDTH, MAX_WIDTH * image.height // image.width))

    out = io.BytesIO()
    image.save(out, format="WEBP", quality=82)
    return ContentFile(out.getvalue(), name=f"{uuid.uuid4().hex}.webp")
