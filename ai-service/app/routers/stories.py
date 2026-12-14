"""7.9 Model 2 user stories"""
from fastapi import APIRouter

router = APIRouter()


@router.get("/")
def index():
    return {"module": "stories", "message": "TODO"}
