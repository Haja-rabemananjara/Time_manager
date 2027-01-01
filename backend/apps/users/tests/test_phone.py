import pytest
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from apps.users.phone import clean_phone
from apps.users.tests.factories import AdminFactory, UserFactory


@pytest.mark.parametrize(
    ("typed", "kept"),
    [
        ("", ""),
        ("0601020304", "0601020304"),
        (" 06 01 02 03 04 ", "0601020304"),
        ("06.01-02.03-04", "0601020304"),
        ("06\u00a001\u00a002\u00a003\u00a004", "0601020304"),
        ("+33 6 01 02 03 04", "+33601020304"),
        ("+32 (470) 12 34 56", "+32470123456"),
    ],
)
def test_a_number_is_kept_without_separators(typed, kept):
    assert clean_phone(typed) == kept


@pytest.mark.parametrize(
    "typed",
    [
        "abc",
        "12",
        "601020304",  # a spreadsheet drops the first zero
        "0001020304",
        "06010203040",
        "+33 06 01 02 03 04",
        "+1 23",
        "+1234567890123456",
        "06 01 02 03 0a",
        "+",
        "06+01020304",
    ],
)
def test_anything_else_is_refused(typed):
    with pytest.raises(ValidationError, match="Numéro invalide"):
        clean_phone(typed)


@pytest.mark.django_db
class TestApi:
    def client(self, user):
        client = APIClient()
        client.force_authenticate(user)
        return client

    def test_every_form_follows_the_rule(self):
        admin, user = AdminFactory(), UserFactory()
        new = {"email": "new@x.fr", "first_name": "A", "last_name": "B"}
        for client, method, url, body in (
            (self.client(admin), "post", "/api/v1/users/", new),
            (self.client(admin), "patch", f"/api/v1/users/{user.pk}/", {}),
            (self.client(user), "patch", "/api/v1/users/me/", {}),
        ):
            send = getattr(client, method)
            refused = send(url, {**body, "phone": "12"}, format="json")
            assert refused.status_code == 400
            assert "Numéro invalide" in refused.data["error"]["message"]
            accepted = send(url, {**body, "phone": "06 01 02 03 04"}, format="json")
            assert accepted.data["phone"] == "0601020304"

    def test_a_number_can_be_removed(self):
        user = UserFactory(phone="0601020304")
        response = self.client(user).patch("/api/v1/users/me/", {"phone": ""}, format="json")
        assert response.status_code == 200
        assert response.data["phone"] == ""
