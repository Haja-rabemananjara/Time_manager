from django.test import TestCase

from apps.feedback.models import Feedback
from apps.users.models import User


class FeedbackModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="ana@demoprimebank.test", password="x", first_name="Ana", last_name="L"
        )

    def test_new_by_default_and_newest_first(self):
        first = Feedback.objects.create(author=self.user, category="bug", message="A")
        second = Feedback.objects.create(author=self.user, category="idea", message="B")
        self.assertEqual(first.status, Feedback.Status.NEW)
        self.assertEqual(list(Feedback.objects.all()), [second, first])

    def test_kept_when_the_author_is_deleted(self):
        feedback = Feedback.objects.create(author=self.user, category="other", message="C")
        self.user.delete()
        feedback.refresh_from_db()
        self.assertIsNone(feedback.author)

    def test_readable_label(self):
        feedback = Feedback(category="idea", message="Un mode sombre plus contrasté")
        self.assertEqual(str(feedback), "Idée — Un mode sombre plus contrasté")
