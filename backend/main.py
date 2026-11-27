import hashlib
import os
import secrets

import requests
from datetime import datetime, timezone
from fastapi import (
    FastAPI, File, Form, HTTPException, UploadFile, Depends, Response
)
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
from models import Institution, User, CredentialQRToken, AuditLog
from auth import auth_router, get_current_user, require_roles, hash_password
from qr_service import (
    generate_qr_token,
    hash_qr_token,
    generate_qr_png_base64,
    token_expiry,
)
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="CredentialNet API",
    description="Academic credential issuance and blockchain verification",

    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://192.168.1.41:5173",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Authorization", "Content-Type"],
)

FABRIC_GATEWAY_URL = os.getenv(
    "FABRIC_GATEWAY_URL",
    "http://127.0.0.1:3001"
)

MAX_FILE_SIZE = 10 * 1024 * 1024
QR_PUBLIC_BASE_URL = os.getenv(
    "QR_PUBLIC_BASE_URL",
    "http://localhost:5173/verify"
).rstrip("/")

app.include_router(auth_router)


def gateway_request(method, endpoint, **kwargs):
    try:
        response = requests.request(
            method,
            f"{FABRIC_GATEWAY_URL}{endpoint}",
            timeout=30,
            **kwargs
        )
        response.raise_for_status()
        return response.json()

    except requests.exceptions.HTTPError as exc:
        status = exc.response.status_code
        try:
            detail = exc.response.json().get("error", "Fabric request failed")
        except ValueError:
            detail = "Fabric request failed"

        raise HTTPException(status_code=status, detail=detail)

    except requests.exceptions.RequestException:
        raise HTTPException(
            status_code=503,
            detail="Cannot connect to Fabric Gateway API"
        )


def fetch_credential_record(credential_id: str):
    result = gateway_request("GET", f"/api/credentials/{credential_id}")
    credential = result.get("credential") if isinstance(result, dict) else None

    if not isinstance(credential, dict):
        raise HTTPException(502, "Unexpected credential response from Fabric Gateway")

    return credential


def add_audit_event(
    db: Session,
    event_type: str,
    credential_id: str,
    institution_id: str | None,
    current_user,
    description: str,
    transaction_id: str | None = None,
    details: dict | None = None,
):
    """Stage a minimal application audit event in the current DB transaction."""
    db.add(AuditLog(
        event_type=event_type,
        credential_id=credential_id,
        institution_id=institution_id,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        description=description,
        transaction_id=transaction_id,
        details=details,
        created_at=datetime.now(timezone.utc),
    ))


def enforce_credential_ownership(credential, current_user):
    role = current_user.role

    if role == "NATIONAL_ADMIN":
        return

    if role == "INSTITUTION":
        if (
            not current_user.institution_id
            or credential.get("institutionId") != current_user.institution_id
        ):
            raise HTTPException(403, "You can access credentials belonging only to your institution")
        return

    if role == "STUDENT":
        if (
            not current_user.student_id
            or credential.get("studentId") != current_user.student_id
        ):
            raise HTTPException(403, "You can access only your own credentials")
        return

    raise HTTPException(403, "Your account cannot access private credential records")


def require_active_institution(db: Session, institution_id: str):
    institution = db.get(Institution, institution_id)

    if not institution:
        raise HTTPException(404, "Institution not found")

    if institution.status != "ACTIVE":
        raise HTTPException(403, "This institution must be ACTIVE to perform this operation")

    return institution


@app.get("/")
def root():
    return {
        "application": "CredentialNet",
        "message": "Academic Credential Verification Network API",
        "status": "running"
    }


@app.get("/api/health")
def health():
    gateway = gateway_request("GET", "/api/health")

    return {
        "status": "healthy",
        "application": "CredentialNet",
        "fabric_gateway": gateway
    }


@app.get("/api/credentials/{credential_id}/history")
def get_credential_history(
    credential_id: str,
    current_user=Depends(get_current_user)
):
    credential = fetch_credential_record(credential_id)
    enforce_credential_ownership(credential, current_user)
    return gateway_request("GET", f"/api/credentials/{credential_id}/history")


@app.get("/api/credentials/{credential_id}")
def get_credential(
    credential_id: str,
    current_user=Depends(get_current_user)
):
    credential = fetch_credential_record(credential_id)
    enforce_credential_ownership(credential, current_user)
    return {"success": True, "credential": credential}


