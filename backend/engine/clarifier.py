from typing import Literal
from google.genai import types
from pydantic import BaseModel, Field
from engine.llm_utils import generate_with_retry

class ClarificationQuestion(BaseModel):
    question: str = Field(
        description="A short, specific question to resolve one ambiguity."
    )
    options: list[str] = Field(
        description="2 to 3 concise, clickable answer choices for the user."
    )

class ClarificationResult(BaseModel):
    status: Literal["clear", "needs_clarification", "chat"]
    reason: str = Field(
        description="Brief explanation of why the query is clear, ambiguous, or casual chat."
    )
    chat_reply: str = Field(
        default="",
        description="Friendly reply if status is 'chat' (for greetings, thanks, or non-SQL chat)."
    )
    questions: list[ClarificationQuestion] = Field(
        default_factory=list,
        description="1 to 2 targeted questions if status is needs_clarification; empty otherwise."
    )

def analyze_question(
    question: str,
    schema_context: str,
    clarifications: list[dict] | None = None,
    history: list[dict] | None = None,
) -> ClarificationResult:
    history_text = ""
    if history:
        turns = [
            f"- User: {h['question']}\n  SQL used: {h['sql']}"
            for h in history[-3:]
        ]
        history_text = (
            "\nRecent Conversation History (use this to understand follow-ups like 'that' or 'only November'):\n"
            + "\n".join(turns)
        )

    resolved_text = ""
    if clarifications:
        lines = [f"- {c['question']} -> {c['answer']}" for c in clarifications]
        resolved_text = "\nAlready Clarified by User:\n" + "\n".join(lines)

    prompt = f"""
You are the Clarification Engine for a Text-to-SQL assistant.

FIRST, check if the user's message is a greeting, thanks, or casual chitchat (e.g., "Hello", "Hi", "Hey", "Thanks", "Who are you?") with NO data request.
If so, set status to "chat", leave questions empty, and set chat_reply to a warm response like:
"Hello! How can I help you today? Feel free to ask me anything about your customers, orders, products, or shipments. Also if user says thanks or ok or bye, respond with a friendly message like 'You're welcome! Let me know if you have any other questions.'"

If the user asks to modify, delete, insert, update, or drop data/tables (e.g., "DROP TABLE", "DELETE orders"),
set status to "chat", leave questions empty, and set chat_reply to:
"I only have read-only access to the database, so I cannot modify or delete tables or records. Feel free to ask a read-only analytics question instead!"

Otherwise, evaluate the user's question against the retrieved database schema, business definitions, and conversation history below.

If Recent Conversation History is provided and the user's message is a follow-up filter or refinement (e.g., "Now show only November 2026", "Only Electronics"), treat it as modifying the most recent query in Recent Conversation History and set status to "clear".

Flag status as "needs_clarification" ONLY if critical ambiguity would materially change the SQL query:
1. Missing parameters: e.g., "Show revenue" without a timeframe -> ask which date range.
2. Metric/column ambiguity: e.g., "Best customers" -> total order count vs. total dollar spend.
3. Entity collisions: e.g., "Sales in Springfield" when multiple Springfields exist -> Springfield, IL vs. Springfield, MA.

Do NOT ask unnecessary questions if the user's intent is already clear from the question, Business Definitions, or Recent Conversation History.
When asking, provide 2 to 3 short, clickable multiple-choice options per question.

Database Context:
{schema_context}
{history_text}
{resolved_text}

User Question: "{question}"
"""
    response = generate_with_retry(
        model="gemini-3.5-flash-lite",
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=ClarificationResult,
            temperature=0.0,
        ),
    )
    return response.parsed