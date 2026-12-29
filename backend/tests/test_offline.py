import socket
import urllib.request

import pytest

from conftest import NetworkAccessBlocked


def test_internet_is_out_of_reach():
    with pytest.raises(NetworkAccessBlocked):
        urllib.request.urlopen("https://login.microsoftonline.com", timeout=1)


def test_local_services_stay_reachable():
    assert socket.getaddrinfo("localhost", 5432)
