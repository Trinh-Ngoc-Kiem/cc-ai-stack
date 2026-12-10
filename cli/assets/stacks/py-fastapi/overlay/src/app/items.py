"""Sample resource showing the layers. Replace it with the first real feature."""

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import Item

router = APIRouter(prefix="/items")
SessionDep = Annotated[Session, Depends(get_session)]


class CreateItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Annotated[
        str,
        StringConstraints(
            strict=True,
            strip_whitespace=True,
            min_length=1,
            max_length=200,
            pattern=r"^[^\x00]*$",
        ),
    ]


class ItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    created_at: datetime = Field(serialization_alias="createdAt")

    @field_validator("created_at")
    @classmethod
    def as_utc(cls, value: datetime) -> datetime:
        """The column has no time zone and holds UTC."""
        return value.replace(tzinfo=UTC)


@router.get("", response_model=list[ItemOut])
def list_items(session: SessionDep) -> Sequence[Item]:
    return session.scalars(select(Item).order_by(Item.id.desc()).limit(50)).all()


@router.post("", response_model=ItemOut, status_code=201)
def create_item(body: CreateItem, session: SessionDep) -> Item:
    item = Item(title=body.title)
    session.add(item)
    session.commit()
    return item