@app.post("/api/credentials/verify")
def verify_credential(
    credential_id: str = Form(...),
    certificate: UploadFile = File(...)
):
    # Public verification remains available without login.
    content = certificate.file.read(MAX_FILE_SIZE + 1)

    if not content:
        raise HTTPException(400, "Certificate file is empty")

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(413, "Certificate exceeds the 10 MB limit")

    certificate_hash = hashlib.sha256(content).hexdigest()
    result = gateway_request(
        "POST",
        f"/api/credentials/{credential_id}/verify",
        json={"certificateHash": certificate_hash}
    )

    return {
        "success": True,
        "filename": certificate.filename,
        "certificateHash": certificate_hash,
        "verification": result.get("verification")
    }


@app.get("/api/credentials")
def list_credentials(current_user=Depends(get_current_user)):
    result = gateway_request("GET", "/api/credentials")

    if not isinstance(result, dict) or not isinstance(result.get("credentials"), list):
        raise HTTPException(502, "Unexpected credential list from Fabric Gateway")

    records = result["credentials"]

    if current_user.role == "NATIONAL_ADMIN":
        visible = records

    elif current_user.role == "INSTITUTION":
        if not current_user.institution_id:
            raise HTTPException(403, "Your account is not linked to an institution")

        visible = [
            item for item in records
            if item.get("institutionId") == current_user.institution_id
        ]

    elif current_user.role == "STUDENT":
        if not current_user.student_id:
            raise HTTPException(403, "Your account is not linked to a student ID")

        visible = [
            item for item in records
            if item.get("studentId") == current_user.student_id
        ]

    else:
        raise HTTPException(403, "Your account cannot browse private credential records")

    return {"success": True, "count": len(visible), "credentials": visible}


@app.post("/api/credentials/issue", status_code=201)
def issue_credential(
    credential_id: str = Form(...),
    student_id: str = Form(...),
    institution_id: str = Form(...),
    degree: str = Form(...),
    graduation_year: str = Form(...),
    certificate: UploadFile = File(...),
    current_user=Depends(require_roles("NATIONAL_ADMIN", "INSTITUTION")),
    db: Session = Depends(get_db)
):
    # Institution accounts cannot choose another institution's ID.
    if current_user.role == "INSTITUTION":
        if not current_user.institution_id:
            raise HTTPException(403, "Your account is not linked to an institution")
        institution_id = current_user.institution_id

    require_active_institution(db, institution_id)

    content = certificate.file.read(MAX_FILE_SIZE + 1)

    if not content:
        raise HTTPException(400, "Certificate file is empty")

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(413, "Certificate exceeds the 10 MB limit")

    certificate_hash = hashlib.sha256(content).hexdigest()

    payload = {
        "credentialId": credential_id,
        "studentId": student_id,
        "institutionId": institution_id,
        "degree": degree,
        "graduationYear": graduation_year,
        "certificateHash": certificate_hash
    }

    result = gateway_request("POST", "/api/credentials", json=payload)

    add_audit_event(
        db=db,
        event_type="CREDENTIAL_ISSUED",
        credential_id=credential_id,
        institution_id=institution_id,
        current_user=current_user,
        description="Academic credential issued successfully.",
        transaction_id=result.get("transactionId"),
        details={"degree": degree},
    )

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail=(
                "Credential issuance succeeded on Fabric, but its application "
                "audit record could not be saved. Do not retry the issuance; "
                "contact the system administrator."
            )
        )

    return {
        "success": True,
        "message": "Credential issued to Fabric ledger",
        "certificateHash": certificate_hash,
        "credential": result.get("credential"),
        "transactionId": result.get("transactionId")
    }






@app.get("/api/audit-logs")
def list_audit_logs(
    current_user=Depends(require_roles("NATIONAL_ADMIN")),
    db: Session = Depends(get_db)
):
    records = db.scalars(
        select(AuditLog)
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .limit(500)
    ).all()

    return {
        "success": True,
        "count": len(records),
        "auditLogs": [
            {
                "id": item.id,
                "eventType": item.event_type,
                "credentialId": item.credential_id,
                "institutionId": item.institution_id,
                "actorUserId": item.actor_user_id,
                "actorRole": item.actor_role,
                "description": item.description,
                "transactionId": item.transaction_id,
                "details": item.details,
                "timestamp": item.created_at.isoformat(),
                "source": "APPLICATION_AUDIT",
            }
            for item in records
        ],
    }

# ============================================================
# SECURE QR CREDENTIAL VERIFICATION
# PostgreSQL stores token hashes; Fabric remains authoritative.
# ============================================================

