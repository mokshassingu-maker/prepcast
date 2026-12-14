from datetime import date

import pytest
from fastapi.testclient import TestClient

from prepcast import db
from prepcast.api import create_app
from prepcast.engine import Engine

TODAY = date(2026, 12, 11)


@pytest.fixture(scope="session")
def engine(tmp_path_factory):
    conn = db.connect(tmp_path_factory.mktemp("data") / "test.db")
    eng = Engine(conn, today=TODAY)
    eng.model()
    return eng


@pytest.fixture(scope="session")
def client(engine):
    app = create_app(engine, warm=False)
    with TestClient(app) as c:
        yield c
