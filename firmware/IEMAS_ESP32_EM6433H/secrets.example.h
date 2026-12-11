// Copy to secrets.h (git-ignored) and fill in. Never commit real values.
#pragma once

const char* WIFI_SSID     = "your-plant-wifi";
const char* WIFI_PASSWORD = "your-wifi-password";

// Gateway key from: python backend/scripts/create_gateway_key.py create --name "..."
// Each gateway gets its own key; revoke one without touching the others.
const char* DEVICE_TOKEN  = "iemas_gw_...";
