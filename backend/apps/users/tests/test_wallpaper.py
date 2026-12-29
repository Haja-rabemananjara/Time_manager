import io
import tempfile
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from apps.users.models import User, UserPreferences

UPLOAD = "/api/v1/users/me/wallpaper/"
PREFS = "/api/v1/users/me/preferences/"
GPS_TAG = 0x8825


def picture(width=1600, height=900, kind="JPEG", exif=None):
    out = io.BytesIO()
    image = Image.new("RGB", (width, height), "seagreen")
    if exif is not None:
        image.save(out, format=kind, exif=exif)
    else:
        image.save(out, format=kind)
    return out.getvalue()


def upload(content, name="fond.jpg"):
    return {"image": SimpleUploadedFile(name, content, content_type="image/jpeg")}


@override_settings(MEDIA_ROOT=tempfile.mkdtemp())
class WallpaperUploadTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user("fond@primebank.test", "Un-mot-de-passe-42")
        self.client.force_authenticate(self.user)

    def send(self, content, name="fond.jpg"):
        return self.client.post(UPLOAD, upload(content, name), format="multipart")

    def saved(self):
        return UserPreferences.objects.get(user=self.user).wallpaper_image

    def test_anonymous_gets_401(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.send(picture()).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_saves_a_clean_webp_and_selects_it(self):
        exif = Image.Exif()
        exif[GPS_TAG] = {2: (48.0, 51.0, 24.0)}
        response = self.send(picture(exif=exif))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["wallpaper"], "custom")
        self.assertTrue(response.data["has_wallpaper_image"])
        with Image.open(self.saved()) as stored:
            self.assertEqual(stored.format, "WEBP")
            self.assertEqual(stored.size, (1600, 900))
            self.assertNotIn(GPS_TAG, stored.getexif())
        self.assertTrue(self.saved().name.startswith("wallpapers/"))
        self.assertNotIn("fond", self.saved().name)

    def test_shrinks_a_wide_image(self):
        self.send(picture(width=3200, height=1800, kind="PNG"), "fond.png")
        with Image.open(self.saved()) as stored:
            self.assertEqual(stored.size, (2560, 1440))

    def test_replaces_the_previous_image(self):
        self.send(picture())
        first = self.saved()
        storage, old = first.storage, first.name
        with self.captureOnCommitCallbacks(execute=True):
            self.send(picture(kind="WEBP"), "fond.webp")
        self.assertNotEqual(self.saved().name, old)
        self.assertFalse(storage.exists(old))
        self.assertTrue(storage.exists(self.saved().name))

    def assert_refused(self, response, message):
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["error"]["message"], message)
        self.assertFalse(UserPreferences.objects.filter(user=self.user).exists())

    def test_refuses_a_file_over_5_mb(self):
        with mock.patch("apps.users.wallpaper.MAX_BYTES", 100):
            self.assert_refused(self.send(picture()), "L'image dépasse 5 Mo.")

    def test_refuses_what_is_not_an_image(self):
        self.assert_refused(self.send(b"not an image"), "Le fichier n'est pas une image lisible.")

    def test_refuses_a_broken_image(self):
        self.assert_refused(self.send(picture()[:2000]), "Le fichier n'est pas une image lisible.")

    def test_refuses_other_formats(self):
        self.assert_refused(
            self.send(picture(kind="GIF"), "fond.gif"), "Formats acceptés : JPG, PNG ou WebP."
        )

    def test_refuses_a_small_image(self):
        self.assert_refused(
            self.send(picture(width=1280, height=700)),
            "L'image doit faire au moins 1280 x 720 pixels.",
        )

    def test_refuses_too_many_pixels(self):
        with mock.patch("apps.users.wallpaper.MAX_PIXELS", 1000):
            self.assert_refused(
                self.send(picture()), "L'image est trop grande (40 millions de pixels max)."
            )

    def test_custom_needs_an_image_first(self):
        response = self.client.patch(PREFS, {"wallpaper": "custom"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["error"]["message"], "Importez d'abord une image.")

    def test_can_go_back_to_the_image_after_a_catalogue_choice(self):
        self.send(picture())
        self.client.patch(PREFS, {"wallpaper": "forest"})
        response = self.client.patch(PREFS, {"wallpaper": "custom"})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["wallpaper"], "custom")
        self.assertTrue(self.client.get(PREFS).data["has_wallpaper_image"])

    def test_gives_the_image_back_to_its_owner(self):
        self.send(picture())
        response = self.client.get(UPLOAD, HTTP_ACCEPT="image/webp")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response["Content-Type"], "image/webp")
        self.assertEqual(response["Cache-Control"], "private, no-cache")
        with Image.open(io.BytesIO(b"".join(response.streaming_content))) as image:
            self.assertEqual(image.size, (1600, 900))

    def test_nobody_else_gets_my_image(self):
        self.send(picture())
        other = User.objects.create_user("autre@primebank.test", "Un-mot-de-passe-42")
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get(UPLOAD).status_code, status.HTTP_404_NOT_FOUND)
        UserPreferences.objects.create(user=other)
        self.assertEqual(self.client.get(UPLOAD).status_code, status.HTTP_404_NOT_FOUND)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(UPLOAD).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_deleting_the_chosen_image_goes_back_to_none(self):
        self.send(picture())
        storage, name = self.saved().storage, self.saved().name
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.delete(UPLOAD)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["wallpaper"], "none")
        self.assertFalse(response.data["has_wallpaper_image"])
        self.assertFalse(self.saved())
        self.assertFalse(storage.exists(name))

    def test_deleting_keeps_a_catalogue_choice(self):
        self.send(picture())
        self.client.patch(PREFS, {"wallpaper": "dune"})
        response = self.client.delete(UPLOAD)
        self.assertEqual(response.data["wallpaper"], "dune")

    def test_deleting_without_an_image_is_harmless(self):
        response = self.client.delete(UPLOAD)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["wallpaper"], "none")
