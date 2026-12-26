// Copy this file to config.h and fill it in. config.h is never uploaded to GitHub.
#pragma once
#define BES_HOST "bes.example.com"         // your server, without https://
#define BES_DEVICE_ID "DEVICEID"           // Office > Devices > Add a device
#define BES_DEVICE_KEY "KEY SHOWN ONCE"
#define BES_TOWN "windhoek"                // where this kiosk stands
#define BES_WIFI "BES-ROUTER"
#define BES_WIFI_PASSWORD "CHANGE ME"
// Root certificate of your server's HTTPS certificate (PEM). For Let's Encrypt: https://letsencrypt.org/certificates/ (ISRG Root X1)
#define BES_ROOT_CA "-----BEGIN CERTIFICATE-----\nPASTE HERE\n-----END CERTIFICATE-----\n"
