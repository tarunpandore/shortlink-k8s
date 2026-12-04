import os
import secrets
import string
from contextlib import asynccontextmanager
from typing import Optional

import redis
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, HttpUrl

REDIS_URL = os.getenv("REDIS_URL", "").strip()
REDIS_PASSWORD = os.getenv("REDIS_PASSWORD") or None
APP_VERSION = os.getenv("APP_VERSION", "1.0.0")

_memory_store: dict[str, str] = {}
_memory_hits: dict[str, int] = {}


def create_redis_client() -> Optional[redis.Redis]:
    if not REDIS_URL or os.getenv("USE_MEMORY_STORE", "false").lower() == "true":
        return None
    return redis.Redis.from_url(
        REDIS_URL,
        password=REDIS_PASSWORD,
        decode_responses=True,
        socket_connect_timeout=2,
        socket_timeout=2,
    )


redis_client: Optional[redis.Redis] = create_redis_client()


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield
    if redis_client is not None:
        redis_client.close()


app = FastAPI(title="shortlink-k8s", version=APP_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class ShortenRequest(BaseModel):
    url: HttpUrl


def _generate_code(length: int = 6) -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


@app.get("/")
def root():
    return {
        "service": "shortlink-k8s",
        "version": APP_VERSION,
        "endpoints": ["GET /health", "GET /ready", "POST /shorten", "GET /{code}", "GET /stats/{code}"],
    }


@app.get("/health")
def health():
    return {"status": "ok", "version": APP_VERSION}


@app.get("/ready")
def ready():
    if redis_client is None:
        return {"status": "ready", "backend": "memory"}
    try:
        redis_client.ping()
        return {"status": "ready", "backend": "redis"}
    except redis.RedisError as exc:
        raise HTTPException(status_code=503, detail=f"redis unavailable: {exc}") from exc


@app.post("/shorten", status_code=201)
def shorten(payload: ShortenRequest, request: Request):
    code = _generate_code()
    target = str(payload.url)

    if redis_client is None:
        _memory_store[code] = target
        _memory_hits[code] = 0
    else:
        try:
            redis_client.set(f"url:{code}", target)
            redis_client.set(f"hits:{code}", 0)
        except redis.RedisError as exc:
            raise HTTPException(status_code=503, detail=f"redis error: {exc}") from exc

    base_url = os.getenv("BASE_URL") or str(request.base_url).rstrip("/")
    return {"code": code, "short_url": f"{base_url}/{code}", "target_url": target}


@app.get("/stats/{code}")
def stats(code: str):
    if redis_client is None:
        target = _memory_store.get(code)
        hits = _memory_hits.get(code, 0)
    else:
        try:
            target = redis_client.get(f"url:{code}")
            hits = int(redis_client.get(f"hits:{code}") or 0)
        except redis.RedisError as exc:
            raise HTTPException(status_code=503, detail=f"redis error: {exc}") from exc

    if not target:
        raise HTTPException(status_code=404, detail="short code not found")
    return {"code": code, "target_url": target, "hits": hits}


@app.get("/{code}")
def resolve(code: str):
    if redis_client is None:
        target = _memory_store.get(code)
        if target:
            _memory_hits[code] = _memory_hits.get(code, 0) + 1
    else:
        try:
            target = redis_client.get(f"url:{code}")
            if target:
                redis_client.incr(f"hits:{code}")
        except redis.RedisError as exc:
            raise HTTPException(status_code=503, detail=f"redis error: {exc}") from exc

    if not target:
        raise HTTPException(status_code=404, detail="short code not found")
    return RedirectResponse(url=target, status_code=307)
