# pyright: reportAttributeAccessIssue=false

import threading

from django.db import connection
from django.test import TransactionTestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from apps.clocks.models import Clock
from apps.users.tests.factories import UserFactory


class ClockInConcurrencyTests(TransactionTestCase):
    def test_concurrent_clock_ins_create_a_single_clock(self):
        user = UserFactory()
        url = reverse("clock-in")
        thread_count = 5
        barrier = threading.Barrier(thread_count)
        statuses: list[int] = []
        lock = threading.Lock()

        def hit():
            client = APIClient()
            client.force_authenticate(user)
            barrier.wait()
            response = client.post(url, {"work_mode": "office"}, format="json")
            with lock:
                statuses.append(response.status_code)
            connection.close()

        threads = [threading.Thread(target=hit) for _ in range(thread_count)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        self.assertEqual(Clock.objects.filter(user=user).count(), 1)
        self.assertEqual(statuses.count(status.HTTP_201_CREATED), 1)
        self.assertEqual(statuses.count(status.HTTP_200_OK), thread_count - 1)
