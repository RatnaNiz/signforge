from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from fastapi import FastAPI, APIRouter, Request, HTTPException, UploadFile, File, Response, Query
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import uuid
import bcrypt
import jwt
import secrets
import requests
from datetime import datetime, timezone, timedelta
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
from bson import ObjectId
from pypdf import PdfReader, PdfWriter
import io

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Storage config
STORAGE_URL = "https://integrations.emergentagent.com/objstore/api/v1/storage"
EMERGENT_KEY = os.environ.get("EMERGENT_LLM_KEY")
APP_NAME = "pdfsign"
storage_key = None

JWT_ALGORITHM = "HS256"

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = FastAPI()
api_router = APIRouter(prefix="/api")

# ─── Storage helpers ───
def init_storage():
    global storage_key
    if storage_key:
        return storage_key
    resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_KEY}, timeout=30)
    resp.raise_for_status()
    storage_key = resp.json()["storage_key"]
    return storage_key

def put_object(path: str, data: bytes, content_type: str) -> dict:
    key = init_storage()
    resp = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key, "Content-Type": content_type},
        data=data, timeout=120
    )
    resp.raise_for_status()
    return resp.json()

def get_object(path: str):
    key = init_storage()
    resp = requests.get(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key}, timeout=60
    )
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")

# ─── Auth helpers ───
def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))

def get_jwt_secret() -> str:
    return os.environ["JWT_SECRET"]

def create_access_token(user_id: str, email: str) -> str:
    payload = {"sub": user_id, "email": email, "exp": datetime.now(timezone.utc) + timedelta(hours=2), "type": "access"}
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)

def create_refresh_token(user_id: str) -> str:
    payload = {"sub": user_id, "exp": datetime.now(timezone.utc) + timedelta(days=7), "type": "refresh"}
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)

def set_auth_cookies(response, access_token, refresh_token):
    response.set_cookie(key="access_token", value=access_token, httponly=True, secure=True, samesite="none", max_age=7200, path="/")
    response.set_cookie(key="refresh_token", value=refresh_token, httponly=True, secure=True, samesite="none", max_age=604800, path="/")

async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        user["_id"] = str(user["_id"])
        user.pop("password_hash", None)
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

# ─── Brute force ───
async def check_brute_force(identifier: str):
    record = await db.login_attempts.find_one({"identifier": identifier})
    if record and record.get("attempts", 0) >= 5:
        lockout_until = record.get("locked_until")
        if lockout_until and datetime.now(timezone.utc) < lockout_until:
            raise HTTPException(status_code=429, detail="Too many failed attempts. Try again in 15 minutes.")
        else:
            await db.login_attempts.delete_one({"identifier": identifier})

async def record_failed_attempt(identifier: str):
    record = await db.login_attempts.find_one({"identifier": identifier})
    if record:
        new_attempts = record.get("attempts", 0) + 1
        update = {"$set": {"attempts": new_attempts, "last_attempt": datetime.now(timezone.utc)}}
        if new_attempts >= 5:
            update["$set"]["locked_until"] = datetime.now(timezone.utc) + timedelta(minutes=15)
        await db.login_attempts.update_one({"identifier": identifier}, update)
    else:
        await db.login_attempts.insert_one({"identifier": identifier, "attempts": 1, "last_attempt": datetime.now(timezone.utc)})

async def clear_failed_attempts(identifier: str):
    await db.login_attempts.delete_one({"identifier": identifier})

# ─── Pydantic models ───
class RegisterInput(BaseModel):
    email: str
    password: str
    name: str

class LoginInput(BaseModel):
    email: str
    password: str

class ForgotPasswordInput(BaseModel):
    email: str

class ResetPasswordInput(BaseModel):
    token: str
    new_password: str

