// BES bus tracker: position every 15 s, crash alarm, emergency button. Keeps positions when there is no signal.
// Board: LILYGO T-A7670E (ESP32 + 4G modem with GPS). Sensor: MPU-6050 on I2C. See docs/hardware.md for the wiring.
#define TINY_GSM_MODEM_A7670
#include <Arduino.h>
#include <Preferences.h>
#include <Wire.h>
#include <esp_task_wdt.h>
#include <time.h>
#include <sys/time.h>
#include "config.h"
#include "crash.h"

// ---------- pins ----------
constexpr int MODEM_TX = 26, MODEM_RX = 27, MODEM_PWR = 4, MODEM_DTR = 25, MODEM_RST = 5, BOARD_POWER = 12, BATTERY = 35;
constexpr int SDA_PIN = 21, SCL_PIN = 22, SOS_PIN = 32, OK_PIN = 33, BUZZER = 19, LED = 18; // buttons connect the pin to GND
HardwareSerial& modem = Serial1; Preferences store; bes::CrashDetector crash;

struct Point { uint32_t t; float lat, lng; uint8_t kmh; };
constexpr int KEEP = 1500; // over 6 hours of driving without signal
static Point ring_[KEEP]; static int head_ = 0, count_ = 0;
struct Alarm { char kind[10]; float g, dv; }; QueueHandle_t alarms;
static volatile float gpsKmh = 0; static volatile bool gpsOk = false; static volatile bool buzzing = false; static float lastLat = 0, lastLng = 0; static uint32_t lastFix = 0;

// ---------- motion sensor ----------
constexpr uint8_t MPU = 0x68;
bool mpuWrite(uint8_t r, uint8_t v) { Wire.beginTransmission(MPU); Wire.write(r); Wire.write(v); return Wire.endTransmission() == 0; }
bool mpuBegin() { return mpuWrite(0x6B, 0x01) && mpuWrite(0x1A, 0x02) && mpuWrite(0x1C, 0x18); } // wake, 94 Hz filter, +-16 g
bool mpuRead(bes::Vec& a) {
  Wire.beginTransmission(MPU); Wire.write(0x3B); if (Wire.endTransmission(false) || Wire.requestFrom(MPU, (uint8_t)6) != 6) return false;
  int16_t v[3]; for (int16_t& x : v) { x = Wire.read() << 8; x |= Wire.read(); } a = {v[0] / 2048.f, v[1] / 2048.f, v[2] / 2048.f}; return true;
}
void raise(const char* kind, float g = 0, float dv = 0) { Alarm a{}; strlcpy(a.kind, kind, sizeof a.kind); a.g = g; a.dv = dv; xQueueSend(alarms, &a, 0); }

// Runs on its own core, 200 times a second, so slow network work never delays it.
void motionTask(void*) {
  bes::Vec a; TickType_t next = xTaskGetTickCount(); uint32_t held = 0, sosAt = 0; int bad = 0; bool sos = false; esp_task_wdt_add(nullptr);
  store.begin("bes", false); bes::Vec m; if (store.getBytes("mount", &m, sizeof m) == sizeof m) crash.setMount(m);
  for (;;) {
    vTaskDelayUntil(&next, pdMS_TO_TICKS(5)); esp_task_wdt_reset(); const uint32_t ms = millis();
    if (!mpuRead(a)) { if (++bad > 200) { bad = 0; mpuBegin(); } continue; } bad = 0;
    const bool ok = digitalRead(OK_PIN) == LOW, s = digitalRead(SOS_PIN) == LOW;
    if (ok && !held) held = ms; if (!ok) { if (held && ms - held > 60 && ms - held < 3000 && buzzing) { buzzing = false; raise("ok"); } held = 0; }
    if (s && !sosAt) sosAt = ms; if (!s) { sosAt = 0; sos = false; } if (sosAt && !sos && ms - sosAt > 2000) { sos = true; buzzing = true; raise("sos"); } // hold for 2 seconds
    if (held && ms - held > 5000 && !(gpsOk && gpsKmh > 3)) { // parked, OK held for 5 s: learn which way is up
      bes::Vec t{0, 0, 0}; int n = 0; for (int i = 0; i < 200; i++) { if (mpuRead(a)) { t.x += a.x; t.y += a.y; t.z += a.z; n++; } vTaskDelay(pdMS_TO_TICKS(5)); esp_task_wdt_reset(); }
      if (n > 150) { t = {t.x / n, t.y / n, t.z / n}; crash.setMount(t); store.putBytes("mount", &t, sizeof t); digitalWrite(BUZZER, HIGH); vTaskDelay(pdMS_TO_TICKS(150)); digitalWrite(BUZZER, LOW); } held = 0; next = xTaskGetTickCount(); while (digitalRead(OK_PIN) == LOW) { vTaskDelay(pdMS_TO_TICKS(20)); esp_task_wdt_reset(); } next = xTaskGetTickCount(); continue; }
    crash.setSpeed(gpsKmh, gpsOk);
    switch (crash.update(a, ms)) { case bes::IMPACT: buzzing = true; raise("impact", crash.peakG, crash.dv); break; case bes::ROLLOVER: buzzing = true; raise("rollover", crash.peakG); break; case bes::BRAKE: raise("brake", crash.peakG); break; case bes::BUMP: raise("bump", crash.peakG); break; default: break; }
    digitalWrite(BUZZER, buzzing && (ms / 400) % 2); digitalWrite(LED, crash.mounted() ? HIGH : (ms / 150) % 2); // fast blinking: not set up yet
  }
}

