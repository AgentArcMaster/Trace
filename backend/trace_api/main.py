"""Run locally with python -m uvicorn trace_api.main:app."""

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, FastAPI, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__
from .demo import demo
from .flow import TraceTooLarge
from .investigate import check_receipt, investigate
from .network import SHARED
from .models import Case, CaseSummary, Evidence, Identifier, Ledger, Receipt
from .store import Store


def create_app(database: Path | None = None) -> FastAPI:
    store = Store(database or Path(os.getenv("TRACE_DB", "data/trace.sqlite3")))

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        store.init()
        yield

    app = FastAPI(
        title="TRACE",
        version=__version__,
        description="Synthetic financial investigations for local development. All amounts are INR paise.",
        lifespan=lifespan,
    )
    api = APIRouter(prefix="/api/v1")

    @app.middleware("http")
    async def protect_case_responses(request: Request, call_next):
        response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        # Avoid reflecting the complete ledger on a model-level validation error.
        issues = [
            {key: issue[key] for key in ("loc", "msg", "type")}
            for issue in exc.errors()[:20]
        ]
        return JSONResponse(status_code=422, content={"detail": issues})

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "version": __version__}

    @api.get("/demo", tags=["Demo"])
    def example(late_credit: bool = False, example: Literal["tea", "relay", "payroll"] = "tea") -> Ledger:
        """Return a deterministic request body for POST /api/v1/cases."""
        if example != "tea":
            return Ledger.model_validate_json((SHARED / f"{example}.json").read_bytes())
        return demo(late_credit=late_credit)

    @api.post("/analyse", tags=["Investigations"])
    def analyse(ledger: Ledger) -> Case:
        """Calculate a what-if result without changing the case database."""
        try:
            return investigate(ledger)
        except TraceTooLarge as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

    @api.post("/cases", status_code=201, tags=["Investigations"])
    def create_case(ledger: Ledger) -> Case:
        """Analyse a complete synthetic ledger and save the resulting snapshot."""
        case = analyse(ledger)
        store.create(case)
        return case

    @api.post("/cases/demo", status_code=201, tags=["Demo"])
    def create_example(late_credit: bool = False) -> Case:
        """Run the ₹20 case. A later credit excludes the earlier shop payment."""
        return create_case(demo(late_credit=late_credit))

    @api.get("/cases", tags=["Investigations"])
    def list_cases(
        limit: int = Query(25, ge=1, le=100),
        offset: int = Query(0, ge=0, le=1_000_000),
    ) -> list[CaseSummary]:
        return store.recent(limit, offset)

    @api.get("/cases/{case_id}", tags=["Investigations"])
    def get_case(case_id: Identifier) -> Case:
        case = store.get(case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="Case not found")
        return case

    @api.delete("/cases/{case_id}", status_code=204, tags=["Investigations"])
    def delete_case(case_id: Identifier) -> Response:
        """Delete a saved snapshot and its receipt checks."""
        if not store.delete(case_id):
            raise HTTPException(status_code=404, detail="Case not found")
        return Response(status_code=204)

    @api.post("/cases/{case_id}/evidence", status_code=201, tags=["Evidence"])
    def record_receipt(case_id: Identifier, receipt: Receipt) -> Evidence:
        """Compare structured receipt fields and append the result without rescoring."""
        case = get_case(case_id)
        try:
            result = check_receipt(case, receipt)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        if not store.append(case_id, result):
            raise HTTPException(status_code=409, detail="Receipt already recorded in this case")
        return result

    @api.get("/cases/{case_id}/report", tags=["Investigations"], response_model=Case)
    def download_report(case_id: Identifier) -> Response:
        """Download the investigation and all attached evidence as JSON."""
        case = get_case(case_id)
        return Response(
            content=case.model_dump_json(indent=2), media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="trace-{case_id}.json"'},
        )

    app.include_router(api)
    frontend = Path(__file__).resolve().parents[2] / "frontend"
    if frontend.is_dir():
        app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
    return app


app = create_app()