@app.post("/api/credentials/{credential_id}/qr")
def create_credential_qr(
    credential_id: str,
    current_user=Depends(require_roles("NATIONAL_ADMIN", "INSTITUTION")),
    db: Session = Depends(get_db)
):
    credential = fetch_credential_record(credential_id)

    if current_user.role == "INSTITUTION":
        enforce_credential_ownership(credential, current_user)
        require_active_institution(db, current_user.institution_id)

    if str(credential.get("status", "")).upper() != "VALID":
        raise HTTPException(
            status_code=409,
            detail="A QR code cannot be generated for a credential that is not VALID"
        )

    now = datetime.now(timezone.utc)

    previous_tokens = db.scalars(
        select(CredentialQRToken).where(
            CredentialQRToken.credential_id == credential_id,
            CredentialQRToken.revoked_at.is_(None)
        )
    ).all()

    for previous in previous_tokens:
        previous.revoked_at = now

    raw_token = generate_qr_token()
    token_hash = hash_qr_token(raw_token)
    verification_url = f"{QR_PUBLIC_BASE_URL}/{raw_token}"

    try:
        image_base64 = generate_qr_png_base64(verification_url)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="QR image generation failed"
        )

    qr_record = CredentialQRToken(
        credential_id=credential_id,
        token_hash=token_hash,
        created_by_user_id=current_user.id,
        created_at=now,
        expires_at=token_expiry(365),
    )

    db.add(qr_record)

    add_audit_event(
        db=db,
        event_type="QR_GENERATED",
        credential_id=credential_id,
        institution_id=credential.get("institutionId"),
        current_user=current_user,
        description="Secure QR verification code generated.",
        details={"expiresAt": qr_record.expires_at.isoformat()},
    )

    try:
        db.commit()
        db.refresh(qr_record)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to save the QR token and its audit record"
        )

    return {
        "success": True,
        "message": "Secure QR verification code generated",
        "credentialId": credential_id,
        "verificationUrl": verification_url,
        "qrImage": f"data:image/png;base64,{image_base64}",
        "expiresAt": qr_record.expires_at.isoformat(),
        "tokenId": qr_record.id,
    }


@app.get("/api/public/credentials/verify/{token}")
def verify_credential_qr(
    token: str,
    response: Response,
    db: Session = Depends(get_db)
):
    # Prevent browsers and intermediary caches from storing verification data.
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    response.headers["Pragma"] = "no-cache"

    # Reject malformed or implausibly long tokens.
    if len(token) < 32 or len(token) > 200:
        raise HTTPException(404, "Invalid verification QR code")

    token_hash = hash_qr_token(token)

    qr_record = db.scalar(
        select(CredentialQRToken).where(
            CredentialQRToken.token_hash == token_hash
        )
    )

    if not qr_record:
        raise HTTPException(404, "Invalid verification QR code")

    now = datetime.now(timezone.utc)

    if qr_record.revoked_at is not None:
        raise HTTPException(410, "This QR verification code has been revoked")

    if qr_record.expires_at is not None and qr_record.expires_at <= now:
        raise HTTPException(410, "This QR verification code has expired")

    # Always check the latest credential state on Hyperledger Fabric.
    credential = fetch_credential_record(qr_record.credential_id)

    current_status = str(
        credential.get("status", "UNKNOWN")
    ).upper()

    verified = current_status == "VALID"

    # Return only public academic metadata. Never return student ID,
    # certificate hash, password information or the QR token.
    institution = db.get(
        Institution,
        credential.get("institutionId")
    )

    institution_name = None

    if institution and institution.status == "ACTIVE":
        institution_name = institution.institution_name

    return {
        "success": True,
        "verified": verified,
        "status": current_status,
        "reason": (
            "Credential is valid on the Hyperledger Fabric ledger"
            if verified
            else "Credential is not currently valid on the blockchain"
        ),
        "credential": {
            "credentialId": credential.get("credentialId"),
            "degree": credential.get("degree"),
            "graduationYear": credential.get("graduationYear"),
            "institutionName": institution_name,
            "issuedAt": credential.get("issuedAt"),
        },
        "verificationSource": "Hyperledger Fabric",
        "verifiedAt": now.isoformat(),
    }