// ---------- modem: plain AT commands of the A7670 ----------
String at(const String& cmd, const char* want = "OK", uint32_t ms = 3000) {
  while (modem.available()) modem.read(); if (cmd.length()) modem.println(cmd); String r; const uint32_t t0 = millis();
  while (millis() - t0 < ms) { esp_task_wdt_reset(); while (modem.available()) r += (char)modem.read(); if (r.indexOf(want) >= 0 && r.endsWith("\n")) return r; if (r.indexOf("ERROR") >= 0) return ""; delay(5); } return r.indexOf(want) >= 0 ? r : "";
}
void modemPower() { digitalWrite(BOARD_POWER, HIGH); digitalWrite(MODEM_RST, LOW); digitalWrite(MODEM_PWR, LOW); delay(100); digitalWrite(MODEM_PWR, HIGH); delay(1000); digitalWrite(MODEM_PWR, LOW); }
bool modemBegin() {
  for (int i = 0; i < 15; i++) { if (at("AT", "OK", 1000).length()) { at("ATE0"); at("AT+CTZU=1"); at("AT+CGDCONT=1,\"IP\",\"" BES_APN "\""); at("AT+CGNSSPWR=1", "OK", 10000); return true; } if (i == 6) modemPower(); } return false;
}
bool online() { const String r = at("AT+CEREG?"); if (r.indexOf(",1") < 0 && r.indexOf(",5") < 0) { const String g = at("AT+CREG?"); if (g.indexOf(",1") < 0 && g.indexOf(",5") < 0) return false; } return at("AT+CGACT?").indexOf("+CGACT: 1,1") >= 0 || at("AT+CGACT=1,1", "OK", 15000).length(); }
bool uploadCa() { // the server certificate is checked on every connection
  static bool done = false; if (done) return true; const String ca = BES_ROOT_CA; if (at("AT+CCERTDOWN=\"bes.pem\"," + String(ca.length()), ">", 5000).isEmpty()) { while (modem.available()) modem.read(); }
  modem.print(ca); if (at("", "OK", 8000).isEmpty()) return false; at("AT+CSSLCFG=\"sslversion\",0,3"); at("AT+CSSLCFG=\"authmode\",0,1"); at("AT+CSSLCFG=\"cacert\",0,\"bes.pem\""); at("AT+CSSLCFG=\"enableSNI\",0,1"); return done = true;
}
int post(const char* path, const String& body, String* answer = nullptr) {
  if (!uploadCa()) return 0; at("AT+HTTPTERM"); if (at("AT+HTTPINIT", "OK", 10000).isEmpty()) return 0; int code = 0;
  bool ok = at("AT+HTTPPARA=\"URL\",\"https://" BES_HOST + String(path) + "\"").length() && at("AT+HTTPPARA=\"SSLCFG\",0").length() && at("AT+HTTPPARA=\"CONTENT\",\"application/json\"").length()
    && at("AT+HTTPPARA=\"USERDATA\",\"X-Device: " BES_DEVICE_ID "\\r\\nX-Key: " BES_DEVICE_KEY "\"").length() && at("AT+HTTPDATA=" + String(body.length()) + ",10000", "DOWNLOAD", 5000).length();
  if (ok) { modem.print(body); ok = at("", "OK", 10000).length(); } if (ok) { const String r = at("AT+HTTPACTION=1", "+HTTPACTION: 1,", 45000); const int i = r.indexOf("+HTTPACTION: 1,"); if (i >= 0) code = r.substring(i + 15).toInt(); }
  if (code == 200 && answer) *answer = at("AT+HTTPREAD=0,300", "+HTTPREAD: 0", 5000); at("AT+HTTPTERM"); return code;
}

