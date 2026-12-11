"""
IEMAS Backend - Configuration Management
"""
from pydantic_settings import BaseSettings
from typing import List
import os

class Settings(BaseSettings):
    """Application settings"""
    
    # Development Mode
    DEV_MODE: bool = False
    
    # Supabase Configuration
    SUPABASE_URL: str = ""
    SUPABASE_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    # Legacy HS256 signing secret. Not needed for projects on asymmetric JWT
    # signing keys (verified against the public JWKS instead).
    SUPABASE_JWT_SECRET: str = ""
    # Local development only: skip token verification and use a mock admin.
    AUTH_DISABLED: bool = False
    
    # Gemini AI Configuration
    GEMINI_API_KEY: str = ""
    
    # Application Configuration
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "INFO"
    CORS_ORIGINS: str = "http://localhost:3000"
    # Deprecated single shared gateway key. Prefer per-gateway keys
    # (scripts/create_gateway_key.py). Still accepted while gateways migrate.
    DEVICE_API_KEY: str = ""
    # Local development / simulators only: accept readings without a gateway key.
    ALLOW_UNAUTHENTICATED_INGEST: bool = False
    # New meter IDs from an authenticated gateway are registered automatically.
    AUTO_REGISTER_METERS: bool = True
    
    # Database Configuration
    DATABASE_URL: str = ""
    
    class Config:
        env_file = ".env"
        case_sensitive = True

# Global settings instance
settings = Settings()
