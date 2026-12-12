from datetime import datetime, timezone
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, status
from . import config
from .security import verify_internal_service_token
from .services.ocr_engine import get_tesseract_status
from .services.processor import process_document_bytes

app = FastAPI(
    title="SpecPilot Document Extraction & OCR Service",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


@app.get("/health")
def health_check():
    ocr_status = get_tesseract_status()
    return {
        "status": "ok",
        "service": "specpilot-ai-document-processor",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "tesseract": ocr_status,
        "limits": {
            "maxFileSizeMB": config.MAX_FILE_SIZE_MB,
            "maxPdfPages": config.MAX_PDF_PAGES,
            "maxExcelSheets": config.MAX_EXCEL_SHEETS,
            "maxExcelRowsPerSheet": config.MAX_EXCEL_ROWS_PER_SHEET,
            "maxImageDimension": config.MAX_IMAGE_DIMENSION,
            "pdfOcrDpi": config.PDF_OCR_DPI,
            "lowConfidenceThreshold": config.OCR_LOW_CONFIDENCE_THRESHOLD,
        },
    }


@app.post("/internal/extract", dependencies=[Depends(verify_internal_service_token)])
async def extract_document(
    file: UploadFile = File(...),
    documentId: str = Form(""),
    projectId: str = Form(""),
):
    filename = file.filename or "document"
    try:
        # Read bounded upload payload safely into memory (no uncleaned temp files left behind)
        data = await file.read(config.MAX_FILE_SIZE_BYTES + 1)
    finally:
        await file.close()

    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "EMPTY_FILE", "message": "Uploaded file is empty."},
        )

    if len(data) > config.MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail={
                "code": "FILE_TOO_LARGE",
                "message": f"File exceeds processing limit of {config.MAX_FILE_SIZE_MB} MB.",
            },
        )

    try:
        result = process_document_bytes(filename=filename, file_bytes=data)
        result["documentId"] = documentId
        result["projectId"] = projectId
        result["processedAt"] = datetime.now(timezone.utc).isoformat()
        return result
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "EXTRACTION_VALIDATION_FAILED", "message": str(exc)},
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "OCR_ENGINE_UNAVAILABLE", "message": str(exc)},
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={
                "code": "EXTRACTION_FAILED",
                "message": "Document processing failed unexpectedly.",
            },
        ) from exc
