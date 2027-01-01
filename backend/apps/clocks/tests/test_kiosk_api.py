from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.clocks import kiosks
from apps.clocks.models import Clock, Kiosk
from apps.users.tests.factories import UserFactory


class KioskCodeViewTests(APITestCase):
    def setUp(self):
        self.url = reverse("kiosk-code")
        self.kiosk, self.raw_key = kiosks.create_kiosk(name="Accueil", location="Hall")

    def test_the_kiosk_gets_its_current_code(self):
        response = self.client.get(self.url, HTTP_X_KIOSK_KEY=self.raw_key)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        code, _ = kiosks.current_code(self.kiosk)
        self.assertEqual(response.data["code"], code)
        self.assertEqual(response.data["kiosk"], "Accueil")
        self.assertTrue(1 <= response.data["expires_in"] <= kiosks.STEP_SECONDS)

    def test_the_code_is_never_cached(self):
        response = self.client.get(self.url, HTTP_X_KIOSK_KEY=self.raw_key)
        self.assertEqual(response["Cache-Control"], "no-store")

    def test_without_a_key_returns_401(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_a_wrong_key_returns_401(self):
        response = self.client.get(self.url, HTTP_X_KIOSK_KEY="wrong")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_an_inactive_kiosk_returns_401(self):
        Kiosk.objects.filter(pk=self.kiosk.pk).update(is_active=False)
        response = self.client.get(self.url, HTTP_X_KIOSK_KEY=self.raw_key)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_a_signed_in_user_is_not_a_kiosk(self):
        self.client.force_authenticate(UserFactory())
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class KioskClockInTests(APITestCase):
    def setUp(self):
        self.url = reverse("clock-in")
        self.user = UserFactory()
        self.client.force_authenticate(self.user)
        self.kiosk, _ = kiosks.create_kiosk(name="Accueil", location="Hall")

    def _code(self):
        return kiosks.current_code(self.kiosk)[0]

    def test_a_valid_code_opens_a_qr_clock_at_this_kiosk(self):
        response = self.client.post(self.url, {"kiosk_code": self._code()}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        clock = Clock.objects.get(user=self.user)
        self.assertEqual(clock.source, Clock.Source.QR)
        self.assertEqual(clock.kiosk, self.kiosk)
        self.assertEqual(response.data["source"], "qr")

    def test_a_kiosk_forces_the_office_mode(self):
        self.client.post(
            self.url, {"kiosk_code": self._code(), "work_mode": "remote"}, format="json"
        )
        self.assertEqual(Clock.objects.get(user=self.user).work_mode, "office")

    def test_a_wrong_code_returns_400_and_opens_nothing(self):
        response = self.client.post(self.url, {"kiosk_code": "000000x"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["error"]["code"], "invalid_kiosk_code")
        self.assertFalse(Clock.objects.filter(user=self.user).exists())

    def test_without_code_nor_work_mode_returns_400(self):
        response = self.client.post(self.url, {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_without_code_the_clock_stays_manual(self):
        self.client.post(self.url, {"work_mode": "remote"}, format="json")
        clock = Clock.objects.get(user=self.user)
        self.assertEqual(clock.source, Clock.Source.MANUAL)
        self.assertIsNone(clock.kiosk)


class KioskClockOutTests(APITestCase):
    def setUp(self):
        self.url = reverse("clock-out")
        self.user = UserFactory()
        self.client.force_authenticate(self.user)
        self.kiosk, _ = kiosks.create_kiosk(name="Parking", location="Sous-sol")
        self.client.post(reverse("clock-in"), {"work_mode": "office"}, format="json")

    def test_a_valid_code_closes_the_clock_as_qr_at_this_kiosk(self):
        code, _ = kiosks.current_code(self.kiosk)
        response = self.client.post(self.url, {"kiosk_code": code}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        clock = Clock.objects.get(user=self.user)
        self.assertEqual(clock.clock_out_source, Clock.Source.QR)
        self.assertEqual(clock.clock_out_kiosk, self.kiosk)
        self.assertEqual(response.data["clock_out_source"], "qr")

    def test_without_code_the_departure_is_manual(self):
        self.client.post(self.url)
        clock = Clock.objects.get(user=self.user)
        self.assertEqual(clock.clock_out_source, Clock.Source.MANUAL)
        self.assertIsNone(clock.clock_out_kiosk)

    def test_a_wrong_code_returns_400_and_keeps_the_clock_open(self):
        response = self.client.post(self.url, {"kiosk_code": "abcdef"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIsNone(Clock.objects.get(user=self.user).clock_out)


class KioskSchemaTests(APITestCase):
    def test_the_schema_describes_the_kiosk_header(self):
        self.client.force_authenticate(UserFactory())
        response = self.client.get(reverse("schema"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn(b"X-Kiosk-Key", response.content)