def revoke_active_qr_tokens(db: Session, credential_id: str) -> int:
    """Mark active QR tokens revoked without committing the transaction."""
    now = datetime.now(timezone.utc)

    active_tokens = db.scalars(
        select(CredentialQRToken).where(
            CredentialQRToken.credential_id == credential_id,
            CredentialQRToken.revoked_at.is_(None)
        )
    ).all()

    for token_record in active_tokens:
        token_record.revoked_at = now

    return len(active_tokens)


@app.post("/api/credentials/{credential_id}/qr/revoke")
def revoke_credential_qr(
    credential_id: str,
    current_user=Depends(require_roles("NATIONAL_ADMIN", "INSTITUTION")),
    db: Session = Depends(get_db)
):
    credential = fetch_credential_record(credential_id)

    if current_user.role == "INSTITUTION":
        enforce_credential_ownership(credential, current_user)
        require_active_institution(db, current_user.institution_id)

    revoked_count = revoke_active_qr_tokens(db, credential_id)

    if revoked_count > 0:
        add_audit_event(
            db=db,
            event_type="QR_REVOKED",
            credential_id=credential_id,
            institution_id=credential.get("institutionId"),
            current_user=current_user,
            description="Active QR verification codes revoked.",
            details={"revokedTokens": revoked_count},
        )

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to save QR revocation and its audit record"
        )

    return {
        "success": True,
        "credentialId": credential_id,
        "revokedTokens": revoked_count,
        "message": "Active QR verification codes have been revoked"
    }


@app.post("/api/credentials/{credential_id}/revoke")
def revoke_credential(
    credential_id: str,
    reason: str = Form(...),
    current_user=Depends(require_roles("NATIONAL_ADMIN", "INSTITUTION")),
    db: Session = Depends(get_db)
):
    credential = fetch_credential_record(credential_id)

    if current_user.role == "INSTITUTION":
        enforce_credential_ownership(credential, current_user)
        require_active_institution(db, current_user.institution_id)

    result = gateway_request(
        "POST",
        f"/api/credentials/{credential_id}/revoke",
        json={"reason": reason}
    )

    revoked_count = revoke_active_qr_tokens(db, credential_id)

    add_audit_event(
        db=db,
        event_type="CREDENTIAL_REVOKED",
        credential_id=credential_id,
        institution_id=credential.get("institutionId"),
        current_user=current_user,
        description="Academic credential revoked on Hyperledger Fabric.",
        transaction_id=result.get("transactionId"),
        details={"qrTokensRevoked": revoked_count},
    )

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail=(
                "Credential revocation succeeded on Fabric, but its application "
                "audit record could not be saved. Do not retry the revocation; "
                "contact the system administrator."
            )
        )

    return {
        **result,
        "qrTokensRevoked": revoked_count
    }


# INSTITUTION MANAGEMENT
# PostgreSQL: institution profiles
# Hyperledger Fabric: registration proof and status history
# ============================================================

class InstitutionCreate(BaseModel):
    institution_id: str = Field(min_length=3, max_length=50)
    institution_name: str = Field(min_length=2, max_length=200)
    institution_type: str = Field(min_length=2, max_length=50)
    email: str = Field(min_length=5, max_length=255)
    address: str = Field(min_length=5, max_length=2000)


class InstitutionStatusUpdate(BaseModel):
    status: str
    reason: str = Field(default="", max_length=500)


def institution_profile(institution):
    return {
        "institutionId": institution.institution_id,
        "institutionName": institution.institution_name,
        "institutionType": institution.institution_type,
        "email": institution.email,
        "address": institution.address,
        "status": institution.status,
        "fabricTxId": institution.fabric_tx_id,
        "createdAt": (
            institution.created_at.isoformat()
            if institution.created_at else None
        )
    }


