"""7.5 IEEE 830 compliance + quality score"""
from fastapi import APIRouter

router = APIRouter()


@router.get("/")
def index():
    return {"module": "validation", "message": "TODO"}
