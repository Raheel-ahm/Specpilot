"""7.4 spaCy split, TF-IDF duplicates, vague words, Model 2"""
from fastapi import APIRouter

router = APIRouter()


@router.get("/")
def index():
    return {"module": "nlp", "message": "TODO"}