# ─── Auth endpoints ───
@api_router.post("/auth/register")
async def register(input: RegisterInput):
    email = input.email.strip().lower()
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    hashed = hash_password(input.password)
    user_doc = {
        "email": email,
        "password_hash": hashed,
        "name": input.name,
        "role": "user",
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    result = await db.users.insert_one(user_doc)
    user_id = str(result.inserted_id)
    access_token = create_access_token(user_id, email)
    refresh_token = create_refresh_token(user_id)
    response = JSONResponse(content={"_id": user_id, "email": email, "name": input.name, "role": "user"})
    set_auth_cookies(response, access_token, refresh_token)
    return response

@api_router.post("/auth/login")
async def login(input: LoginInput, request: Request):
    email = input.email.strip().lower()
    ip = request.client.host if request.client else "unknown"
    identifier = f"{ip}:{email}"
    await check_brute_force(identifier)
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(input.password, user["password_hash"]):
        await record_failed_attempt(identifier)
        raise HTTPException(status_code=401, detail="Invalid email or password")
    await clear_failed_attempts(identifier)
    user_id = str(user["_id"])
    access_token = create_access_token(user_id, email)
    refresh_token = create_refresh_token(user_id)
    response = JSONResponse(content={"_id": user_id, "email": email, "name": user.get("name", ""), "role": user.get("role", "user")})
    set_auth_cookies(response, access_token, refresh_token)
    return response

@api_router.post("/auth/logout")
async def logout():
    response = JSONResponse(content={"message": "Logged out"})
    response.delete_cookie("access_token", path="/")
    response.delete_cookie("refresh_token", path="/")
    return response

@api_router.get("/auth/me")
async def get_me(request: Request):
    user = await get_current_user(request)
    return user

@api_router.post("/auth/refresh")
async def refresh_token(request: Request):
    token = request.cookies.get("refresh_token")
    if not token:
        raise HTTPException(status_code=401, detail="No refresh token")
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "refresh":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        user_id = str(user["_id"])
        access_token = create_access_token(user_id, user["email"])
        response = JSONResponse(content={"message": "Token refreshed"})
        response.set_cookie(key="access_token", value=access_token, httponly=True, secure=True, samesite="none", max_age=7200, path="/")
        return response
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")

@api_router.post("/auth/forgot-password")
async def forgot_password(input: ForgotPasswordInput):
    email = input.email.strip().lower()
    user = await db.users.find_one({"email": email})
    if user:
        token = secrets.token_urlsafe(32)
        await db.password_reset_tokens.insert_one({
            "token": token,
            "user_id": str(user["_id"]),
            "expires_at": datetime.now(timezone.utc) + timedelta(hours=1),
            "used": False
        })
        logger.info(f"Password reset link: /reset-password?token={token}")
    return {"message": "If that email exists, a reset link has been sent"}

@api_router.post("/auth/reset-password")
async def reset_password(input: ResetPasswordInput):
    record = await db.password_reset_tokens.find_one({"token": input.token, "used": False})
    if not record:
        raise HTTPException(status_code=400, detail="Invalid or expired token")
    if datetime.now(timezone.utc) > record["expires_at"]:
        raise HTTPException(status_code=400, detail="Token expired")
    new_hash = hash_password(input.new_password)
    await db.users.update_one({"_id": ObjectId(record["user_id"])}, {"$set": {"password_hash": new_hash}})
    await db.password_reset_tokens.update_one({"token": input.token}, {"$set": {"used": True}})
    return {"message": "Password reset successfully"}

# ─── Document endpoints ───
@api_router.get("/documents")
async def list_documents(request: Request):
    user = await get_current_user(request)
    docs = await db.documents.find({"user_id": user["_id"], "is_deleted": False}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return docs

@api_router.post("/documents/upload")
async def upload_document(request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    if not file.filename.lower().endswith('.pdf'):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed")
    data = await file.read()
    if len(data) > 50 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 50MB)")
    doc_id = str(uuid.uuid4())
    ext = "pdf"
    storage_path = f"{APP_NAME}/uploads/{user['_id']}/{doc_id}.{ext}"
    put_object(storage_path, data, "application/pdf")
    # Get page count
    try:
        reader = PdfReader(io.BytesIO(data))
        page_count = len(reader.pages)
    except Exception:
        page_count = 0
    doc = {
        "id": doc_id,
        "user_id": user["_id"],
        "original_filename": file.filename,
        "storage_path": storage_path,
        "content_type": "application/pdf",
        "size": len(data),
        "page_count": page_count,
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    await db.documents.insert_one(doc)
    doc.pop("_id", None)
    return doc

@api_router.get("/documents/{doc_id}")
async def get_document(doc_id: str, request: Request):
    user = await get_current_user(request)
    doc = await db.documents.find_one({"id": doc_id, "user_id": user["_id"], "is_deleted": False}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc

@api_router.get("/documents/{doc_id}/download")
async def download_document(doc_id: str, request: Request):
    user = await get_current_user(request)
    doc = await db.documents.find_one({"id": doc_id, "user_id": user["_id"], "is_deleted": False})
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    data, content_type = get_object(doc["storage_path"])
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{doc["original_filename"]}"'}
    )

@api_router.delete("/documents/{doc_id}")
async def delete_document(doc_id: str, request: Request):
    user = await get_current_user(request)
    result = await db.documents.update_one(
        {"id": doc_id, "user_id": user["_id"], "is_deleted": False},
        {"$set": {"is_deleted": True, "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Document not found")
    return {"message": "Document deleted"}

@api_router.post("/documents/{doc_id}/save")
async def save_edited_document(doc_id: str, request: Request, file: UploadFile = File(...)):
    user = await get_current_user(request)
    doc = await db.documents.find_one({"id": doc_id, "user_id": user["_id"], "is_deleted": False})
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    data = await file.read()
    new_path = f"{APP_NAME}/uploads/{user['_id']}/{doc_id}_edited_{uuid.uuid4().hex[:8]}.pdf"
    put_object(new_path, data, "application/pdf")
    try:
        reader = PdfReader(io.BytesIO(data))
        page_count = len(reader.pages)
    except Exception:
        page_count = doc.get("page_count", 0)
    await db.documents.update_one(
        {"id": doc_id},
        {"$set": {
            "storage_path": new_path,
            "size": len(data),
            "page_count": page_count,
            "updated_at": datetime.now(timezone.utc).isoformat()
        }}
    )
    updated_doc = await db.documents.find_one({"id": doc_id}, {"_id": 0})
    return updated_doc

# ─── PDF Merge ───
@api_router.post("/documents/merge")
async def merge_documents(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    doc_ids = body.get("document_ids", [])
    output_name = body.get("output_name", "merged.pdf")
    if len(doc_ids) < 2:
        raise HTTPException(status_code=400, detail="Need at least 2 documents to merge")
    writer = PdfWriter()
    for did in doc_ids:
        doc = await db.documents.find_one({"id": did, "user_id": user["_id"], "is_deleted": False})
        if not doc:
            raise HTTPException(status_code=404, detail=f"Document {did} not found")
        data, _ = get_object(doc["storage_path"])
        reader = PdfReader(io.BytesIO(data))
        for page in reader.pages:
            writer.add_page(page)
    output = io.BytesIO()
    writer.write(output)
    merged_data = output.getvalue()
    doc_id = str(uuid.uuid4())
    storage_path = f"{APP_NAME}/uploads/{user['_id']}/{doc_id}.pdf"
    put_object(storage_path, merged_data, "application/pdf")
    try:
        reader = PdfReader(io.BytesIO(merged_data))
        page_count = len(reader.pages)
    except Exception:
        page_count = 0
    doc = {
        "id": doc_id,
        "user_id": user["_id"],
        "original_filename": output_name,
        "storage_path": storage_path,
        "content_type": "application/pdf",
        "size": len(merged_data),
        "page_count": page_count,
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat()
    }
    await db.documents.insert_one(doc)
    doc.pop("_id", None)
    return doc

# ─── PDF Page operations ───
@api_router.post("/documents/{doc_id}/remove-pages")
async def remove_pages(doc_id: str, request: Request):
    user = await get_current_user(request)
    body = await request.json()
    pages_to_remove = body.get("pages", [])
    doc = await db.documents.find_one({"id": doc_id, "user_id": user["_id"], "is_deleted": False})
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    data, _ = get_object(doc["storage_path"])
    reader = PdfReader(io.BytesIO(data))
    writer = PdfWriter()
    for i in range(len(reader.pages)):
        if i not in pages_to_remove:
            writer.add_page(reader.pages[i])
    if len(writer.pages) == 0:
        raise HTTPException(status_code=400, detail="Cannot remove all pages")
    output = io.BytesIO()
    writer.write(output)
    new_data = output.getvalue()
    new_path = f"{APP_NAME}/uploads/{user['_id']}/{doc_id}_edited_{uuid.uuid4().hex[:8]}.pdf"
    put_object(new_path, new_data, "application/pdf")
    await db.documents.update_one(
        {"id": doc_id},
        {"$set": {"storage_path": new_path, "size": len(new_data), "page_count": len(writer.pages), "updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    return {"message": "Pages removed", "page_count": len(writer.pages)}

# ─── Signature endpoints ───
@api_router.get("/signatures")
async def list_signatures(request: Request):
    user = await get_current_user(request)
    sigs = await db.signatures.find({"user_id": user["_id"], "is_deleted": False}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return sigs

@api_router.post("/signatures")
async def save_signature(request: Request):
    user = await get_current_user(request)
    body = await request.json()
    sig_id = str(uuid.uuid4())
    sig_data = body.get("data")
    sig_type = body.get("type", "draw")
    sig_name = body.get("name", f"Signature {sig_type}")
    if not sig_data:
        raise HTTPException(status_code=400, detail="Signature data required")
    sig = {
        "id": sig_id,
        "user_id": user["_id"],
        "name": sig_name,
        "type": sig_type,
        "data": sig_data,
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.signatures.insert_one(sig)
    sig.pop("_id", None)
    return sig

@api_router.delete("/signatures/{sig_id}")
async def delete_signature(sig_id: str, request: Request):
    user = await get_current_user(request)
    result = await db.signatures.update_one(
        {"id": sig_id, "user_id": user["_id"]},
        {"$set": {"is_deleted": True}}
    )
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Signature not found")
    return {"message": "Signature deleted"}

# ─── Health / root ───
@api_router.get("/")
async def root():
    return {"message": "PDF Sign API"}

@api_router.get("/health")
async def health():
    return {"status": "ok"}

# ─── Startup ───
async def seed_admin():
    admin_email = os.environ.get("ADMIN_EMAIL", "admin@example.com")
    admin_password = os.environ.get("ADMIN_PASSWORD", "admin123")
    existing = await db.users.find_one({"email": admin_email})
    if existing is None:
        hashed = hash_password(admin_password)
        await db.users.insert_one({"email": admin_email, "password_hash": hashed, "name": "Admin", "role": "admin", "created_at": datetime.now(timezone.utc).isoformat()})
        logger.info(f"Admin user seeded: {admin_email}")
    elif not verify_password(admin_password, existing["password_hash"]):
        await db.users.update_one({"email": admin_email}, {"$set": {"password_hash": hash_password(admin_password)}})
        logger.info("Admin password updated")

@app.on_event("startup")
async def startup():
    await db.users.create_index("email", unique=True)
    await db.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)
    await db.login_attempts.create_index("identifier")
    await db.documents.create_index([("user_id", 1), ("is_deleted", 1)])
    await db.signatures.create_index([("user_id", 1)])
    await seed_admin()
    try:
        init_storage()
        logger.info("Object storage initialized")
    except Exception as e:
        logger.error(f"Storage init failed: {e}")
    # Write test credentials
    os.makedirs("/app/memory", exist_ok=True)
    with open("/app/memory/test_credentials.md", "w") as f:
        f.write(f"# Test Credentials\n\n")
        f.write(f"## Admin\n- Email: {os.environ.get('ADMIN_EMAIL', 'admin@example.com')}\n- Password: {os.environ.get('ADMIN_PASSWORD', 'admin123')}\n- Role: admin\n\n")
        f.write(f"## Auth Endpoints\n- POST /api/auth/register\n- POST /api/auth/login\n- POST /api/auth/logout\n- GET /api/auth/me\n- POST /api/auth/refresh\n")

app.include_router(api_router)

frontend_url = os.environ.get("FRONTEND_URL", "http://localhost:3000")
cors_origins_env = os.environ.get("CORS_ORIGINS", "")
if cors_origins_env == "*":
    allow_origins = ["*"]
elif cors_origins_env:
    allow_origins = [o.strip() for o in cors_origins_env.split(",")]
else:
    allow_origins = [frontend_url, "http://localhost:3000"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
