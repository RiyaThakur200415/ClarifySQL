from typing import TypedDict
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt

from engine.clarifier import analyze_question
from engine.sql_generator import execute_sql, generate_sql
from rag.faiss_retriever import retrieve_relevant_context

class ClarifySQLState(TypedDict):
    question: str
    matched_tables: list[str]
    schema_context: str
    status: str
    reason: str
    clarification_questions: list[dict]
    clarifications: list[dict]
    sql: str
    explanation: str
    columns: list[str]
    rows: list[dict]
    error: str | None
    retries: int
    chat_reply: str
    history: list[dict]

def retrieve_node(state: ClarifySQLState) -> dict:
    history = state.get("history" , [])
    search_query = state['question']
    if history:
        search_query = f"{history[-1]['question']} {state['question']}"
    rag_res = retrieve_relevant_context(search_query)
    return {
        "matched_tables": rag_res["matched_tables"],
        "schema_context": rag_res["context_text"],
    }

def clarify_node(state: ClarifySQLState) -> dict:
    res = analyze_question(
        question=state["question"],
        schema_context=state["schema_context"],
        clarifications=state.get("clarifications", []),
    )
    return {
        "status": res.status,
        "reason": res.reason,
        "clarification_questions": [q.model_dump() for q in res.questions],
        "chat_reply": res.chat_reply,
    }

def ask_user_node(state: ClarifySQLState) -> dict:
    # Pauses the graph here until the frontend sends Command(resume=answers)
    user_answers = interrupt({
        "reason": state["reason"],
        "questions": state["clarification_questions"],
        "matched_tables": state["matched_tables"],
    })
    updated = list(state.get("clarifications", [])) + list(user_answers)
    return {"clarifications": updated, "status": "clear"}

def generate_sql_node(state: ClarifySQLState) -> dict:
    out = generate_sql(
        question=state["question"],
        schema_context=state["schema_context"],
        clarifications=state.get("clarifications", []),
        previous_sql=state.get("sql") if state.get("error") else None,
        previous_error=state.get("error"),
    )
    return {
        "sql": out.sql,
        "explanation": out.explanation,
        "error": None,
    }

def execute_sql_node(state: ClarifySQLState) -> dict:
    try:
        res = execute_sql(state["sql"])
        return {"columns": res["columns"], "rows": res["rows"], "error": None}
    except Exception as e:
        return {
            "error": str(e),
            "retries": state.get("retries", 0) + 1,
        }

def route_after_clarify(state: ClarifySQLState) -> str:
    if state["status"] == "chat":
        return END
    if state["status"] == "needs_clarification":
        return "ask_user"
    return "generate_sql"

def route_after_execute(state: ClarifySQLState) -> str:
    if state.get("error") and state.get("retries", 0) < 3:
        return "generate_sql"
    return END

builder = StateGraph(ClarifySQLState)
builder.add_node("retrieve", retrieve_node)
builder.add_node("clarify", clarify_node)
builder.add_node("ask_user", ask_user_node)
builder.add_node("generate_sql", generate_sql_node)
builder.add_node("execute_sql", execute_sql_node)

builder.add_edge(START, "retrieve")
builder.add_edge("retrieve", "clarify")
builder.add_conditional_edges("clarify", route_after_clarify)
builder.add_edge("ask_user", "generate_sql")
builder.add_edge("generate_sql", "execute_sql")
builder.add_conditional_edges("execute_sql", route_after_execute)

clarify_graph = builder.compile(checkpointer=MemorySaver())