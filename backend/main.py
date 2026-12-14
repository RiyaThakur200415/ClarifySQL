import uuid
import time
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from google.genai import types
from langgraph.types import Command
from pydantic import BaseModel
from db.csv_loader import import_csv_to_sqlite

from db.schema_loader import BUSINESS_DEFINITIONS, get_schema_documents
from engine.graph import clarify_graph
from engine.llm_utils import generate_with_retry

import sqlite3
from db.schema_loader import BUSINESS_DEFINITIONS, TABLE_DESCRIPTIONS, get_schema_documents
from rag.faiss_retriever import build_faiss_index

load_dotenv()
BUILTIN_RULE_COUNT = len(BUSINESS_DEFINITIONS)

app = FastAPI(title="ClarifySQL API")

# Allow the React (Vite) dev server to call this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class AskRequest(BaseModel):
    question: str
    thread_id: str | None = None
    history: list[dict] = []

class ClarificationAnswer(BaseModel):
    question: str
    answer: str

class ClarifyRequest(BaseModel):
    thread_id: str
    answers: list[ClarificationAnswer]

class RuleRequest(BaseModel):
    title: str
    definition: str    

class TranscriptionResult(BaseModel):
    detected_language: str
    original_transcript: str
    english_text: str

def _format_graph_response(result: dict, thread_id: str , latency_ms: int | None = None) -> dict:
    if "__interrupt__" in result:
        payload = result["__interrupt__"][0].value
        return {
            "status": "needs_clarification",
            "thread_id": thread_id,
            "reason": payload["reason"],
            "questions": payload["questions"],
            "matched_tables": payload.get("matched_tables", []),
        }

    if result.get("status") == "chat":
        return {
            "status": "chat",
            "thread_id": thread_id,
            "reply": result.get("chat_reply", "Hello! How can I help you today?"),
        }

    return {
        "status": "completed",
        "thread_id": thread_id,
        "matched_tables": result.get("matched_tables", []),
        "sql": result.get("sql", ""),
        "explanation": result.get("explanation", ""),
        "columns": result.get("columns", []),
        "rows": result.get("rows", []),
        "error": result.get("error"),
        "latency_ms": latency_ms,
        "retries": result.get("retries", 0),
    }

@app.get("/schema")
def get_schema() -> dict:
    return {
        "tables": get_schema_documents(),
        "business_definitions": BUSINESS_DEFINITIONS,
    }

@app.post("/ask")
def ask_question(req: AskRequest) -> dict:
    thread_id = req.thread_id or str(uuid.uuid4())
    config = {"configurable": {"thread_id": thread_id}}

    start = time.perf_counter()
    result = clarify_graph.invoke(
        {"question": req.question, 
         "clarifications": [],
         "retries": 0,
         "history": req.history,},
        config=config,
    )
    latency_ms = round((time.perf_counter() - start) * 1000)
    return _format_graph_response(result, thread_id , latency_ms)

@app.post("/clarify")
def submit_clarification(req: ClarifyRequest) -> dict:
    config = {"configurable": {"thread_id": req.thread_id}}
    answers_payload = [a.model_dump() for a in req.answers]

    start = time.perf_counter()
    result = clarify_graph.invoke(Command(resume=answers_payload), config=config)
    latency_ms = round((time.perf_counter() - start) * 1000)
    return _format_graph_response(result, req.thread_id , latency_ms)

@app.post("/transcribe", response_model=TranscriptionResult)
async def transcribe_voice(file: UploadFile = File(...)) -> TranscriptionResult:
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio file.")

    # Strip codec suffix (e.g., "audio/webm;codecs=opus" -> "audio/webm")
    mime_type = (file.content_type or "audio/webm").split(";")[0]
    audio_part = types.Part.from_bytes(data=audio_bytes, mime_type=mime_type)

    prompt = (
        "Listen to this audio clip. Detect the spoken language, transcribe it verbatim "
        "in the original language, and translate it into natural English suitable as a "
        "database analytics question."
    )
    response = generate_with_retry(
        model="gemini-3.5-flash-lite",
        contents=[prompt, audio_part],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=TranscriptionResult,
            temperature=0.0,
        ),
    )
    return response.parsed

@app.post("/upload-csv")
async def upload_csv(file: UploadFile = File(...)) -> dict:
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv file.")

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty.")

    try:
        info = import_csv_to_sqlite(file.filename, file_bytes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    return {
        "message": f"Uploaded '{info['table_name']}' ({info['row_count']} rows).",
        "table_name": info["table_name"],
        "row_count": info["row_count"],
        "tables": get_schema_documents(),
        "business_definitions": BUSINESS_DEFINITIONS,
    }

@app.delete("/table/{table_name}")
def delete_custom_table(table_name: str) -> dict:
    if table_name in TABLE_DESCRIPTIONS:
        raise HTTPException(status_code=403, detail="Cannot delete built-in tables.")

    conn = sqlite3.connect("ecommerce.db")
    cur = conn.cursor()
    cur.execute(f'DROP TABLE IF EXISTS "{table_name}"')
    conn.commit()
    conn.close()

    build_faiss_index()
    return {
        "message": f"Deleted custom table '{table_name}'.",
        "tables": get_schema_documents(),
        "business_definitions": BUSINESS_DEFINITIONS,
    }

@app.post("/rules")
def add_business_rule(req: RuleRequest) -> dict:
    title = req.title.strip()
    definition = req.definition.strip()
    if not title or not definition:
        raise HTTPException(status_code=400, detail="Both title and definition are required.")

    BUSINESS_DEFINITIONS.append(f"{title}: {definition}")
    build_faiss_index()

    return {
        "tables": get_schema_documents(),
        "business_definitions": BUSINESS_DEFINITIONS,
    }


@app.delete("/rules/{rule_index}")
def delete_business_rule(rule_index: int) -> dict:
    if rule_index < BUILTIN_RULE_COUNT:
        raise HTTPException(status_code=403, detail="Cannot delete built-in business rules.")
    if rule_index >= len(BUSINESS_DEFINITIONS):
        raise HTTPException(status_code=404, detail="Business rule not found.")

    BUSINESS_DEFINITIONS.pop(rule_index)
    build_faiss_index()

    return {
        "tables": get_schema_documents(),
        "business_definitions": BUSINESS_DEFINITIONS,
    }