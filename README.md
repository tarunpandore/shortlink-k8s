# shortlink-k8s

Minimal Python (`FastAPI`) + `Redis` URL shortener built for multi-node Kubernetes (`kind`), Render free-tier deployment, and automated CI/CD.

## Architecture

```text
Ingress (shortlink.local)
   │
   ▼
Service: shortlink-api (ClusterIP :80 -> :8000)
   │
   ▼
Deployment: shortlink-api (2..5 pods via HPA, /ready & /health probes)
   │  ConfigMap (REDIS_URL, BASE_URL) + Secret (REDIS_PASSWORD)
   ▼
Service: redis (:6379) ──► Deployment: redis (1Ti/1Gi PVC)
```

## Endpoints

- `GET /health` — liveness probe (`200 OK`)
- `GET /ready` — readiness probe verifying Redis `PING` (`200 OK` / `503`)
- `POST /shorten` — creates short code for `{"url": "https://..."}` (`201`)
- `GET /{code}` — `307` redirect and increments hit counter
- `GET /stats/{code}` — returns target URL and hit count

## Local Development

```bash
# Unit tests & lint
pip install -r app/requirements.txt -r requirements-dev.txt
ruff check .
pytest -v

# Local Docker Compose (FastAPI + Redis)
docker compose up -d --build
curl http://localhost:8000/ready
```

## Kubernetes (`kind`) Deployment

```bash
# Build & load local image into kind (if not pulling from GHCR)
docker build -t ghcr.io/tarunpandore/shortlink-k8s:latest .
kind load docker-image ghcr.io/tarunpandore/shortlink-k8s:latest

# Apply manifests
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/
kubectl get pods -n shortlink -o wide
```

## Free Cloud Demo (Render)

- **Live URL:** `https://shortlink-k8s.onrender.com` (`GET /health`, `GET /ready`, `POST /shorten`)
- Includes [`render.yaml`](render.yaml) (`plan: free`, `runtime: docker`, `healthCheckPath: /health`) and automatically falls back to in-memory storage when `REDIS_URL` is unset.

## Verified Kubernetes Drills (3-Node `kind` Cluster, `v1.36.1`)

- **Multi-node scheduling:** 2 `shortlink-api` replicas scheduled across `desktop-worker` and `desktop-worker2`, connected to `redis` (`ClusterIP` + `1Gi` `PVC`).
- **Live API check (`port-forward`):** `GET /ready` returned `{"status":"ready","backend":"redis"}`, `POST /shorten` returned `u52eS0`, `GET /u52eS0` returned `307`, and `GET /stats/u52eS0` recorded `hits: 1`.
- **Rolling update & rollback:** Updated `APP_VERSION=1.1.0` one pod at a time and rolled back cleanly with `kubectl rollout undo deployment/shortlink-api -n shortlink`.
- **Deliberate `ImagePullBackOff` diagnosis:** Set image tag to `:does-not-exist`, observed `ErrImagePull` / `ImagePullBackOff` in `kubectl describe pod` events while existing replicas stayed `Running`, then recovered via `kubectl rollout undo`.

