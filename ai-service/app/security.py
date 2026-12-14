import hmac
from fastapi import Header, HTTPException, status
from . import config


def verify_internal_service_token(
    x_internal_service_token: str | None = Header(default=None, alias="X-Internal-Service-Token"),
) -> None:
    expected = config.AI_SERVICE_SECRET
    if not expected or len(expected) < 24:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "SERVICE_MISCONFIGURED",
                "message": "Internal AI model service authentication is not configured.",
            },
        )
    if not x_internal_service_token or not hmac.compare_digest(
        x_internal_service_token.encode("utf-8"),
        expected.encode("utf-8"),
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "UNAUTHORIZED_INTERNAL_REQUEST",
                "message": "Unauthorized internal AI model service request.",
            },
        )
