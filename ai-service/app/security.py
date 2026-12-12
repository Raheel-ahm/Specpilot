import hmac
import io
import zipfile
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
                "message": "Internal document processing authentication is not configured.",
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
                "message": "Unauthorized internal document processing request.",
            },
        )


def validate_zip_archive_safety(data: bytes, label: str = "document") -> None:
    """Protect against zip bombs, path traversal entries, and corrupt archives in DOCX/XLSX."""
    try:
        with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
            infos = zf.infolist()
            if len(infos) > config.MAX_ZIP_ENTRIES:
                raise ValueError(f"Archive contains too many entries ({len(infos)}).")

            total_uncompressed = 0
            for info in infos:
                # Guard against zip slip paths
                normalized = info.filename.replace("\\", "/")
                if normalized.startswith("/") or ".." in normalized.split("/"):
                    raise ValueError(f"Unsafe archive entry detected in {label}.")

                total_uncompressed += max(info.file_size, 0)
                if total_uncompressed > config.MAX_ZIP_UNCOMPRESSED_BYTES:
                    raise ValueError(
                        f"Compressed {label} exceeds maximum safe uncompressed size limit."
                    )

                if info.compress_size > 0 and info.file_size / info.compress_size > 150 and info.file_size > 10_000_000:
                    raise ValueError(f"Suspicious compression ratio detected in {label}.")
    except zipfile.BadZipFile as exc:
        raise ValueError(f"The uploaded {label} file is corrupted or not a valid Office Open XML archive.") from exc
