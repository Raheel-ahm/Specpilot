"""7.10 Model 3 test cases"""
from fastapi import APIRouter

router = APIRouter()


@router.get("/")
def index():
    return {"module": "testcases", "message": "TODO"}
