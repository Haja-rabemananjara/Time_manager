from django.test import TestCase

from apps.feedback.models import Feedback
from apps.feedback.services import excerpt, tell_admins
from apps.notifications.models import Notification
from apps.users.tests.factories import AdminFactory, ManagerFactory, UserFactory


class ExcerptTests(TestCase):
    def test_short_message_is_kept_on_one_line(self):
        self.assertEqual(excerpt("Un export\n  PDF"), "Un export PDF")

    def test_long_message_is_cut_on_a_word(self):
        text = "mot " * 40
        cut = excerpt(text)
        self.assertTrue(cut.endswith("mot…"))
        self.assertLessEqual(len(cut), 81)


class TellAdminsTests(TestCase):
    def setUp(self):
        self.admin = AdminFactory()
        self.author = UserFactory(first_name="Ana", last_name="Lopez")

    def test_every_active_admin_gets_it_in_the_bell(self):
        other = AdminFactory()
        AdminFactory(is_active=False)
        ManagerFactory()
        feedback = Feedback.objects.create(
            author=self.author, category="idea", message="Un export PDF"
        )
        tell_admins(feedback)

        sent = Notification.objects.filter(type="feedback_received")
        self.assertEqual({n.user for n in sent}, {self.admin, other})
        note = sent.get(user=self.admin)
        self.assertEqual(note.title, "Nouvel avis : Idée")
        self.assertEqual(note.body, "Ana Lopez a écrit : « Un export PDF »")
        self.assertEqual(note.channels, ["in_app"])

    def test_an_admin_author_is_not_told_about_their_own_remark(self):
        feedback = Feedback.objects.create(author=self.admin, category="bug", message="x")
        tell_admins(feedback)
        self.assertFalse(Notification.objects.filter(user=self.admin).exists())

    def test_a_remark_without_author(self):
        feedback = Feedback.objects.create(author=None, category="other", message="Merci")
        tell_admins(feedback)
        self.assertEqual(
            Notification.objects.get(user=self.admin).body, "Un utilisateur a écrit : « Merci »"
        )

    def test_sent_once_per_remark(self):
        feedback = Feedback.objects.create(author=self.author, category="bug", message="x")
        tell_admins(feedback)
        tell_admins(feedback)
        self.assertEqual(Notification.objects.filter(user=self.admin).count(), 1)
