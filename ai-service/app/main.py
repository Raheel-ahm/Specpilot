from contextlib import asynccontextmanager
from datetime import datetime, timezone
from fastapi import Depends, FastAPI, HTTPException, status
from pydantic import BaseModel, Field
from . import config
from .security import verify_internal_service_token
from .services.duplicate_detector import detect_duplicates_in_project
from .services.nlp_model import get_spacy_status, load_spacy_model
from .services.nlp_pipeline import analyze_extracted_document, analyze_single_sentence


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load spaCy English model ONCE at service startup (never reloaded per request)
    load_spacy_model()
    try:
        yield
    finally:
        from .ml import quantized
        quantized.close()


app = FastAPI(
    title="SpecPilot AI Models & spaCy NLP Service",
    version="1.2.0",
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
    spacy_status = get_spacy_status()
    return {
        "status": "ok",
        "service": "specpilot-ai-models",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "spacy": spacy_status,
        "limits": {
            "nlpDuplicateThreshold": config.NLP_DUPLICATE_THRESHOLD,
        },
    }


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


# ---------------------------------------------------------------------------
# Local SpecPilot AI Model Routers (Qwen consultation + future ML modules)
# ---------------------------------------------------------------------------
from app.routers import consultation, nlp, validation, uml, stories, testcases  # noqa: E402

app.include_router(consultation.router, prefix="/ai/consultation", tags=["consultation"],
                   dependencies=[Depends(verify_internal_service_token)])
app.include_router(nlp.router, prefix="/nlp", tags=["nlp"])
app.include_router(validation.router, prefix="/validation", tags=["validation"])
app.include_router(uml.router, prefix="/uml", tags=["uml"])
app.include_router(stories.router, prefix="/stories", tags=["stories"])
app.include_router(testcases.router, prefix="/testcases", tags=["testcases"])
