"""Settings, read from environment variables or the .env file."""
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", extra="ignore")

    environment: Literal["development", "production"] = "development"
    mongo_uri: str = "mongodb://localhost:27017/mindmatch"
    # No default on purpose: a key visible in the code lets anyone forge logins.
    secret_key: str = Field(min_length=32)
    frontend_url: str = "http://localhost:3000"

    # Match skills by meaning with a small AI model (34 MB, downloaded once).
    ai_matching: bool = True

    token_days: int = 7
    bcrypt_rounds: int = 12
    upload_dir: Path = BASE_DIR / "uploads"
    max_upload_mb: int = 20

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""

    @property
    def is_dev(self) -> bool:
        return self.environment == "development"

    @property
    def allowed_origins(self) -> list[str]:
        origins = {self.frontend_url.rstrip("/")}
        if self.is_dev:
            origins |= {"http://localhost:3000", "http://127.0.0.1:3000"}
        return sorted(origins)


settings = Settings()
