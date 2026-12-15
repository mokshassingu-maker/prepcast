from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import date

from fastapi import FastAPI, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import config, db
from .engine import Engine

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


class CloseoutEntry(BaseModel):
    item_id: int
    prepared: int = Field(ge=0)
    leftover: int = Field(ge=0)
    donatable: bool = False
    ran_out: bool = False


class NewItem(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    category: str = Field(pattern="^(entree|vegetarian|soup|side|salad|dessert|other)$")
    portion_kg: float = Field(gt=0, le=2)
    cost_per_serving: float = Field(ge=0, le=50)
    pan_size: int = Field(ge=2, le=200)
    hold: str = Field(pattern="^(hot|cold|ambient)$")
    similar_to: int
    popularity: float = Field(1.0, ge=0.2, le=3)


class MenuChange(BaseModel):
    date: date
    item_id: int


class Location(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    label: str = Field("", max_length=120)


class CloseoutRequest(BaseModel):
    date: date
    entries: list[CloseoutEntry] = Field(min_length=1)
    ready_hour: float = Field(14.5, ge=0, le=23.5)


def create_app(engine: Engine | None = None, warm: bool = True) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if not hasattr(app.state, "engine"):
            app.state.engine = Engine(db.connect())
        if warm:
            app.state.engine.start_training()
            app.state.engine.backtest(8, config.DEFAULT_SHORTAGE_COST_MULTIPLIER)
        yield

    app = FastAPI(title="PrepCast", version="1.0.0", lifespan=lifespan)
    if engine is not None:
        app.state.engine = engine

    def eng(request: Request) -> Engine:
        return request.app.state.engine

    @app.exception_handler(KeyError)
    async def not_found(_: Request, exc: KeyError):
        return JSONResponse(
            status_code=404, content={"detail": str(exc.args[0]) if exc.args else "Not found"}
        )

    @app.exception_handler(ValueError)
    async def bad_request(_: Request, exc: ValueError):
        return JSONResponse(status_code=400, content={"detail": str(exc)})

    @app.get("/api/health")
    def health():
        return {"ok": True}

    @app.get("/api/overview")
    def overview(request: Request):
        return eng(request).overview()

    @app.get("/api/days")
    def days(request: Request, limit: int = Query(14, ge=1, le=60)):
        return eng(request).upcoming_days(limit)

    @app.get("/api/plan")
    def plan(
        request: Request,
        day: date = Query(..., alias="date"),
        shortage: float = Query(config.DEFAULT_SHORTAGE_COST_MULTIPLIER, gt=0, le=20),
        service_level: float | None = Query(None, gt=0, lt=1),
        temp_c: float | None = Query(None, ge=-40, le=50),
        rain: bool | None = None,
    ):
        return eng(request).plan(day, shortage, service_level, temp_c, rain)

    @app.get("/api/items")
    def items(request: Request):
        return eng(request).items()

    @app.post("/api/items", status_code=201)
    def add_item(request: Request, body: NewItem):
        return eng(request).add_item(body.model_dump())

    @app.post("/api/menu", status_code=204)
    def add_to_menu(request: Request, body: MenuChange):
        eng(request).add_to_menu(body.date, body.item_id)

    @app.delete("/api/menu", status_code=204)
    def remove_from_menu(request: Request, day: date = Query(..., alias="date"), item_id: int = Query(...)):
        eng(request).remove_from_menu(day, item_id)

    @app.get("/api/backtest")
    def backtest(
        request: Request,
        weeks: int = Query(8, ge=2, le=26),
        shortage: float = Query(config.DEFAULT_SHORTAGE_COST_MULTIPLIER, gt=0, le=20),
    ):
        result = eng(request).backtest(weeks, shortage)
        if result is None:
            return JSONResponse(status_code=202, content={"status": "running"})
        return {"status": "ready", **result}

    @app.post("/api/closeout")
    def closeout(request: Request, body: CloseoutRequest):
        return eng(request).closeout(body.date, [e.model_dump() for e in body.entries], body.ready_hour)

    @app.post("/api/rescues/{day}/replan")
    def replan(request: Request, day: date):
        return eng(request).replan(day)

    @app.get("/api/rescues")
    def rescues(request: Request):
        return eng(request).rescues()

    @app.get("/api/location")
    def get_location(request: Request):
        return eng(request).location()

    @app.put("/api/location")
    def set_location(request: Request, body: Location):
        return eng(request).set_location(body.lat, body.lon, body.label)

    @app.get("/api/log")
    def kitchen_log(request: Request):
        return eng(request).kitchen_log()

    @app.get("/api/impact")
    def impact(request: Request):
        return eng(request).impact()

    @app.post("/api/import")
    async def import_csv(request: Request, file: UploadFile):
        raw = await file.read()
        if len(raw) > 5_000_000:
            raise HTTPException(413, "CSV too large (5 MB max)")
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise HTTPException(400, "CSV must be UTF-8") from exc
        return eng(request).import_csv(text)

    if config.STATIC_DIR.exists():
        app.mount("/assets", StaticFiles(directory=config.STATIC_DIR / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            candidate = (config.STATIC_DIR / path).resolve()
            if path and candidate.is_file() and config.STATIC_DIR.resolve() in candidate.parents:
                return FileResponse(candidate)
            return FileResponse(config.STATIC_DIR / "index.html")

    return app


app = create_app()
