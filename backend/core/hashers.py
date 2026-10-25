from django.contrib.auth.hashers import Argon2PasswordHasher


class OwaspArgon2PasswordHasher(Argon2PasswordHasher):
    """Argon2id aux paramètres recommandés par l'OWASP : 19 Mio, 2 passes, 1 fil.

    Les réglages par défaut de Django (100 Mio, 8 fils) coûtent environ 2 s
    par connexion dans notre conteneur et saturent la mémoire dès quelques
    dizaines de connexions simultanées. Même nom d'algorithme ("argon2") :
    les anciens hachages restent valides et sont recalculés à la connexion.
    """

    time_cost = 2
    memory_cost = 19456
    parallelism = 1
