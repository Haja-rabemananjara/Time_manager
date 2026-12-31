from typing import cast

from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django_ratelimit.decorators import ratelimit
from drf_spectacular.utils import OpenApiExample, extend_schema
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from . import mfa, microsoft
from .password_reset import reset_password, send_reset_link
from .serializers import (
    ChangePasswordSerializer,
    ClosedCountSerializer,
    ForgotPasswordSerializer,
    LoginSerializer,
    LogoutSerializer,
    MfaCodeSerializer,
    MfaDisableSerializer,
    MfaSetupSerializer,
    MfaStatusSerializer,
    MfaVerifySerializer,
    MicrosoftLoginSerializer,
    RecoveryCodesSerializer,
    RefreshSerializer,
    ResetPasswordSerializer,
    SessionSerializer,
)
from .services import change_password
from .sessions import close, close_others, open_session, open_sessions


def login_ratelimit_key(group, request):
    """Rate limiting key : (IP + email). We block this specific pair,
    not the entire IP or the email alone."""
    ip = request.META.get("REMOTE_ADDR", "")
    email = request.data.get("email", "")
    return f"{ip}:{email}"


@method_decorator(
    ratelimit(key=login_ratelimit_key, rate="5/10m", method="POST", block=False),
    name="post",
)
class LoginView(TokenObtainPairView):
    """
    POST email + password -> return a pair {access, refresh}.
    Rate limited: 5 attempts / 10 min per (IP + email) -> 429.
    """

    serializer_class = LoginSerializer

    @extend_schema(
        tags=["Auth"],
        summary="Connexion (email + mot de passe)",
        description=(
            "Retourne une paire de tokens JWT {access, refresh}. "
            "Si la double authentification est active, retourne à la place "
            "{mfa_required: true, mfa_token}, à échanger sur /auth/mfa/verify. "
            "Limité à 5 tentatives par 10 minutes pour chaque couple (IP + email) : "
            "au-delà, la réponse est 429."
        ),
        auth=[],
        responses={200: LoginSerializer, 400: None, 401: None, 429: None},
        examples=[
            OpenApiExample(
                "Connexion",
                value={"email": "chaymae@primebank.com", "password": "MotDePasse123!"},
                request_only=True,
            )
        ],
    )
    def post(self, request, *args, **kwargs):
        was_limited = getattr(request, "limited", False)
        if was_limited:
            return Response(
                {"detail": "Too many login attempts. Try again later.", "code": "ratelimited"},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        return super().post(request, *args, **kwargs)


class MicrosoftLoginView(APIView):
    """POST id_token -> the same {access, refresh} pair as the email login."""

    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = MicrosoftLoginSerializer

    def get_authenticate_header(self, request):
        # Without it DRF turns the 401 of a refused account into a 403.
        return 'Bearer realm="api"'

    @extend_schema(
        tags=["Auth"],
        summary="Connexion Microsoft",
        description=(
            "Échange l'id_token obtenu auprès de Microsoft Entra ID contre une paire "
            "de tokens JWT. Seul un compte PrimeBank actif avec le même e-mail est "
            "accepté ; sinon la réponse est 401. 503 si la connexion Microsoft "
            "n'est pas configurée ou si Microsoft ne répond pas."
        ),
        auth=[],
        request=MicrosoftLoginSerializer,
        responses={200: MicrosoftLoginSerializer, 400: None, 401: None, 503: None},
    )
    def post(self, request):
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = cast("dict[str, str]", serializer.validated_data)
        user = microsoft.user_for(microsoft.verify_id_token(data["id_token"]))
        refresh = open_session(user, request)
        return Response({"access": str(refresh.access_token), "refresh": str(refresh)})


class RefreshView(TokenRefreshView):
    """POST refresh -> a new pair, unless this device's session was closed."""

    serializer_class = RefreshSerializer


class LogoutView(APIView):
    """
    POST refresh -> blacklist this refresh.
    The user is logged out.
    """

    permission_classes = [IsAuthenticated]
    serializer_class = LogoutSerializer

    @extend_schema(
        tags=["Auth"],
        summary="Déconnexion",
        description="Invalide (blacklist) le refresh token fourni. L'utilisateur est déconnecté.",
        request=LogoutSerializer,
        responses={205: None, 400: None, 401: None},
        examples=[
            OpenApiExample(
                "Déconnexion",
                value={"refresh": "<refresh_token>"},
                request_only=True,
            )
        ],
    )
    def post(self, request):
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = cast("dict[str, str]", serializer.validated_data)
        refresh = data["refresh"]

        try:
            token = RefreshToken(refresh)  # pyright: ignore[reportArgumentType]
            token.blacklist()
        except TokenError:
            raise ValidationError("Invalid or expired token.")
        close(token.get("sid"))

        return Response(status=status.HTTP_205_RESET_CONTENT)


class ChangePasswordView(APIView):
    """POST old_password + new_password -> change the connected user password"""

    permission_classes = [IsAuthenticated]
    serializer_class = ChangePasswordSerializer

    @extend_schema(
        tags=["Auth"],
        summary="Changer mon mot de passe",
        description=(
            "Change le mot de passe. L'ancien est requis pour valider. "
            "Les autres appareils sont déconnectés, celui-ci reste connecté."
        ),
        request=ChangePasswordSerializer,
        responses={204: None, 400: None, 401: None},
        examples=[
            OpenApiExample(
                "Changement de mot de passe",
                value={
                    "old_password": "AncienMotDePasse123!",
                    "new_password": "NouveauMotDePasse456!",
                },
                request_only=True,
            )
        ],
    )
    def post(self, request):
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = cast("dict[str, str]", serializer.validated_data)

        change_password(
            user=request.user,
            old_password=data["old_password"],
            new_password=data["new_password"],
            sid=_sid(request),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


def forgot_password_ratelimit_key(group, request):
    """Rate limiting key: the address, so nobody can flood a mailbox."""
    return str(request.data.get("email", "")).strip().lower()


@method_decorator(
    ratelimit(key=forgot_password_ratelimit_key, rate="3/h", method="POST", block=False),
    name="post",
)
class ForgotPasswordView(APIView):
    """POST email -> a link by e-mail, if an account has this address."""

    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = ForgotPasswordSerializer

    @extend_schema(
        tags=["Auth"],
        summary="Mot de passe oublié : demander un lien",
        description=(
            "Envoie par e-mail un lien à usage unique, valable 30 minutes. La réponse "
            "est la même si aucun compte n'a cette adresse. 429 après 3 demandes "
            "en une heure pour la même adresse."
        ),
        auth=[],
        request=ForgotPasswordSerializer,
        responses={204: None, 400: None, 429: None},
    )
    def post(self, request):
        if getattr(request, "limited", False):
            return Response(
                {"detail": "Too many requests. Try again later.", "code": "ratelimited"},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        send_reset_link(serializer.validated_data["email"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class ResetPasswordView(APIView):
    """POST uid + token + new_password -> the password chosen from the link."""

    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = ResetPasswordSerializer

    @extend_schema(
        tags=["Auth"],
        summary="Mot de passe oublié : choisir le nouveau",
        description=(
            "Change le mot de passe avec le lien reçu par e-mail et déconnecte tous les "
            "appareils. 400 avec le code `invalid_link` si le lien a expiré ou déjà servi."
        ),
        auth=[],
        request=ResetPasswordSerializer,
        responses={204: None, 400: None},
    )
    def post(self, request):
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        reset_password(**serializer.validated_data)
        return Response(status=status.HTTP_204_NO_CONTENT)

    
def _sid(request) -> str | None:
    """The session of the device making the request."""
    return request.auth.get("sid") if request.auth else None


@extend_schema(tags=["Auth"])
class SessionListView(APIView):
    serializer_class = SessionSerializer

    @extend_schema(
        summary="Mes appareils connectés",
        description="Les sessions ouvertes du compte ; `current` marque cet appareil.",
        responses=SessionSerializer(many=True),
    )
    def get(self, request):
        sessions = open_sessions(request.user)
        data = SessionSerializer(sessions, many=True, context={"sid": _sid(request)}).data
        return Response(data)


@extend_schema(tags=["Auth"])
class SessionDetailView(APIView):
    serializer_class = None

    @extend_schema(
        summary="Déconnecter un appareil",
        description="Ferme une de mes sessions : cet appareil devra se reconnecter.",
        responses={204: None, 404: None},
    )
    def delete(self, request, pk):
        session = get_object_or_404(open_sessions(request.user), pk=pk)
        close(str(session.id))
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=["Auth"])
class OtherSessionsView(APIView):
    serializer_class = ClosedCountSerializer

    @extend_schema(
        summary="Déconnecter les autres appareils",
        description="Ferme toutes mes sessions sauf celle de cet appareil.",
        responses=ClosedCountSerializer,
    )
    def delete(self, request):
        return Response({"closed": close_others(request.user, keep=_sid(request))})


def mfa_ratelimit_key(group, request):
    """Rate limiting key: the user of the step token, or the token itself."""
    token = str(request.data.get("mfa_token", ""))
    return mfa.login_token_uid(token) or token


@method_decorator(
    ratelimit(key=mfa_ratelimit_key, rate="5/10m", method="POST", block=False),
    name="post",
)
class MfaVerifyView(APIView):
    """POST mfa_token + code -> the {access, refresh} pair, second step of the login."""

    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = MfaVerifySerializer

    def get_authenticate_header(self, request):
        return 'Bearer realm="api"'

    @extend_schema(
        tags=["Auth"],
        summary="Connexion : code de double authentification",
        description=(
            "Deuxième étape de la connexion par mot de passe. Le code vient de "
            "l'application d'authentification, ou est un code de secours. "
            "401 si le code ou l'étape est invalide, 429 après 5 essais en 10 minutes."
        ),
        auth=[],
        request=MfaVerifySerializer,
        responses={200: MfaVerifySerializer, 400: None, 401: None, 429: None},
    )
    def post(self, request):
        if getattr(request, "limited", False):
            return Response(
                {"detail": "Too many attempts. Try again later.", "code": "ratelimited"},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = cast("dict[str, str]", serializer.validated_data)
        user = mfa.user_for_login_token(data["mfa_token"])
        if not mfa.check_code(user, data["code"]):
            raise mfa.LoginTokenInvalid(mfa.INVALID_CODE)
        refresh = open_session(user, request)
        return Response({"access": str(refresh.access_token), "refresh": str(refresh)})


@extend_schema(tags=["Auth"])
class MfaStatusView(APIView):
    serializer_class = MfaStatusSerializer

    @extend_schema(summary="État de ma double authentification")
    def get(self, request):
        return Response(
            {
                "enabled": mfa.is_enabled(request.user),
                "recovery_codes_left": mfa.recovery_codes_left(request.user),
            }
        )


@extend_schema(tags=["Auth"])
class MfaSetupView(APIView):
    serializer_class = MfaSetupSerializer

    @extend_schema(
        summary="Démarrer l'activation de la double authentification",
        description=(
            "Retourne l'adresse otpauth à afficher en QR code. Rien n'est actif avant /confirm."
        ),
        request=None,
        responses={200: MfaSetupSerializer, 400: None},
    )
    def post(self, request):
        return Response({"otpauth_uri": mfa.start_setup(request.user)})


@extend_schema(tags=["Auth"])
class MfaConfirmView(APIView):
    serializer_class = MfaCodeSerializer

    @extend_schema(
        summary="Confirmer l'activation avec un premier code",
        description=(
            "Active la double authentification et retourne 8 codes de secours, "
            "montrés une seule fois."
        ),
        request=MfaCodeSerializer,
        responses={200: RecoveryCodesSerializer, 400: None},
    )
    def post(self, request):
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        codes = mfa.confirm_setup(request.user, serializer.validated_data["code"])
        return Response({"recovery_codes": codes})


@extend_schema(tags=["Auth"])
class MfaRecoveryCodesView(APIView):
    serializer_class = MfaCodeSerializer

    @extend_schema(
        summary="Remplacer mes codes de secours",
        description="Demande un code valide. Les anciens codes ne marchent plus.",
        request=MfaCodeSerializer,
        responses={200: RecoveryCodesSerializer, 400: None},
    )
    def post(self, request):
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        codes = mfa.regenerate_recovery_codes(request.user, serializer.validated_data["code"])
        return Response({"recovery_codes": codes})


@extend_schema(tags=["Auth"])
class MfaDisableView(APIView):
    serializer_class = MfaDisableSerializer

    @extend_schema(
        summary="Désactiver la double authentification",
        description="Demande le mot de passe et un code (de l'application ou de secours).",
        request=MfaDisableSerializer,
        responses={204: None, 400: None},
    )
    def post(self, request):
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = cast("dict[str, str]", serializer.validated_data)
        mfa.disable(request.user, data["password"], data["code"])
        return Response(status=status.HTTP_204_NO_CONTENT)
