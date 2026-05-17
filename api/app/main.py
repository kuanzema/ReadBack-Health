from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import appointments, call_tasks, calls, followups, memory, patients

app = FastAPI(
    title="CareOps Patient Call Workbench API",
    version="0.1.0",
    description="Backend orchestration for the hackathon workbench. Demo data only.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(call_tasks.router)
app.include_router(patients.router)
app.include_router(calls.router)
app.include_router(appointments.router)
app.include_router(followups.router)
app.include_router(memory.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "demo_mode": settings.demo_mode}