@app.post("/api/institutions", status_code=201)
def register_institution(
    payload: InstitutionCreate,
    current_user=Depends(require_roles("NATIONAL_ADMIN")),
    db: Session = Depends(get_db)
):
    institution_id = payload.institution_id.strip()
    institution_name = payload.institution_name.strip()
    institution_type = payload.institution_type.strip()
    email = payload.email.strip().lower()
    address = payload.address.strip()

    if not all([
        institution_id,
        institution_name,
        institution_type,
        email,
        address
    ]):
        raise HTTPException(400, "All institution fields are required")

    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise HTTPException(400, "Please provide a valid email address")

    existing = db.get(Institution, institution_id)

    if existing:
        raise HTTPException(409, "Institution ID already exists")

    existing_email = db.scalar(
        select(Institution).where(Institution.email == email)
    )

    if existing_email:
        raise HTTPException(409, "Institution email already exists")

    institution = Institution(
        institution_id=institution_id,
        institution_name=institution_name,
        institution_type=institution_type,
        email=email,
        address=address,
        status="PENDING"
    )

    db.add(institution)

    try:
        db.commit()
        db.refresh(institution)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            409,
            "Institution ID or email already exists"
        )

    # Only public institution metadata is hashed.
    # Email and address are never sent to Fabric.
    metadata = (
        institution_id + "|" +
        institution_name + "|" +
        institution_type
    )

    metadata_hash = hashlib.sha256(
        metadata.encode("utf-8")
    ).hexdigest()

    try:
        fabric_result = gateway_request(
            "POST",
            "/api/institutions",
            json={
                "institutionId": institution_id,
                "institutionName": institution_name,
                "institutionType": institution_type,
                "metadataHash": metadata_hash
            }
        )

        fabric_institution = fabric_result.get("institution", {})

        # Persist the real Fabric transaction ID with the institution profile.
        institution.fabric_tx_id = fabric_result.get("transactionId")

        # Keep PostgreSQL status consistent with the Fabric response.
        if fabric_institution.get("status"):
            institution.status = fabric_institution["status"]

        db.commit()
        db.refresh(institution)

    except Exception as exc:
        db.rollback()

        # Compensating action: remove the profile if Fabric registration
        # failed. A DB failure after a successful Fabric transaction
        # still requires reconciliation.
        try:
            db.delete(institution)
            db.commit()
        except Exception:
            db.rollback()

        if isinstance(exc, HTTPException):
            raise exc

        raise HTTPException(
            502,
            "Institution registration could not be completed. "
            "Check Fabric and PostgreSQL before retrying."
        )

    return {
        "success": True,
        "message": "Institution registered and submitted to Fabric.",
        "profile": institution_profile(institution),
        "fabric": fabric_result
    }


@app.get("/api/institutions")
def list_institutions(
    current_user=Depends(
        require_roles("NATIONAL_ADMIN", "INSTITUTION")
    ),
    db: Session = Depends(get_db)
):
    query = select(Institution).order_by(Institution.created_at.desc())

    if current_user.role == "INSTITUTION":
        if not current_user.institution_id:
            raise HTTPException(
                403,
                "Your account is not linked to an institution"
            )
        query = query.where(
            Institution.institution_id == current_user.institution_id
        )

    institutions = db.scalars(query).all()

    return {
        "success": True,
        "count": len(institutions),
        "institutions": [
            institution_profile(item) for item in institutions
        ]
    }


@app.get("/api/institutions/{institution_id}")
def get_institution(
    institution_id: str,
    current_user=Depends(
        require_roles("NATIONAL_ADMIN", "INSTITUTION")
    ),
    db: Session = Depends(get_db)
):
    if (
        current_user.role == "INSTITUTION"
        and current_user.institution_id != institution_id
    ):
        raise HTTPException(
            403,
            "You can view only your own institution profile"
        )

    institution = db.get(Institution, institution_id)

    if not institution:
        raise HTTPException(404, "Institution not found in PostgreSQL")

    fabric_result = gateway_request(
        "GET",
        f"/api/institutions/{institution_id}"
    )

    return {
        "success": True,
        "profile": institution_profile(institution),
        "fabric": fabric_result.get("institution")
    }


@app.patch("/api/institutions/{institution_id}/status")
def update_institution_status(
    institution_id: str,
    payload: InstitutionStatusUpdate,
    current_user=Depends(require_roles("NATIONAL_ADMIN")),
    db: Session = Depends(get_db)
):
    new_status = payload.status.strip().upper()

    if new_status not in {"ACTIVE", "SUSPENDED"}:
        raise HTTPException(
            400,
            "Status must be ACTIVE or SUSPENDED"
        )

    institution = db.get(Institution, institution_id)

    if not institution:
        raise HTTPException(404, "Institution not found")

    fabric_result = gateway_request(
        "PATCH",
        f"/api/institutions/{institution_id}/status",
        json={
            "status": new_status,
            "reason": payload.reason.strip()
        }
    )

    institution.status = new_status
    institution.fabric_tx_id = fabric_result.get("transactionId")

    try:
        db.commit()
        db.refresh(institution)
    except Exception:
        db.rollback()
        raise HTTPException(
            500,
            "Fabric status changed, but PostgreSQL update failed. "
            "Reconciliation is required."
        )

    return {
        "success": True,
        "message": "Institution status updated.",
        "profile": institution_profile(institution),
        "fabric": fabric_result.get("institution")
    }


