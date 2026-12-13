from contextlib import asynccontextmanager
from datetime import datetime, timezone
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from . import config
from .security import verify_internal_service_token
from .services.duplicate_detector import detect_duplicates_in_project
from .services.nlp_model import get_spacy_status, load_spacy_model
from .services.nlp_pipeline import analyze_extracted_document, analyze_single_sentence
from .services.ocr_engine import get_tesseract_status
from .services.processor import process_document_bytes


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load spaCy English model ONCE at service startup (never reloaded per request)
    load_spacy_model()
    yield


app = FastAPI(
    title="SpecPilot Document Extraction, OCR & spaCy NLP Service",
    version="1.1.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
    lifespan=lifespan,
)


class ExtractionSectionInput(BaseModel):
    pageNumber: int = 1
    sheetName: str = ""
    sourceRef: str = ""
    extractionMethod: str = ""
    cleanedText: str = ""
    lowConfidence: bool = False
    ocrConfidence: float | None = None


class AnalyzeDocumentRequest(BaseModel):
    documentId: str = ""
    projectId: str = ""
    extractionMethod: str = ""
    cleanedText: str = ""
    sections: list[ExtractionSectionInput] = Field(default_factory=list)


class AnalyzeSentenceRequest(BaseModel):
    sentence: str
    lowConfidenceOcr: bool = False
    sourceRef: str = ""
    pageNumber: int = 1


class DuplicateCandidateInput(BaseModel):
    id: str
    candidateCode: str = ""
    documentId: str = ""
    text: str
    actor: str | None = None


class DetectDuplicatesRequest(BaseModel):
    projectId: str = ""
    threshold: float | None = None
    candidates: list[DuplicateCandidateInput] = Field(default_factory=list)


@app.get("/health")
def health_check():
    ocr_status = get_tesseract_status()
    spacy_status = get_spacy_status()
    return {
        "status": "ok",
        "service": "specpilot-ai-document-processor",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "tesseract": ocr_status,
        "spacy": spacy_status,
        "limits": {
            "maxFileSizeMB": config.MAX_FILE_SIZE_MB,
            "maxPdfPages": config.MAX_PDF_PAGES,
            "maxExcelSheets": config.MAX_EXCEL_SHEETS,
            "maxExcelRowsPerSheet": config.MAX_EXCEL_ROWS_PER_SHEET,
            "maxImageDimension": config.MAX_IMAGE_DIMENSION,
            "pdfOcrDpi": config.PDF_OCR_DPI,
            "lowConfidenceThreshold": config.OCR_LOW_CONFIDENCE_THRESHOLD,
            "nlpDuplicateThreshold": config.NLP_DUPLICATE_THRESHOLD,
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


@app.post("/internal/nlp/analyze-document", dependencies=[Depends(verify_internal_service_token)])
def analyze_document_nlp(payload: AnalyzeDocumentRequest):
    try:
        sections_data = [s.model_dump() for s in payload.sections]
        result = analyze_extracted_document(
            sections=sections_data,
            cleaned_text=payload.cleanedText,
            extraction_method=payload.extractionMethod,
        )
        return {
            "success": True,
            "documentId": payload.documentId,
            "projectId": payload.projectId,
            "spacyModel": config.SPACY_MODEL,
            "processedAt": datetime.now(timezone.utc).isoformat(),
            **result,
        }
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "SPACY_MODEL_UNAVAILABLE", "message": str(exc)},
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"code": "NLP_ANALYSIS_FAILED", "message": "spaCy NLP analysis failed unexpectedly."},
        ) from exc


@app.post("/internal/nlp/analyze-sentence", dependencies=[Depends(verify_internal_service_token)])
def analyze_sentence_nlp(payload: AnalyzeSentenceRequest):
    if not payload.sentence or not payload.sentence.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "EMPTY_SENTENCE", "message": "Requirement text is required."},
        )
    try:
        result = analyze_single_sentence(
            payload.sentence.strip(),
            low_confidence_ocr=payload.lowConfidenceOcr,
            source_meta={"sourceRef": payload.sourceRef, "pageNumber": payload.pageNumber},
        )
        return {"success": True, "analysis": result}
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "SPACY_MODEL_UNAVAILABLE", "message": str(exc)},
        ) from exc


@app.post("/internal/nlp/detect-duplicates", dependencies=[Depends(verify_internal_service_token)])
def detect_duplicates_nlp(payload: DetectDuplicatesRequest):
    try:
        items = [c.model_dump() for c in payload.candidates]
        result = detect_duplicates_in_project(items, threshold=payload.threshold)
        return {
            "success": True,
            "projectId": payload.projectId,
            "detectedAt": datetime.now(timezone.utc).isoformat(),
            **result,
        }
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"code": "DUPLICATE_DETECTION_FAILED", "message": "Duplicate detection failed unexpectedly."},
        ) from exc
