"""Internal text consultation endpoint."""
import logging
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from pydantic import AfterValidator, BaseModel, Field, StringConstraints
from app.ml.qwen import Busy, generate

router = APIRouter()



def reject_control_tokens(text: str) -> str:
    if "<|" in text:
        raise ValueError("Reserved chat delimiter")
    return text


Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1,
                                        max_length=2000), AfterValidator(reject_control_tokens)]


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: Text


class Consultation(BaseModel):
    project: Text | None = None
    message: Text
    history: list[Turn] = Field(default_factory=list, max_length=12)


@router.post("/question")
def question(request: Consultation):
    try:
        return {"reply": generate([t.model_dump() for t in request.history], request.message, request.project)}
    except Busy:
        raise HTTPException(503, "Model busy. Retry shortly.")
    except OverflowError:
        raise HTTPException(422, "Please shorten your message.")
    except Exception:
        logging.exception("Consultation inference failed")
        raise HTTPException(503, "Consultation unavailable.")
