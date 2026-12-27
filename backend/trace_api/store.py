"""Local storage of case snapshots. Unrelated ledger history stays in memory."""

import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

from .models import Analysis, Case, CaseSummary, Evidence


class Store:
    def __init__(self, path: Path):
        self.path = path

    @contextmanager
    def connect(self):
        with closing(sqlite3.connect(self.path, timeout=5)) as db:
            db.execute("PRAGMA foreign_keys = ON")
            with db:
                yield db

    def init(self) -> None:
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        if not self.path.exists():
            self.path.touch(mode=0o600)
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS cases (
                    id TEXT PRIMARY KEY,
                    summary TEXT NOT NULL,
                    analysis TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS evidence (
                    case_id TEXT NOT NULL REFERENCES cases(id),
                    receipt_id TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    PRIMARY KEY (case_id, receipt_id)
                );
            """)

    def create(self, case: Case) -> None:
        with self.connect() as db:
            db.execute(
                "INSERT INTO cases (id, summary, analysis) VALUES (?, ?, ?)",
                (case.summary.id, case.summary.model_dump_json(), case.analysis.model_dump_json()),
            )

    def recent(self, limit: int, offset: int) -> list[CaseSummary]:
        with self.connect() as db:
            rows = db.execute(
                "SELECT summary FROM cases ORDER BY rowid DESC LIMIT ? OFFSET ?",
                (limit, offset),
            )
            return [CaseSummary.model_validate_json(row[0]) for row in rows]

    def get(self, case_id: str) -> Case | None:
        with self.connect() as db:
            record = db.execute(
                "SELECT summary, analysis FROM cases WHERE id = ?", (case_id,)
            ).fetchone()
            if record is None:
                return None
            checks = db.execute(
                "SELECT payload FROM evidence WHERE case_id = ? ORDER BY rowid", (case_id,)
            )
            return Case(
                summary=CaseSummary.model_validate_json(record[0]),
                analysis=Analysis.model_validate_json(record[1]),
                evidence=[Evidence.model_validate_json(row[0]) for row in checks],
            )

    def delete(self, case_id: str) -> bool:
        """Remove the snapshot and its checks in one transaction, including older schemas."""
        with self.connect() as db:
            db.execute("DELETE FROM evidence WHERE case_id = ?", (case_id,))
            return db.execute("DELETE FROM cases WHERE id = ?", (case_id,)).rowcount == 1

    def append(self, case_id: str, evidence: Evidence) -> bool:
        with self.connect() as db:
            result = db.execute(
                """INSERT INTO evidence (case_id, receipt_id, payload) VALUES (?, ?, ?)
                   ON CONFLICT (case_id, receipt_id) DO NOTHING""",
                (case_id, evidence.receipt_id, evidence.model_dump_json()),
            )
            return result.rowcount == 1
