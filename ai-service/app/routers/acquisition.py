"""7.3 OCR / text extraction"""
from fastapi import APIRouter

router = APIRouter()


@router.get("/")
def index():
    return {"module": "acquisition", "message": "TODO"}
