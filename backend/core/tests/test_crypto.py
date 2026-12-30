from cryptography.fernet import Fernet
from django.test import SimpleTestCase, override_settings

from core import crypto


class CryptoTests(SimpleTestCase):
    def test_a_secret_comes_back_unchanged(self):
        self.assertEqual(crypto.decrypt(crypto.encrypt("JBSWY3DPEHPK3PXP")), "JBSWY3DPEHPK3PXP")

    def test_the_stored_value_does_not_contain_the_secret(self):
        self.assertNotIn("JBSWY3DPEHPK3PXP", crypto.encrypt("JBSWY3DPEHPK3PXP"))

    @override_settings(MFA_ENCRYPTION_KEY="")
    def test_without_a_key_one_is_derived_from_the_secret_key(self):
        self.assertEqual(crypto.decrypt(crypto.encrypt("abc")), "abc")

    def test_the_configured_key_is_used(self):
        key = Fernet.generate_key().decode()
        with override_settings(MFA_ENCRYPTION_KEY=key):
            token = crypto.encrypt("abc")
        self.assertEqual(Fernet(key).decrypt(token.encode()).decode(), "abc")

    def test_an_encrypted_32_char_seed_fits_in_255(self):
        self.assertLessEqual(len(crypto.encrypt("A" * 32)), 255)
