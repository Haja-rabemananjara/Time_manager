import pytest

from apps.authentication.devices import device_label

CHROME_WINDOWS = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)
EDGE_WINDOWS = CHROME_WINDOWS + " Edg/131.0"
SAFARI_IPHONE = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
)
FIREFOX_ANDROID = "Mozilla/5.0 (Android 15; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0"
FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0"
SAFARI_MAC = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/18.0 Safari/605.1.15"
)


@pytest.mark.parametrize(
    ("agent", "label"),
    [
        (CHROME_WINDOWS, "Chrome sur Windows"),
        (EDGE_WINDOWS, "Edge sur Windows"),
        (SAFARI_IPHONE, "Safari sur iPhone"),
        (FIREFOX_ANDROID, "Firefox sur Android"),
        (FIREFOX_LINUX, "Firefox sur Linux"),
        (SAFARI_MAC, "Safari sur macOS"),
        ("okhttp/4.12 (Android)", "Android"),
        ("Firefox/133.0", "Firefox"),
        ("curl/8.0", "Appareil inconnu"),
        ("", "Appareil inconnu"),
        (None, "Appareil inconnu"),
    ],
)
def test_device_label(agent, label):
    assert device_label(agent) == label
