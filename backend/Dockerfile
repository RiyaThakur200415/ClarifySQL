FROM python:3.12-slim

WORKDIR /app

# Install dependencies first so Docker caches this layer between code edits
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend source code
COPY . .

EXPOSE 8000

# Use $PORT when provided by cloud hosts (like Render), default to 8000
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]