@app.get("/api/institutions/{institution_id}/history")
def get_institution_history(
    institution_id: str,
    current_user=Depends(
        require_roles("NATIONAL_ADMIN", "INSTITUTION")
    )
):
    if (
        current_user.role == "INSTITUTION"
        and current_user.institution_id != institution_id
    ):
        raise HTTPException(
            403,
            "You can view only your own institution history"
        )

    return gateway_request(
        "GET",
        f"/api/institutions/{institution_id}/history"
    )


# ============================================================
# NATIONAL ADMIN: USER MANAGEMENT
# ============================================================

class AdminUserCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=12, max_length=256)
    role: str
    institution_id: str | None = Field(default=None, max_length=50)
    student_id: str | None = Field(default=None, max_length=100)


class AdminUserStatusUpdate(BaseModel):
    is_active: bool


def user_profile(user: User):
    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "institution_id": user.institution_id,
        "student_id": user.student_id,
        "is_active": user.is_active,
        "created_at": (
            user.created_at.isoformat()
            if user.created_at else None
        )
    }


@app.post("/api/admin/users", status_code=201)
def create_admin_managed_user(
    payload: AdminUserCreate,
    current_user=Depends(require_roles("NATIONAL_ADMIN")),
    db: Session = Depends(get_db)
):
    full_name = payload.full_name.strip()
    email = payload.email.strip().lower()
    role = payload.role.strip().upper()
    institution_id = (
        payload.institution_id.strip()
        if payload.institution_id else None
    )
    student_id = (
        payload.student_id.strip()
        if payload.student_id else None
    )

    if not full_name or not email:
        raise HTTPException(400, "Name and email are required")

    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise HTTPException(400, "Please provide a valid email address")

    if role not in {"INSTITUTION", "STUDENT", "VERIFIER"}:
        raise HTTPException(
            400,
            "Allowed roles: INSTITUTION, STUDENT, VERIFIER"
        )

    if role == "INSTITUTION":
        if not institution_id:
            raise HTTPException(
                400,
                "Institution ID is required for institution accounts"
            )

        if student_id:
            raise HTTPException(
                400,
                "Institution accounts cannot have a student ID"
            )

        require_active_institution(db, institution_id)

    elif role == "STUDENT":
        if not student_id:
            raise HTTPException(
                400,
                "Student ID is required for student accounts"
            )

        if not institution_id:
            raise HTTPException(
                400,
                "Institution ID is required for student accounts"
            )

        require_active_institution(db, institution_id)

    elif institution_id or student_id:
        raise HTTPException(
            400,
            "Verifier accounts cannot be linked to an institution or student"
        )

    existing = db.scalar(
        select(User).where(User.email == email)
    )

    if existing:
        raise HTTPException(409, "An account with this email already exists")

    user = User(
        full_name=full_name,
        email=email,
        password_hash=hash_password(payload.password),
        role=role,
        institution_id=institution_id,
        student_id=student_id,
        is_active=True
    )

    db.add(user)

    try:
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            409,
            "Account could not be created because of a duplicate value"
        )

    return {
        "success": True,
        "message": "User account created successfully",
        "user": user_profile(user)
    }


@app.get("/api/admin/users")
def list_admin_managed_users(
    current_user=Depends(require_roles("NATIONAL_ADMIN")),
    db: Session = Depends(get_db)
):
    users = db.scalars(
        select(User).order_by(User.created_at.desc())
    ).all()

    return {
        "success": True,
        "count": len(users),
        "users": [user_profile(user) for user in users]
    }


@app.patch("/api/admin/users/{user_id}/status")
def update_admin_managed_user_status(
    user_id: int,
    payload: AdminUserStatusUpdate,
    current_user=Depends(require_roles("NATIONAL_ADMIN")),
    db: Session = Depends(get_db)
):
    user = db.get(User, user_id)

    if not user:
        raise HTTPException(404, "User account not found")

    if user.id == current_user.id and not payload.is_active:
        raise HTTPException(
            400,
            "You cannot deactivate your own administrator account"
        )

    user.is_active = payload.is_active

    try:
        db.commit()
        db.refresh(user)
    except Exception:
        db.rollback()
        raise HTTPException(500, "Unable to update account status")

    return {
        "success": True,
        "message": (
            "User account activated"
            if user.is_active
            else "User account deactivated"
        ),
        "user": user_profile(user)
    }
