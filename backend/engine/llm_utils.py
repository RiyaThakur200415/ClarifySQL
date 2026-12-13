import time
from dotenv import load_dotenv
from google import genai
from google.genai import errors

load_dotenv()
client = genai.Client()

def generate_with_retry(model: str, contents, config, max_retries: int = 4):
    for attempt in range(max_retries):
        try:
            return client.models.generate_content(
                model=model,
                contents=contents,
                config=config,
            )
        except errors.ServerError as e:
            if attempt == max_retries - 1:
                raise e
            wait_seconds = 2 ** attempt  # 1s, 2s, 4s
            print(f"Gemini 503 spike—retrying in {wait_seconds}s (attempt {attempt + 1}/{max_retries})...")
            time.sleep(wait_seconds)