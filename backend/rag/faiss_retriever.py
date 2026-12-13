import json
import os
import faiss
import numpy as np
from dotenv import load_dotenv
from google import genai
from db.schema_loader import BUSINESS_DEFINITIONS, get_schema_documents

load_dotenv()
client = genai.Client()

EMBED_MODEL = "gemini-embedding-001"

def _embed_texts(texts: list[str]) -> np.ndarray:
    response = client.models.embed_content(
        model=EMBED_MODEL,
        contents=texts,
    )
    vectors = [emb.values for emb in response.embeddings]
    matrix = np.array(vectors, dtype="float32")
    faiss.normalize_L2(matrix)  # Normalize so inner product == cosine similarity
    return matrix

def build_faiss_index(
    db_path: str = "ecommerce.db",
    index_dir: str = "rag_store",
) -> None:
    os.makedirs(index_dir, exist_ok=True)
    table_docs = get_schema_documents(db_path)

    texts_to_embed = []
    metadata = []

    for doc in table_docs:
        col_names = ", ".join(c["name"] for c in doc["columns"])
        search_text = f"Table {doc['table_name']}: {doc['description']} Columns: {col_names}"
        texts_to_embed.append(search_text)
        metadata.append({
            "type": "table",
            "name": doc["table_name"],
            "content": doc["formatted_text"],
        })

    for i, rule in enumerate(BUSINESS_DEFINITIONS):
        texts_to_embed.append(f"Business Rule: {rule}")
        metadata.append({
            "type": "rule",
            "name": f"rule_{i}",
            "content": rule,
        })

    vectors = _embed_texts(texts_to_embed)
    dim = vectors.shape[1]

    index = faiss.IndexFlatIP(dim)
    index.add(vectors)

    faiss.write_index(index, os.path.join(index_dir, "index.faiss"))
    with open(os.path.join(index_dir, "metadata.json"), "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    print(f"FAISS index built with {len(metadata)} items (dim={dim}).")

def retrieve_relevant_context(
    question: str,
    top_k_tables: int = 3,
    top_k_rules: int = 2,
    db_path: str = "ecommerce.db",
    index_dir: str = "rag_store",
) -> dict:
    index_path = os.path.join(index_dir, "index.faiss")
    meta_path = os.path.join(index_dir, "metadata.json")

    if not (os.path.exists(index_path) and os.path.exists(meta_path)):
        build_faiss_index(db_path=db_path, index_dir=index_dir)

    index = faiss.read_index(index_path)
    with open(meta_path, "r", encoding="utf-8") as f:
        metadata = json.load(f)

    query_vec = _embed_texts([question])
    _, indices = index.search(query_vec, len(metadata))

    tables_found, table_names, rules_found = [], [], []
    for idx in indices[0]:
        item = metadata[idx]
        if item["type"] == "table" and len(tables_found) < top_k_tables:
            tables_found.append(item["content"])
            table_names.append(item["name"])
        elif item["type"] == "rule" and len(rules_found) < top_k_rules:
            rules_found.append(f"- {item['content']}")

    context_text = (
        "\n\n".join(tables_found)
        + "\n\nRelevant Business Definitions:\n"
        + "\n".join(rules_found)
    )
    return {"matched_tables": table_names, "context_text": context_text}