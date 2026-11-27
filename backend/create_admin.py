import getpass
import re
import sys

from sqlalchemy import select

from database import SessionLocal
from models import User
from auth import hash_password


def main():
    db = SessionLocal()

    try:
        existing_admin = db.scalar(
            select(User).where(User.role == "NATIONAL_ADMIN")
        )

        if existing_admin:
            print("A National Admin already exists.")
            print("No account was created.")
            return

        print("\n=== CredentialNet National Admin Setup ===")

        full_name = input("Administrator full name: ").strip()
        email = input("Administrator email: ").strip().lower()

        if len(full_name) < 2 or len(full_name) > 150:
            print("Invalid name. Use 2 to 150 characters.")
            return

        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            print("Please enter a valid email address.")
            return

        existing_user = db.scalar(
            select(User).where(User.email == email)
        )

        if existing_user:
            print("This email address is already registered.")
            return

        password = getpass.getpass("Create administrator password: ")
        confirmation = getpass.getpass("Confirm administrator password: ")

        if password != confirmation:
            print("Passwords do not match.")
            return

        if len(password) < 12:
            print("Password must contain at least 12 characters.")
            return

        admin = User(
            email=email,
            full_name=full_name,
            password_hash=hash_password(password),
            role="NATIONAL_ADMIN",
            institution_id=None,
            student_id=None,
            is_active=True,
        )

        db.add(admin)
        db.commit()
        db.refresh(admin)

        print("\nNational Admin created successfully.")
        print("User ID:", admin.id)
        print("Email:", admin.email)
        print("Role:", admin.role)
        print("Password: securely hashed and stored.")

    except Exception as exc:
        db.rollback()
        print("Admin creation failed:", str(exc))
        sys.exit(1)

    finally:
        db.close()


if __name__ == "__main__":
    main()
