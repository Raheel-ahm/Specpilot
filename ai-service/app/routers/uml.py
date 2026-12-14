"""7.8 Model 4 PlantUML"""
from fastapi import APIRouter

router = APIRouter()


@router.get("/")
def index():
    return {"module": "uml", "message": "TODO"}