// ---------- GPS: +CGNSSINFO: mode,sats,,,,lat,N,lng,E,ddmmyy,hhmmss.ss,alt,speed(knots),... ----------
bool readGps(Point& p) {
  const String r = at("AT+CGNSSINFO", "+CGNSSINFO:", 2000); int i = r.indexOf("+CGNSSINFO:"); if (i < 0) return false; String f[18]; int n = 0; i += 11; int e = r.indexOf('\n', i); if (e < 0) e = r.length();
  while (n < 18 && i <= e) { int c = r.indexOf(',', i); if (c < 0 || c > e) c = e; f[n] = r.substring(i, c); f[n++].trim(); i = c + 1; }
  int k = -1; for (int j = 1; j < n; j++) if (f[j] == "N" || f[j] == "S") { k = j; break; } if (k < 1 || k + 6 >= n || f[k - 1].isEmpty()) return false;
  p.lat = f[k - 1].toFloat() * (f[k] == "S" ? -1 : 1); p.lng = f[k + 1].toFloat() * (f[k + 2] == "W" ? -1 : 1); const String d = f[k + 3], t = f[k + 4]; if (d.length() < 6 || t.length() < 6) return false;
  tm x{}; x.tm_mday = d.substring(0, 2).toInt(); x.tm_mon = d.substring(2, 4).toInt() - 1; x.tm_year = d.substring(4, 6).toInt() + 100; x.tm_hour = t.substring(0, 2).toInt(); x.tm_min = t.substring(2, 4).toInt(); x.tm_sec = t.substring(4, 6).toInt();
  p.t = mktime(&x); timeval tv{(time_t)p.t, 0}; settimeofday(&tv, nullptr); p.kmh = constrain(lroundf(f[k + 6].toFloat() * 1.852f), 0, 250); return p.t > 1700000000 && fabsf(p.lat) > 0.1f;
}

void setup() {
  Serial.begin(115200); setenv("TZ", "UTC0", 1); tzset(); for (int p : {MODEM_PWR, MODEM_DTR, MODEM_RST, BOARD_POWER, BUZZER, LED}) pinMode(p, OUTPUT); pinMode(SOS_PIN, INPUT_PULLUP); pinMode(OK_PIN, INPUT_PULLUP);
  esp_task_wdt_init(60, true); esp_task_wdt_add(nullptr); alarms = xQueueCreate(10, sizeof(Alarm)); Wire.begin(SDA_PIN, SCL_PIN, 400000); if (!mpuBegin()) Serial.println("Motion sensor not found");
  xTaskCreatePinnedToCore(motionTask, "motion", 6144, nullptr, 5, nullptr, 1); modemPower(); modem.begin(115200, SERIAL_8N1, MODEM_RX, MODEM_TX); while (!modemBegin()) { Serial.println("Modem does not answer"); modemPower(); }
}
void loop() {
  esp_task_wdt_reset(); static uint32_t gpsAt = 0, sendAt = 0, wait = 15000; static Alarm open{}; static bool have = false;
  if (millis() - gpsAt >= 1000) { gpsAt = millis(); Point p; if (readGps(p)) { gpsKmh = p.kmh; gpsOk = true; lastFix = millis(); lastLat = p.lat; lastLng = p.lng; static uint32_t saved = 0; if (p.t - saved >= (p.kmh > 5 ? 15u : 60u)) { saved = p.t; ring_[(head_ + count_) % KEEP] = p; if (count_ < KEEP) count_++; else head_ = (head_ + 1) % KEEP; } } else if (millis() - lastFix > 8000) gpsOk = false; }
  if (!have) have = xQueueReceive(alarms, &open, 0) == pdTRUE;
  if (have) { // alarms go first and are tried again until the server has them
    char b[160]; snprintf(b, sizeof b, "{\"kind\":\"%s\",\"g\":%.1f,\"dv\":%.0f,\"lat\":%.5f,\"lng\":%.5f}", open.kind, open.g, open.dv, lastLat, lastLng); const bool urgent = !strcmp(open.kind, "impact") || !strcmp(open.kind, "rollover") || !strcmp(open.kind, "sos") || !strcmp(open.kind, "ok");
    const int c = online() ? post("/api/event", b) : 0; Serial.printf("Alarm %s: %d\n", open.kind, c); if ((c >= 200 && c < 300) || c == 400 || !urgent) have = false; else delay(2000); return;
  }
  if (count_ && millis() - sendAt >= wait) {
    sendAt = millis(); const int n = min(count_, 60); String b = "{\"points\":["; b.reserve(n * 62 + 80); char s[80];
    for (int i = 0; i < n; i++) { const Point& p = ring_[(head_ + i) % KEEP]; snprintf(s, sizeof s, "%s{\"t\":%lu000,\"lat\":%.5f,\"lng\":%.5f,\"kmh\":%u}", i ? "," : "", (unsigned long)p.t, p.lat, p.lng, p.kmh); b += s; }
    const float v = analogReadMilliVolts(BATTERY) * 2 / 1000.f; const String q = at("AT+CSQ"); const int rssi = q.substring(q.indexOf(':') + 1).toInt(); snprintf(s, sizeof s, "],\"battery\":%d,\"signal\":%d}", constrain((int)((v - 3.3f) / 0.9f * 100), 0, 100), rssi > 31 ? 0 : rssi * 100 / 31); b += s;
    const int c = online() ? post("/api/points", b) : 0; Serial.printf("Sent %d positions: %d\n", n, c); if (c == 200) { head_ = (head_ + n) % KEEP; count_ -= n; wait = count_ ? 1000 : 15000; } else wait = min<uint32_t>(wait * 2, 120000);
  }
  delay(20);
}
